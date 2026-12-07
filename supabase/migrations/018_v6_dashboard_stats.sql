-- =========================================================
-- TESOROS INFANTILES — V6 / 018: Estadísticas de ventas del Dashboard (Entrega V6-5)
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query  (después de 017)
--
-- IDEMPOTENTE y NO DESTRUCTIVA: solo crea o reemplaza UNA función de lectura. No crea, modifica ni borra
-- tablas, columnas, filas, índices ni políticas. (El índice por estado y fecha ya existe desde la 006.)
--
-- admin_dashboard_sales(p_from, p_to, p_bucket, p_limit) → jsonb
--   · SECURITY INVOKER: se ejecuta con los permisos de quien llama, así que respeta la RLS de orders
--     (solo los usuarios autenticados pueden leer pedidos). Además exige sesión y no se concede a anon.
--   · Solo cuenta pedidos ACCEPTED (excluye PENDING y CANCELLED). Un pedido cuenta una sola vez.
--   · Período: orders.created_at (fecha del pedido) en [p_from, p_to). p_from nulo = todo el período.
--   · Unidades vendidas = suma de items[].quantity (enteros positivos).
--   · Más vendidos: agrupados SOLO por items[].product_id (uuid válido). Los artículos de pedidos antiguos sin
--     product_id NO se asocian a productos actuales (ni por nombre): se informan aparte (legacy_units).
--   · Series agrupadas por día, semana (lunes) o mes en hora de Bolivia (America/La_Paz), sin huecos.
--   · Período anterior de igual duración (para la comparación porcentual), solo si p_from no es nulo.
--   · Es una vista de las ventas históricas: no lee ni modifica el inventario actual.
-- =========================================================

begin;

create or replace function public.admin_dashboard_sales(
  p_from   timestamptz,
  p_to     timestamptz,
  p_bucket text    default 'day',
  p_limit  integer default 5
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_tz      constant text := 'America/La_Paz';
  v_to      timestamptz := coalesce(p_to, now());
  v_from    timestamptz := p_from;
  v_start   timestamptz;
  v_step    interval;
  v_limit   integer := least(greatest(coalesce(p_limit, 5), 1), 50);
  v_result  jsonb;
begin
  if auth.uid() is null then
    raise exception 'Se requiere una sesión de administrador' using errcode = '42501';
  end if;
  if p_bucket is null or p_bucket not in ('day', 'week', 'month') then
    raise exception 'p_bucket debe ser day, week o month' using errcode = '22023';
  end if;
  if v_from is not null and v_from >= v_to then
    raise exception 'El inicio del período debe ser anterior al fin' using errcode = '22023';
  end if;

  v_step := case p_bucket when 'day' then interval '1 day' when 'week' then interval '1 week' else interval '1 month' end;

  -- Inicio de la serie: el inicio del período o, para «todo el período», el primer pedido aceptado
  v_start := coalesce(v_from, (select min(created_at) from public.orders where status = 'ACCEPTED'));

  with
  acc as (                -- pedidos aceptados del período (una fila por pedido)
    select o.id, o.created_at, coalesce(o.total, 0) as total, o.items
      from public.orders o
     where o.status = 'ACCEPTED'
       and o.created_at < v_to
       and (v_from is null or o.created_at >= v_from)
  ),
  items as (              -- artículos con cantidad válida; product_id solo si es un uuid válido
    select a.id as order_id,
           a.created_at,
           case when coalesce(e->>'product_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                then (e->>'product_id')::uuid end as product_id,
           nullif(btrim(coalesce(e->>'name', '')), '') as name,
           case when coalesce(e->>'quantity', '') ~ '^[0-9]{1,9}$' then (e->>'quantity')::integer else 0 end as qty
      from acc a
      cross join lateral jsonb_array_elements(case when jsonb_typeof(a.items) = 'array' then a.items else '[]'::jsonb end) e
     where jsonb_typeof(e) = 'object'
  ),
  buckets as (            -- todos los tramos del período, aunque no tengan ventas
    select gs::date as bucket
      from generate_series(
             date_trunc(p_bucket, v_start at time zone v_tz),
             date_trunc(p_bucket, (v_to - interval '1 microsecond') at time zone v_tz),
             v_step) gs
     where v_start is not null
  ),
  ord_b as (
    select date_trunc(p_bucket, created_at at time zone v_tz)::date as bucket, count(*) as orders, sum(total) as amount
      from acc group by 1
  ),
  unit_b as (
    select date_trunc(p_bucket, created_at at time zone v_tz)::date as bucket, sum(qty) as units
      from items group by 1
  ),
  top as (
    select product_id,
           sum(qty) as units,
           count(distinct order_id) as orders,
           (array_agg(name order by created_at desc) filter (where name is not null))[1] as name
      from items
     where product_id is not null and qty > 0
     group by product_id
     order by sum(qty) desc, max(created_at) desc
     limit v_limit
  ),
  prev as (               -- período anterior de igual duración
    select count(*) as orders,
           coalesce(sum((
             select coalesce(sum(case when coalesce(e->>'quantity', '') ~ '^[0-9]{1,9}$' then (e->>'quantity')::integer else 0 end), 0)
               from jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) e
              where jsonb_typeof(e) = 'object'
           )), 0) as units
      from public.orders o
     where v_from is not null
       and o.status = 'ACCEPTED'
       and o.created_at >= v_from - (v_to - v_from)
       and o.created_at < v_from
  )
  select jsonb_build_object(
    'from', v_from,
    'to', v_to,
    'bucket', p_bucket,
    'orders', (select count(*) from acc),
    'units', (select coalesce(sum(qty), 0) from items),
    'amount', (select coalesce(sum(total), 0) from acc),
    'legacy_units', (select coalesce(sum(qty), 0) from items where product_id is null),
    'previous', case when v_from is null then null
                     else (select jsonb_build_object('orders', orders, 'units', units) from prev) end,
    'series', coalesce((
       select jsonb_agg(jsonb_build_object(
                'bucket', to_char(b.bucket, 'YYYY-MM-DD'),
                'orders', coalesce(ob.orders, 0),
                'units', coalesce(ub.units, 0),
                'amount', coalesce(ob.amount, 0)) order by b.bucket)
         from buckets b
         left join ord_b ob on ob.bucket = b.bucket
         left join unit_b ub on ub.bucket = b.bucket), '[]'::jsonb),
    'top', coalesce((
       select jsonb_agg(jsonb_build_object('product_id', product_id, 'name', name, 'units', units, 'orders', orders)
                        order by units desc)
         from top), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

comment on function public.admin_dashboard_sales(timestamptz, timestamptz, text, integer) is
  'V6: ventas del Dashboard (solo pedidos ACCEPTED, por created_at, hora de Bolivia). SECURITY INVOKER: respeta la RLS de orders.';

revoke all on function public.admin_dashboard_sales(timestamptz, timestamptz, text, integer) from public, anon;
grant execute on function public.admin_dashboard_sales(timestamptz, timestamptz, text, integer) to authenticated;

notify pgrst, 'reload schema';

commit;

-- =========================================================
-- VERIFICACIÓN (ejecutar aparte, con sesión: en el SQL Editor auth.uid() es nulo y la función lo rechaza)
-- =========================================================
-- select to_regprocedure('public.admin_dashboard_sales(timestamptz,timestamptz,text,integer)') is not null;  -- true
-- select has_function_privilege('anon', 'public.admin_dashboard_sales(timestamptz,timestamptz,text,integer)', 'execute');  -- false
