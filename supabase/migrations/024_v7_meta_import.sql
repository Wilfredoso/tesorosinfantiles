-- =============================================================================
-- 024 — V7 · M5: importación como borradores — idempotente y no destructiva
-- =============================================================================
-- Requiere 020–023. Lo único que escribe en tablas de la tienda es la función meta_import_candidate,
-- y solo cuando el administrador importa: crea el producto INACTIVO (borrador). No modifica productos existentes.
--
--  · Fuente nueva 'photo': las fotos subidas de la página (galería para elegir imágenes). Solo se guardan sus
--    datos y la dirección de Meta; NO se copian al Storage.
--  · meta_images / meta_media_images: imágenes YA copiadas al Storage (solo las elegidas al revisar y al importar),
--    una sola vez por contenido (SHA-256).
--  · meta_product_links: qué producto salió de qué ficha y publicación, con los valores importados (para M6).
--  · meta_candidates: selección para importar (se conserva entre páginas) y resultado de la importación.
--  · meta_source_items.marketplace_url: enlace de Marketplace que la propietaria agrega a mano (Meta no lo da).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Fuente 'photo' (galería de la página)
-- ---------------------------------------------------------------------------
alter table public.meta_runs drop constraint if exists meta_runs_source_check;
alter table public.meta_runs add constraint meta_runs_source_check check (source in ('post', 'catalog', 'photo'));
alter table public.meta_source_items drop constraint if exists meta_source_items_source_check;
alter table public.meta_source_items add constraint meta_source_items_source_check check (source in ('post', 'catalog', 'photo'));

-- ---------------------------------------------------------------------------
-- Enlace de Marketplace (manual)
-- ---------------------------------------------------------------------------
alter table public.meta_source_items add column if not exists marketplace_url text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'meta_source_items_marketplace_check') then
    alter table public.meta_source_items add constraint meta_source_items_marketplace_check
      check (marketplace_url is null or marketplace_url ~ '^https://(www\.|web\.|m\.)?facebook\.com/marketplace/item/[0-9]{5,25}/?$');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- meta_candidates: selección e importación
-- ---------------------------------------------------------------------------
alter table public.meta_candidates
  add column if not exists selected     boolean not null default false,
  add column if not exists selected_at  timestamptz,
  add column if not exists product_id   uuid references public.products (id) on delete set null,
  add column if not exists imported_at  timestamptz,
  add column if not exists imported_by  text,
  add column if not exists import_error text;

create index if not exists meta_candidates_selected_idx on public.meta_candidates (selected) where selected;
create index if not exists meta_candidates_product_idx on public.meta_candidates (product_id);

-- ---------------------------------------------------------------------------
-- Imágenes copiadas al Storage (una por contenido)
-- ---------------------------------------------------------------------------
create table if not exists public.meta_images (
  sha256        text primary key,
  storage_path  text not null,          -- product-images/products/meta/<sha256>.<ext>
  public_url    text not null,
  mime          text not null,
  bytes         integer not null,
  width         integer,
  height        integer,
  created_at    timestamptz not null default now()
);

