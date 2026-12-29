-- =========================================================================================
-- TESOROS INFANTILES ABBY — V7 · FASE 5: mejoras del Catálogo PDF
-- Idempotente y no destructiva (se puede ejecutar más de una vez; no borra ni cambia datos):
--   * products.catalog_description y meta_candidates.catalog_description: «Desc. Catálogo PDF»,
--     resumen corto para la ficha del PDF (máx. 250 caracteres; NULL = no se imprime). NO reemplaza
--     a la descripción.
--   * store_settings.catalog_pdf_store_text: «Tienda online» del encabezado del PDF (máx. 80; '' = no se muestra).
--   * meta_import_candidate (misma firma que la 030): al importar desde Facebook copia también el resumen.
-- Requiere 019 y 030.
-- =========================================================================================

alter table public.products        add column if not exists catalog_description text;
alter table public.meta_candidates add column if not exists catalog_description text;
alter table public.store_settings  add column if not exists catalog_pdf_store_text text not null default '';

alter table public.products drop constraint if exists products_catalog_description_check;
alter table public.products
  add constraint products_catalog_description_check check (catalog_description is null or char_length(catalog_description) <= 250);

alter table public.meta_candidates drop constraint if exists meta_candidates_catalog_description_check;
alter table public.meta_candidates
  add constraint meta_candidates_catalog_description_check check (catalog_description is null or char_length(catalog_description) <= 250);

alter table public.store_settings drop constraint if exists store_settings_catalog_pdf_store_text_check;
alter table public.store_settings
  add constraint store_settings_catalog_pdf_store_text_check check (char_length(catalog_pdf_store_text) <= 80);

comment on column public.products.catalog_description is 'V7 · FASE 5: «Desc. Catálogo PDF», resumen de la ficha del PDF (máx. 250; NULL = no se imprime). No reemplaza a description.';
comment on column public.meta_candidates.catalog_description is 'V7 · FASE 5: «Desc. Catálogo PDF» del producto propuesto; se copia al importar.';
comment on column public.store_settings.catalog_pdf_store_text is 'V7 · FASE 5: «Tienda online» del encabezado del PDF (máx. 80, hasta 2 líneas). Vacío = no se muestra.';

-- Importación desde Facebook: misma función de la 030 (misma firma) + el resumen del Catálogo PDF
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

  descr := case when c.description_emojis then c.description else nullif(btrim(p_description_plain), '') end;

  insert into public.products (name, description, price, category_id, images, variant, stock, is_active, age_groups,
                               min_age_months, max_age_months, condition, condition_detail, width_cm, length_cm, catalog_description)
  values (btrim(c.name), descr, c.price, c.category_id, imgs, c.variant, c.stock, false, c.age_groups,
          c.min_age_months, c.max_age_months, c.condition,
          case when c.condition = 'Usado' then coalesce(c.condition_detail, 'usado') else null end, c.width_cm, c.length_cm,
          nullif(btrim(c.catalog_description), ''))
  returning id into pid;

  update public.meta_candidates
     set status = 'imported', product_id = pid, imported_at = now(), imported_by = p_user, import_error = null,
         selected = false, selected_at = null, updated_at = now()
   where id = c.id;

  insert into public.meta_product_links (candidate_id, product_id, source_item_id, baseline, created_by)
  values (c.id, pid, c.source_item_id,
          jsonb_build_object('name', btrim(c.name), 'description', descr, 'price', c.price, 'category_id', c.category_id,
                             'variant', c.variant, 'stock', c.stock, 'age_groups', to_jsonb(c.age_groups),
                             'min_age_months', c.min_age_months, 'max_age_months', c.max_age_months, 'condition', c.condition,
                             'width_cm', c.width_cm, 'length_cm', c.length_cm, 'catalog_description', nullif(btrim(c.catalog_description), ''),
                             'images', to_jsonb(imgs), 'source_hash', c.source_hash),
          p_user)
  on conflict (candidate_id) do update set product_id = excluded.product_id, baseline = excluded.baseline, created_by = excluded.created_by, created_at = now();

  return jsonb_build_object('product_id', pid, 'already', false);
end;
$$;

revoke all on function public.meta_import_candidate(uuid, text[], text, text) from public, anon, authenticated;
grant execute on function public.meta_import_candidate(uuid, text[], text, text) to service_role;
