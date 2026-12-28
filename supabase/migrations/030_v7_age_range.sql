-- =========================================================================================
-- TESOROS INFANTILES ABBY — V7 · FASE 1: edad mínima y máxima recomendada (en meses)
-- Idempotente y no destructiva:
--   * agrega products.min_age_months / max_age_months (y lo mismo en meta_candidates);
--   * convierte una sola vez los grupos actuales (age_groups) a meses, solo donde la edad mínima está vacía;
--   * CONSERVA la columna age_groups (no se borra ni se modifica): queda como respaldo;
--   * la importación de Facebook copia también las dos columnas nuevas.
--
-- Significado:
--   min_age_months NULL           → sin edad indicada
--   max_age_months NULL           → sin límite máximo («Desde 1 año», «Desde el nacimiento»)
-- Grupos anteriores → meses: 0-12 meses = 0–12 · 1-2 años = 12–24 · 2-3 años = 24–36 · 3-4 años = 36–48
--                            4-5 años = 48–60 · 5-6 años = 60–72
-- Un producto con varios grupos toma la mínima del grupo más bajo y la máxima del más alto
-- («2-3 / 3-4 / 4-5 / 5-6 años» → 24–72 → «2 a 6 años»).
-- =========================================================================================

alter table public.products
  add column if not exists min_age_months integer,
  add column if not exists max_age_months integer;

alter table public.meta_candidates
  add column if not exists min_age_months integer,
  add column if not exists max_age_months integer;

comment on column public.products.min_age_months is 'V7: edad mínima recomendada, en meses (0 = desde el nacimiento). NULL = sin edad indicada.';
comment on column public.products.max_age_months is 'V7: edad máxima recomendada, en meses. NULL = sin límite máximo.';
comment on column public.products.age_groups is 'V3 (respaldo desde V7): grupos etarios anteriores. La tienda usa min_age_months / max_age_months.';

-- Validaciones (0 a 18 años; máxima ≥ mínima; no hay máxima sin mínima)
do $$
declare t text;
begin
  foreach t in array array['products', 'meta_candidates'] loop
    -- Se vuelve a crear en cada ejecución (idempotente): siempre queda la versión vigente
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_age_range_check');
    execute format(
      'alter table public.%I add constraint %I check (
         (min_age_months is null and max_age_months is null)
         or (min_age_months is not null and min_age_months between 0 and 216
             and (max_age_months is null or (max_age_months between 0 and 216 and max_age_months >= min_age_months)))
       )', t, t || '_age_range_check');
  end loop;
end $$;

create index if not exists idx_products_age_range on public.products (min_age_months, max_age_months);

-- Grupos → rango en meses. Valores desconocidos se ignoran; sin grupos conocidos → (NULL, NULL).
create or replace function public.age_groups_to_months(p_groups text[], out min_months integer, out max_months integer)
language sql
immutable
set search_path = public
as $$
  with b(g, lo, hi) as (
    values ('0-12 meses', 0, 12), ('1-2 años', 12, 24), ('2-3 años', 24, 36),
           ('3-4 años', 36, 48), ('4-5 años', 48, 60), ('5-6 años', 60, 72)
  )
  select min(b.lo), max(b.hi) from b where b.g = any(coalesce(p_groups, '{}'))
$$;

-- Conversión inicial (una sola vez: solo donde la edad mínima sigue vacía)
update public.products p
   set min_age_months = r.min_months, max_age_months = r.max_months
  from (select id, (public.age_groups_to_months(age_groups)).* from public.products
         where min_age_months is null and coalesce(array_length(age_groups, 1), 0) > 0) r
 where p.id = r.id and r.min_months is not null;

update public.meta_candidates c
   set min_age_months = r.min_months, max_age_months = r.max_months
  from (select id, (public.age_groups_to_months(age_groups)).* from public.meta_candidates
         where min_age_months is null and coalesce(array_length(age_groups, 1), 0) > 0) r
 where c.id = r.id and r.min_months is not null;

-- Transición: si algo todavía guarda solo age_groups (una versión anterior del panel o de las funciones,
-- desplegada antes que esta), la edad en meses se calcula sola. Si se envían las columnas nuevas, mandan ellas.
create or replace function public.age_range_from_groups_trg()
returns trigger
language plpgsql
set search_path = public
as $$
declare r record;
begin
  if tg_op = 'INSERT' then
    if new.min_age_months is null and new.max_age_months is null and coalesce(array_length(new.age_groups, 1), 0) > 0 then
      r := public.age_groups_to_months(new.age_groups);
      new.min_age_months := r.min_months;
      new.max_age_months := r.max_months;
    end if;
  elsif new.age_groups is distinct from old.age_groups
        and new.min_age_months is not distinct from old.min_age_months
        and new.max_age_months is not distinct from old.max_age_months then
    r := public.age_groups_to_months(new.age_groups);
    new.min_age_months := r.min_months;
    new.max_age_months := r.max_months;
  end if;
  return new;
end;
$$;

drop trigger if exists products_age_range_from_groups on public.products;
create trigger products_age_range_from_groups before insert or update of age_groups on public.products
  for each row execute function public.age_range_from_groups_trg();

drop trigger if exists meta_candidates_age_range_from_groups on public.meta_candidates;
create trigger meta_candidates_age_range_from_groups before insert or update of age_groups on public.meta_candidates
  for each row execute function public.age_range_from_groups_trg();

revoke all on function public.age_range_from_groups_trg() from public, anon, authenticated;

-- Importación desde Facebook: misma función de la 027 (misma firma) + las dos columnas de edad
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
                               min_age_months, max_age_months, condition, condition_detail, width_cm, length_cm)
  values (btrim(c.name), descr, c.price, c.category_id, imgs, c.variant, c.stock, false, c.age_groups,
          c.min_age_months, c.max_age_months, c.condition,
          case when c.condition = 'Usado' then coalesce(c.condition_detail, 'usado') else null end, c.width_cm, c.length_cm)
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
                             'width_cm', c.width_cm, 'length_cm', c.length_cm, 'images', to_jsonb(imgs), 'source_hash', c.source_hash),
          p_user)
  on conflict (candidate_id) do update set product_id = excluded.product_id, baseline = excluded.baseline, created_by = excluded.created_by, created_at = now();

  return jsonb_build_object('product_id', pid, 'already', false);
end;
$$;

revoke all on function public.meta_import_candidate(uuid, text[], text, text) from public, anon, authenticated;
grant execute on function public.meta_import_candidate(uuid, text[], text, text) to service_role;