create table if not exists public.meta_media_images (
  source_item_id uuid not null references public.meta_source_items (id) on delete cascade,
  media_id       text not null,         -- id de la foto dentro de la publicación / producto / galería
  sha256         text not null references public.meta_images (sha256) on delete cascade,
  created_at     timestamptz not null default now(),
  primary key (source_item_id, media_id)
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'meta_images_mime_check') then
    alter table public.meta_images add constraint meta_images_mime_check check (mime in ('image/jpeg', 'image/png', 'image/webp'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meta_images_bytes_check') then
    alter table public.meta_images add constraint meta_images_bytes_check check (bytes > 0 and bytes <= 5242880);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Trazabilidad: ficha → producto
-- ---------------------------------------------------------------------------
create table if not exists public.meta_product_links (
  id              uuid primary key default gen_random_uuid(),
  candidate_id    uuid unique references public.meta_candidates (id) on delete set null,
  product_id      uuid references public.products (id) on delete set null,
  source_item_id  uuid references public.meta_source_items (id) on delete set null,
  baseline        jsonb not null default '{}'::jsonb,   -- valores importados (M6 compara contra esto)
  created_by      text,
  created_at      timestamptz not null default now()
);
create index if not exists meta_product_links_product_idx on public.meta_product_links (product_id);

-- ---------------------------------------------------------------------------
-- Importación transaccional (solo el servidor): crea el producto INACTIVO y marca la ficha.
-- Repetirla o llamarla dos veces a la vez no duplica: la ficha se bloquea y, si ya tiene producto, lo devuelve.
-- ---------------------------------------------------------------------------
create or replace function public.meta_import_candidate(p_candidate_id uuid, p_images text[], p_user text)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  c   public.meta_candidates%rowtype;
  pid uuid;
  imgs text[] := coalesce(p_images, '{}');
begin
  select * into c from public.meta_candidates where id = p_candidate_id for update;
  if not found then raise exception 'candidate_not_found'; end if;
  if c.status = 'imported' and c.product_id is not null then
    return jsonb_build_object('product_id', c.product_id, 'already', true);
  end if;
  if c.status not in ('ready', 'imported') then raise exception 'candidate_not_ready'; end if;
  if c.name is null or btrim(c.name) = '' or c.price is null or c.category_id is null then raise exception 'candidate_incomplete'; end if;
  if coalesce(array_length(imgs, 1), 0) > 7 then raise exception 'too_many_images'; end if;

  insert into public.products (name, description, price, category_id, images, variant, stock, is_active, age_groups, condition, condition_detail, width_cm, length_cm)
  values (btrim(c.name), c.description, c.price, c.category_id, imgs, c.variant, c.stock, false, c.age_groups, c.condition,
          case when c.condition = 'Usado' then coalesce(c.condition_detail, 'usado') else null end, c.width_cm, c.length_cm)
  returning id into pid;

  update public.meta_candidates
     set status = 'imported', product_id = pid, imported_at = now(), imported_by = p_user, import_error = null,
         selected = false, selected_at = null, updated_at = now()
   where id = c.id;

  insert into public.meta_product_links (candidate_id, product_id, source_item_id, baseline, created_by)
  values (c.id, pid, c.source_item_id,
          jsonb_build_object('name', btrim(c.name), 'description', c.description, 'price', c.price, 'category_id', c.category_id,
                             'variant', c.variant, 'stock', c.stock, 'age_groups', to_jsonb(c.age_groups), 'condition', c.condition,
                             'width_cm', c.width_cm, 'length_cm', c.length_cm, 'images', to_jsonb(imgs), 'source_hash', c.source_hash),
          p_user)
  on conflict (candidate_id) do update set product_id = excluded.product_id, baseline = excluded.baseline, created_by = excluded.created_by, created_at = now();

  return jsonb_build_object('product_id', pid, 'already', false);
end;
$$;

revoke all on function public.meta_import_candidate(uuid, text[], text) from public, anon, authenticated;
grant execute on function public.meta_import_candidate(uuid, text[], text) to service_role;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.meta_images        enable row level security;
alter table public.meta_media_images  enable row level security;
alter table public.meta_product_links enable row level security;

drop policy if exists "meta_images_select_authenticated" on public.meta_images;
create policy "meta_images_select_authenticated" on public.meta_images for select to authenticated using (true);
drop policy if exists "meta_media_images_select_authenticated" on public.meta_media_images;
create policy "meta_media_images_select_authenticated" on public.meta_media_images for select to authenticated using (true);
drop policy if exists "meta_product_links_select_authenticated" on public.meta_product_links;
create policy "meta_product_links_select_authenticated" on public.meta_product_links for select to authenticated using (true);

revoke all on public.meta_images, public.meta_media_images, public.meta_product_links from anon;
revoke insert, update, delete, truncate on public.meta_images, public.meta_media_images, public.meta_product_links from authenticated;
grant select on public.meta_images, public.meta_media_images, public.meta_product_links to authenticated;
grant select, insert, update, delete on public.meta_images, public.meta_media_images, public.meta_product_links to service_role;
