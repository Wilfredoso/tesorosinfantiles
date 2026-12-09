-- =============================================================================
-- 022 — V7 · M3: detección de productos y filtro del catálogo — idempotente y no destructiva
-- =============================================================================
-- Requiere la 020 y la 021. No toca products, categories, orders ni store_settings.
--
--  meta_candidates      Fichas de producto PROPUESTAS a partir de cada publicación (0, 1 o N) o de cada
--                       producto del catálogo. Nada se publica en la tienda: se revisan en M4 y se
--                       importan como borradores en M5.
--  meta_keyword_rules   Palabras que deciden qué productos del catálogo de Meta son de la tienda
--                       («incluir») y cuáles no («excluir»). Se editan en el panel.
--  meta_source_items    + columnas de detección y de relevancia (catálogo).
--
-- Lectura para administradores autenticados; escritura solo del servidor (service role).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- meta_source_items: estado de detección y relevancia
-- ---------------------------------------------------------------------------
alter table public.meta_source_items
  add column if not exists relevance          text,          -- catálogo: relevant | review | excluded (null = sin clasificar)
  add column if not exists relevance_reason   text,
  add column if not exists relevance_override text,          -- keep | discard (decisión manual; gana a las reglas)
  add column if not exists detected_hash      text,          -- content_hash con el que se detectó
  add column if not exists detected_version   integer,
  add column if not exists detected_at        timestamptz,
  add column if not exists candidate_count    integer;

-- true cuando el contenido cambió desde la última detección (o nunca se detectó)
alter table public.meta_source_items
  add column if not exists needs_detection boolean generated always as (detected_hash is distinct from content_hash) stored;

