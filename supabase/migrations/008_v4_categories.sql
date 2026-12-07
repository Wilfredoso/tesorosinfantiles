-- =========================================================
-- TESOROS INFANTILES — V4 / 008: Categorías con slug estable y estado activo
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query
-- (ejecutar DESPUÉS de 007 y ANTES de publicar el código V4 Fase 1)
--
-- IDEMPOTENTE y NO DESTRUCTIVO: solo ADD COLUMN IF NOT EXISTS, relleno de
-- valores nulos, índices/políticas/funciones recreables. No borra tablas,
-- columnas ni filas. Los productos conservan su category_id.
--
-- Qué hace:
--   1) categories.slug        clave estable para URLs (?categoria=...).
--   2) categories.is_active   true = visible en la tienda pública.
--   3) Trigger que genera el slug al crear una categoría (si no se envía).
--   4) RLS: el público solo ve categorías activas; el admin ve todas.
-- =========================================================

begin;

-- ---------------------------------------------------------
-- 1) Columnas nuevas
-- ---------------------------------------------------------
alter table public.categories
  add column if not exists slug      text,
  add column if not exists is_active boolean not null default true;

-- ---------------------------------------------------------
-- 2) Función auxiliar: nombre -> slug (sin extensión unaccent)
--    "Material Escolar" -> material-escolar
--    "Aprendizaje y Desarrollo" -> aprendizaje-desarrollo (conserva el
--    slug acordado en el prompt V4; el nombre ya no define la URL después)
-- ---------------------------------------------------------
create or replace function public.v4_slugify(p_name text)
returns text
language sql
immutable
as $$
  select case
    when base = 'aprendizaje-y-desarrollo' then 'aprendizaje-desarrollo'
    when base = '' then 'categoria'
    else base
  end
  from (
    select trim(both '-' from regexp_replace(
             translate(lower(btrim(coalesce(p_name, ''))), 'áéíóúüñ', 'aeiouun'),
             '[^a-z0-9]+', '-', 'g')) as base
  ) s
$$;

-- ---------------------------------------------------------
-- 3) Relleno de categorías existentes (solo donde slug es NULL).
--    Si dos nombres produjeran el mismo slug, se añade -2, -3...
-- ---------------------------------------------------------
with computed as (
  select id,
         public.v4_slugify(name) as base,
         row_number() over (
           partition by public.v4_slugify(name)
           order by created_at, id
         ) as n
  from public.categories
  where slug is null
)
update public.categories c
   set slug = case when computed.n = 1 then computed.base
                   else computed.base || '-' || computed.n end
  from computed
 where c.id = computed.id;

-- Ya no hay nulos: slug pasa a ser obligatorio y único
alter table public.categories alter column slug set not null;

create unique index if not exists idx_categories_slug on public.categories (slug);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'categories_slug_format_check') then
    alter table public.categories
      add constraint categories_slug_format_check
      check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
  end if;
end $$;

-- ---------------------------------------------------------
-- 4) Trigger: al INSERTAR sin slug, lo genera desde el nombre (y evita
--    colisiones). En UPDATE el slug NO se regenera: renombrar una categoría
--    no cambia su URL. Si un UPDATE envía slug vacío, conserva el anterior.
-- ---------------------------------------------------------
create or replace function public.v4_categories_set_slug()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_base text;
  v_slug text;
  v_n    integer := 1;
begin
  if tg_op = 'UPDATE' then
    if new.slug is null or btrim(new.slug) = '' then
      new.slug := old.slug;
    end if;
    return new;
  end if;

  if new.slug is null or btrim(new.slug) = '' then
    v_base := public.v4_slugify(new.name);
    v_slug := v_base;
    while exists (select 1 from public.categories where slug = v_slug) loop
      v_n := v_n + 1;
      v_slug := v_base || '-' || v_n;
    end loop;
    new.slug := v_slug;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_categories_set_slug on public.categories;
create trigger trg_categories_set_slug
  before insert or update on public.categories
  for each row execute function public.v4_categories_set_slug();

-- ---------------------------------------------------------
-- 5) RLS (mismo patrón que 007 en products)
--    - anon / authenticated: solo categorías activas
--    - authenticated (admin): todas, para administrarlas
--    El frontend público además filtra is_active=true, porque un admin con
--    sesión abierta también ve las inactivas en la tienda sin ese filtro.
--    Los productos de una categoría inactiva siguen siendo visibles; llegan
--    con category = null (la fila de categoría no es visible para el público).
-- ---------------------------------------------------------
drop policy if exists categories_select_public on public.categories;
create policy categories_select_public
  on public.categories for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists categories_select_admin on public.categories;
create policy categories_select_admin
  on public.categories for select
  to authenticated
  using (true);

comment on column public.categories.slug is 'Clave estable para URLs (?categoria=slug). Se genera al crear y no cambia al renombrar.';
comment on column public.categories.is_active is 'true = visible en la tienda pública. false = oculta pero conservada (no se elimina).';

commit;

-- =========================================================
-- VERIFICACIÓN (ejecutar aparte, es solo lectura)
-- =========================================================
-- select name, slug, is_active from public.categories order by name;
--   -> 4 filas: aprendizaje-desarrollo, juguetes, libros, material-escolar; todas activas.
-- select count(*) from public.products;   -- debe seguir siendo 14
-- select policyname, roles, qual from pg_policies
--  where schemaname='public' and tablename='categories' and cmd='SELECT';
