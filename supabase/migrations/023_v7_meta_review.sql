-- =============================================================================
-- 023 — V7 · M4: revisión de productos detectados — idempotente y no destructiva
-- =============================================================================
-- Requiere la 020, 021 y 022. No toca products, categories, orders ni store_settings.
--
--  meta_source_items  + estructura confirmada a mano por publicación (varios / uno / sin productos).
--  meta_candidates    + los mismos datos que pide el formulario de Productos: categoría real,
--                       stock (0 por defecto), detalle de «Usado», imágenes elegidas (máx. 7, en
--                       photo_ids, la primera es la principal), quién revisó y origen (auto / manual).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- meta_source_items: estructura confirmada
-- ---------------------------------------------------------------------------
alter table public.meta_source_items
  add column if not exists structure_override     text,          -- multi | single | none (null = automático)
  add column if not exists structure_confirmed_by text,
  add column if not exists structure_confirmed_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'meta_source_items_structure_check') then
    alter table public.meta_source_items add constraint meta_source_items_structure_check
      check (structure_override is null or structure_override in ('multi', 'single', 'none'));
  end if;
end $$;

create index if not exists meta_source_items_structure_idx on public.meta_source_items (source, structure_override);

-- ---------------------------------------------------------------------------
-- meta_candidates: campos del producto
-- ---------------------------------------------------------------------------
alter table public.meta_candidates
  add column if not exists category_id      uuid references public.categories (id) on delete set null,
  add column if not exists stock            integer not null default 0,
  add column if not exists condition_detail text,
  add column if not exists reviewed_by      text,
  add column if not exists origin           text not null default 'auto';   -- auto | manual

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'meta_candidates_stock_check') then
    alter table public.meta_candidates add constraint meta_candidates_stock_check check (stock >= 0 and stock <= 99999);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meta_candidates_origin_check') then
    alter table public.meta_candidates add constraint meta_candidates_origin_check check (origin in ('auto', 'manual'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meta_candidates_condition_check') then
    alter table public.meta_candidates add constraint meta_candidates_condition_check check (condition in ('Nuevo', 'Usado'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meta_candidates_texts_check') then
    alter table public.meta_candidates add constraint meta_candidates_texts_check
      check (char_length(coalesce(name, '')) <= 200 and char_length(coalesce(description, '')) <= 5000 and char_length(coalesce(variant, '')) <= 200);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meta_candidates_photos_check') then
    alter table public.meta_candidates add constraint meta_candidates_photos_check check (coalesce(array_length(photo_ids, 1), 0) <= 50);
  end if;
end $$;

create index if not exists meta_candidates_category_idx on public.meta_candidates (category_id);
create index if not exists meta_candidates_reviewed_idx on public.meta_candidates (source, reviewed_at);