create index if not exists meta_source_items_relevance_idx on public.meta_source_items (source, relevance);
create index if not exists meta_source_items_detect_idx on public.meta_source_items (source, needs_detection);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'meta_source_items_relevance_check') then
    alter table public.meta_source_items add constraint meta_source_items_relevance_check check (relevance is null or relevance in ('relevant', 'review', 'excluded'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meta_source_items_override_check') then
    alter table public.meta_source_items add constraint meta_source_items_override_check check (relevance_override is null or relevance_override in ('keep', 'discard'));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- meta_candidates
-- ---------------------------------------------------------------------------
create table if not exists public.meta_candidates (
  id                  uuid primary key default gen_random_uuid(),
  connection_id       uuid not null references public.meta_connections (id) on delete cascade,
  source_item_id      uuid not null references public.meta_source_items (id) on delete cascade,
  source              text not null,                    -- post | catalog
  ordinal             integer not null default 1,       -- orden dentro de la publicación
  fingerprint         text not null,                    -- huella del nombre: estable entre detecciones
  kind                text not null,                    -- single | multi | set | catalog
  name                text,
  description         text,
  price               numeric(10, 2),                   -- null = el texto no trae precio (se completa al revisar)
  age_groups          text[] not null default '{}',
  width_cm            numeric(6, 2),
  length_cm           numeric(6, 2),
  category_hint       text,                             -- nombre de categoría sugerido (se resuelve al importar)
  condition           text not null default 'Nuevo',
  variant             text,
  photo_ids           text[] not null default '{}',     -- fotos asignadas (ids de meta_source_items.media)
  suggested_photo_ids text[] not null default '{}',     -- sugerencia por orden; sin asignar hasta revisar
  segment             text,                             -- línea del texto de la que salió
  confidence          jsonb not null default '{}'::jsonb,
  issues              text[] not null default '{}',     -- sin_precio, fotos_por_asignar, conteo_no_coincide…
  status              text not null default 'incomplete',
  detector_version    integer not null default 1,
  source_hash         text,                             -- content_hash del origen al detectar
  reviewed_at         timestamptz,                      -- M4: una vez revisado, la detección automática no lo reemplaza
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create unique index if not exists meta_candidates_key on public.meta_candidates (source_item_id, fingerprint);
create index if not exists meta_candidates_status_idx on public.meta_candidates (source, status);
create index if not exists meta_candidates_item_idx on public.meta_candidates (source_item_id, ordinal);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'meta_candidates_source_check') then
    alter table public.meta_candidates add constraint meta_candidates_source_check check (source in ('post', 'catalog'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meta_candidates_kind_check') then
    alter table public.meta_candidates add constraint meta_candidates_kind_check check (kind in ('single', 'multi', 'set', 'catalog'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meta_candidates_status_check') then
    alter table public.meta_candidates add constraint meta_candidates_status_check
      check (status in ('ready', 'incomplete', 'ambiguous', 'needs_review', 'discarded', 'imported', 'error'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meta_candidates_price_check') then
    alter table public.meta_candidates add constraint meta_candidates_price_check check (price is null or price >= 0);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- meta_keyword_rules (+ reglas iniciales solo si la tabla está vacía: borrar una regla no la «resucita»)
-- ---------------------------------------------------------------------------
create table if not exists public.meta_keyword_rules (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null,              -- include | exclude
  term        text not null,              -- tal como se escribió
  term_key    text not null,              -- en minúsculas y sin tildes (para no duplicar)
  created_by  text,
  created_at  timestamptz not null default now()
);

create unique index if not exists meta_keyword_rules_key on public.meta_keyword_rules (kind, term_key);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'meta_keyword_rules_kind_check') then
    alter table public.meta_keyword_rules add constraint meta_keyword_rules_kind_check check (kind in ('include', 'exclude'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meta_keyword_rules_term_check') then
    alter table public.meta_keyword_rules add constraint meta_keyword_rules_term_check check (char_length(term) between 2 and 40);
  end if;
end $$;

insert into public.meta_keyword_rules (kind, term, term_key, created_by)
select r.kind, r.term, r.term_key, 'inicial'
from (values
  ('exclude', 'jean', 'jean'), ('exclude', 'pantalón', 'pantalon'), ('exclude', 'short', 'short'), ('exclude', 'polera', 'polera'),
  ('exclude', 'blusa', 'blusa'), ('exclude', 'vestido', 'vestido'), ('exclude', 'camisa', 'camisa'), ('exclude', 'chompa', 'chompa'),
  ('exclude', 'falda', 'falda'), ('exclude', 'zara', 'zara'), ('exclude', 'zapatilla', 'zapatilla'), ('exclude', 'mujer', 'mujer'),
  ('exclude', 'dama', 'dama'), ('exclude', 'hombre', 'hombre'), ('exclude', 'caballero', 'caballero'), ('exclude', 'adulto', 'adulto'),
  ('exclude', 'calza', 'calza'), ('exclude', 'brasier', 'brasier'), ('exclude', 'lencería', 'lenceria'), ('exclude', 'chamarra', 'chamarra'),
  ('exclude', 'casaca', 'casaca'), ('exclude', 'perfume', 'perfume'), ('exclude', 'maquillaje', 'maquillaje'),
  ('include', 'niño', 'nino'), ('include', 'niña', 'nina'), ('include', 'bebé', 'bebe'), ('include', 'infantil', 'infantil'),
  ('include', 'juguete', 'juguete'), ('include', 'libro', 'libro'), ('include', 'cuento', 'cuento'), ('include', 'peluche', 'peluche'),
  ('include', 'rompecabezas', 'rompecabezas'), ('include', 'didáctico', 'didactico'), ('include', 'montessori', 'montessori'),
  ('include', 'lego', 'lego'), ('include', 'muñeca', 'muneca'), ('include', 'crayones', 'crayones'), ('include', 'plastilina', 'plastilina'),
  ('include', 'stickers', 'stickers'), ('include', 'sonajero', 'sonajero'), ('include', 'colorear', 'colorear'), ('include', 'baby', 'baby'),
  ('include', 'kids', 'kids')
) as r(kind, term, term_key)
where not exists (select 1 from public.meta_keyword_rules)
on conflict (kind, term_key) do nothing;

-- ---------------------------------------------------------------------------
-- Actualizaciones en bloque (solo el servidor): una llamada por lote en vez de una por fila
-- ---------------------------------------------------------------------------
create or replace function public.meta_set_item_detection(p_rows jsonb)
returns integer
language sql
set search_path = public
as $$
  with upd as (
    update public.meta_source_items i
       set detected_hash    = x.detected_hash,
           detected_version = x.detected_version,
           detected_at      = x.detected_at,
           candidate_count  = x.candidate_count,
           relevance        = coalesce(x.relevance, i.relevance),
           relevance_reason = coalesce(x.relevance_reason, i.relevance_reason)
      from jsonb_to_recordset(p_rows) as x(id uuid, detected_hash text, detected_version integer, detected_at timestamptz,
                                           candidate_count integer, relevance text, relevance_reason text)
     where i.id = x.id
    returning 1
  )
  select count(*)::integer from upd;
$$;

create or replace function public.meta_set_item_relevance(p_rows jsonb)
returns integer
language sql
set search_path = public
as $$
  with upd as (
    update public.meta_source_items i
       set relevance = x.relevance, relevance_reason = x.relevance_reason
      from jsonb_to_recordset(p_rows) as x(id uuid, relevance text, relevance_reason text)
     where i.id = x.id and (i.relevance is distinct from x.relevance or i.relevance_reason is distinct from x.relevance_reason)
    returning 1
  )
  select count(*)::integer from upd;
$$;

revoke all on function public.meta_set_item_detection(jsonb) from public, anon, authenticated;
revoke all on function public.meta_set_item_relevance(jsonb) from public, anon, authenticated;
grant execute on function public.meta_set_item_detection(jsonb) to service_role;
grant execute on function public.meta_set_item_relevance(jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.meta_candidates    enable row level security;
alter table public.meta_keyword_rules enable row level security;

drop policy if exists "meta_candidates_select_authenticated" on public.meta_candidates;
create policy "meta_candidates_select_authenticated" on public.meta_candidates for select to authenticated using (true);

drop policy if exists "meta_keyword_rules_select_authenticated" on public.meta_keyword_rules;
create policy "meta_keyword_rules_select_authenticated" on public.meta_keyword_rules for select to authenticated using (true);

revoke all on public.meta_candidates, public.meta_keyword_rules from anon;
revoke insert, update, delete, truncate on public.meta_candidates, public.meta_keyword_rules from authenticated;
grant select on public.meta_candidates, public.meta_keyword_rules to authenticated;
grant select, insert, update, delete on public.meta_candidates, public.meta_keyword_rules to service_role;
-- (Supabase ya da estos permisos al service role; se dejan explícitos por claridad)
grant select, insert, update, delete on public.meta_runs, public.meta_source_items to service_role;
