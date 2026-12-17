-- =============================================================================
-- V7 · M5d — Grupos de duplicados fijos, «No pertenece a este grupo» y descripción con o sin emojis
-- Idempotente y no destructiva: agrega columnas y reemplaza la función de importación por una versión con un
-- parámetro más (la anterior, de 3 parámetros, se elimina para que no haya dos versiones).
-- =============================================================================

-- 1) Grupos de posibles duplicados que ya no se deshacen al cambiar el nombre (puntos 2 y 3)
alter table public.meta_candidates
  add column if not exists dup_group_id uuid,
  add column if not exists dup_excluded uuid[] not null default '{}',
  -- 2) Importar la descripción con emojis (por defecto) o sin emojis (punto 4)
  add column if not exists description_emojis boolean not null default true;

create index if not exists meta_candidates_dup_group_idx on public.meta_candidates (dup_group_id) where dup_group_id is not null;

-- 3) Importación: misma lógica de la 024 + descripción sin emojis cuando la ficha lo pide
drop function if exists public.meta_import_candidate(uuid, text[], text);

create or replace function public.meta_import_candidate(p_candidate_id uuid, p_images text[], p_user text, p_description_plain text default null)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  c   public.meta_candidates%rowtype;
  pid uuid;
  imgs text[] := coalesce(p_images, '{}');
  descr text;
begin
  select * into c from public.meta_candidates where id = p_candidate_id for update;
  if not found then raise exception 'candidate_not_found'; end if;
  if c.status = 'imported' and c.product_id is not null then
    return jsonb_build_object('product_id', c.product_id, 'already', true);
  end if;
  if c.status not in ('ready', 'imported') then raise exception 'candidate_not_ready'; end if;
  if c.name is null or btrim(c.name) = '' or c.price is null or c.category_id is null then raise exception 'candidate_incomplete'; end if;
  if coalesce(array_length(imgs, 1), 0) > 7 then raise exception 'too_many_images'; end if;

  -- V7-M5d: «Sin emojis» → la descripción que envía el servidor sin emojis (con los mismos saltos de línea)
  descr := case when c.description_emojis then c.description else nullif(btrim(p_description_plain), '') end;

  insert into public.products (name, description, price, category_id, images, variant, stock, is_active, age_groups, condition, condition_detail, width_cm, length_cm)
  values (btrim(c.name), descr, c.price, c.category_id, imgs, c.variant, c.stock, false, c.age_groups, c.condition,
          case when c.condition = 'Usado' then coalesce(c.condition_detail, 'usado') else null end, c.width_cm, c.length_cm)
  returning id into pid;

  update public.meta_candidates
     set status = 'imported', product_id = pid, imported_at = now(), imported_by = p_user, import_error = null,
         selected = false, selected_at = null, updated_at = now()
   where id = c.id;

  insert into public.meta_product_links (candidate_id, product_id, source_item_id, baseline, created_by)
  values (c.id, pid, c.source_item_id,
          jsonb_build_object('name', btrim(c.name), 'description', descr, 'price', c.price, 'category_id', c.category_id,
                             'variant', c.variant, 'stock', c.stock, 'age_groups', to_jsonb(c.age_groups), 'condition', c.condition,
                             'width_cm', c.width_cm, 'length_cm', c.length_cm, 'images', to_jsonb(imgs), 'source_hash', c.source_hash),
          p_user)
  on conflict (candidate_id) do update set product_id = excluded.product_id, baseline = excluded.baseline, created_by = excluded.created_by, created_at = now();

  return jsonb_build_object('product_id', pid, 'already', false);
end;
$$;


revoke all on function public.meta_import_candidate(uuid, text[], text, text) from public, anon, authenticated;
grant execute on function public.meta_import_candidate(uuid, text[], text, text) to service_role;
