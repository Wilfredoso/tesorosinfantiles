-- =========================================================================================
-- TESOROS INFANTILES ABBY — V7 · FASE 4: cantidad de productos por categoría (Administración → Productos)
-- Idempotente y no destructiva: solo crea (o reemplaza) una función de LECTURA. No modifica tablas ni datos.
--
-- Devuelve, en UNA sola consulta, cuántos productos hay en cada categoría con los mismos filtros que la tabla
-- (búsqueda, estado, condición y stock). category_id NULL = «Sin categoría» (p. ej. de una categoría eliminada:
-- la FK es «on delete set null», así que el producto nunca se pierde).
-- security invoker: respeta las políticas RLS existentes (solo el administrador ve los productos inactivos).
-- =========================================================================================

create or replace function public.admin_product_counts(
  p_search    text    default null,   -- parte del nombre (sin distinguir mayúsculas)
  p_active    boolean default null,   -- null = todos · true = activos · false = inactivos
  p_condition text    default null,   -- 'Nuevo' | 'Usado' | 'En Oferta' | 'En Promoción' (incluye las condiciones antiguas)
  p_stock     text    default null,   -- null | 'agotados' | 'bajo'
  p_low_max   integer default 3       -- umbral de «Stock bajo» (store_settings.low_stock_max)
)
returns table (category_id uuid, total bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select p.category_id, count(*)::bigint as total
  from public.products p
  where (coalesce(btrim(p_search), '') = '' or position(lower(btrim(p_search)) in lower(p.name)) > 0)
    and (p_active is null or p.is_active = p_active)
    and (p_condition is null
         or p.condition = p_condition
         or (p_condition = 'En Oferta'    and p.condition = 'Oferta Nuevo')
         or (p_condition = 'En Promoción' and p.condition = 'Oferta Usado'))
    and (p_stock is null
         or (p_stock = 'agotados' and coalesce(p.stock, 0) <= 0)
         or (p_stock = 'bajo' and coalesce(p.stock, 0) between 1 and greatest(1, coalesce(p_low_max, 3))))
  group by p.category_id
$$;

revoke all on function public.admin_product_counts(text, boolean, text, text, integer) from public, anon;
grant execute on function public.admin_product_counts(text, boolean, text, text, integer) to authenticated;

comment on function public.admin_product_counts(text, boolean, text, text, integer) is
  'V7 · FASE 4: cantidad de productos por categoría con los filtros de Administración → Productos (solo lectura).';
