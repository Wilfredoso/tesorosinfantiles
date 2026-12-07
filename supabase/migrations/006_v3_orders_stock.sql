-- =========================================================
-- TESOROS INFANTILES — V3 / 006: Pedidos, estados y stock atómico
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query
-- (ejecutar DESPUÉS de 005)
--
-- IDEMPOTENTE y NO DESTRUCTIVO: no elimina tablas, columnas ni filas.
-- Los pedidos históricos se conservan y pasan a estado PENDING.
-- Las funciones borran un pedido SOLO cuando el admin lo pide
-- explícitamente y el pedido está CANCELLED (requisito V3).
-- =========================================================

begin;

-- ---------------------------------------------------------
-- 1) Columnas nuevas en orders
-- ---------------------------------------------------------
alter table public.orders
  add column if not exists status               text        not null default 'PENDING',
  add column if not exists stock_deducted       boolean     not null default false,
  add column if not exists updated_at           timestamptz not null default now(),
  add column if not exists customer_first_name  text,
  add column if not exists customer_last_name   text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'orders_status_check') then
    alter table public.orders
      add constraint orders_status_check
      check (status in ('PENDING', 'ACCEPTED', 'CANCELLED'));
  end if;
end $$;

-- Causa raíz del bug de guardado: city era NOT NULL pero el checkout envía
-- null en Retiro y Cercado. Relajar la restricción no afecta datos existentes.
alter table public.orders alter column city drop not null;

create index if not exists idx_orders_status_created on public.orders (status, created_at desc);
create index if not exists idx_orders_items_gin      on public.orders using gin (items jsonb_path_ops);

-- ---------------------------------------------------------
-- 2) Validación/normalización SOLO en INSERT (no toca filas históricas)
--    (se hace en trigger y no en CHECK porque un CHECK NOT VALID también se
--     evalúa en cada UPDATE, y bloquearía cambiar el estado de pedidos
--     antiguos con teléfonos en otro formato)
-- ---------------------------------------------------------
create or replace function public.v3_orders_before_insert()
returns trigger
language plpgsql
as $$
declare
  e jsonb;
begin
  -- Estado y stock los decide el servidor, nunca el cliente
  new.status         := 'PENDING';
  new.stock_deducted := false;
  new.updated_at     := now();

  -- Cliente: nombre y apellidos obligatorios, en mayúsculas
  new.customer_first_name := upper(btrim(coalesce(new.customer_first_name, '')));
  new.customer_last_name  := upper(btrim(coalesce(new.customer_last_name, '')));
  if new.customer_first_name = '' or new.customer_last_name = '' then
    raise exception 'Nombre y apellidos son obligatorios' using errcode = '23514';
  end if;
  new.customer_name := new.customer_first_name || ' ' || new.customer_last_name;

  -- Celular: exactamente 8 dígitos
  new.phone := btrim(coalesce(new.phone, ''));
  if new.phone !~ '^[0-9]{8}$' then
    raise exception 'El celular debe tener exactamente 8 dígitos' using errcode = '23514';
  end if;

  -- Items: arreglo no vacío, cada uno con product_id (uuid) y quantity entera > 0
  if new.items is null or jsonb_typeof(new.items) <> 'array' or jsonb_array_length(new.items) = 0 then
    raise exception 'El pedido debe incluir al menos un producto' using errcode = '23514';
  end if;
  for e in select * from jsonb_array_elements(new.items) loop
    if coalesce(e->>'product_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(e->>'quantity', '') !~ '^[1-9][0-9]*$' then
      raise exception 'Producto inválido en el pedido (falta product_id o cantidad)' using errcode = '23514';
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_orders_before_insert on public.orders;
create trigger trg_orders_before_insert
  before insert on public.orders
  for each row execute function public.v3_orders_before_insert();

-- ---------------------------------------------------------
-- 3) RLS de orders: el INSERT público solo puede crear pedidos PENDING.
--    No se crean políticas de UPDATE/DELETE: los cambios pasan por las RPC.
-- ---------------------------------------------------------
drop policy if exists orders_insert_public on public.orders;
create policy orders_insert_public
  on public.orders for insert
  to anon, authenticated
  with check (status = 'PENDING' and stock_deducted = false);

-- ---------------------------------------------------------
-- 4) RPC: cambiar estado del pedido (atómico)
--    Transiciones: PENDING->ACCEPTED, PENDING->CANCELLED,
--                  CANCELLED->ACCEPTED, ACCEPTED->CANCELLED
--    Descuenta al aceptar, restaura al cancelar un pedido que había
--    descontado. Todo o nada: cualquier excepción revierte la transacción.
-- ---------------------------------------------------------
create or replace function public.admin_set_order_status(p_order_id uuid, p_new_status text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order  public.orders%rowtype;
  v_new    text := upper(btrim(coalesce(p_new_status, '')));
  v_deduct boolean := false;   -- hay que descontar en esta llamada
  v_restore boolean := false;  -- hay que restaurar en esta llamada
  r        record;
  v_stock  integer;
  v_name   text;
  v_short  text := '';
  v_adj    jsonb := '[]'::jsonb;
  v_skipped integer := 0;
begin
  if auth.uid() is null then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  if v_new not in ('ACCEPTED', 'CANCELLED') then
    raise exception 'Estado destino no permitido: %', p_new_status using errcode = '22023';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pedido no encontrado' using errcode = 'P0002';
  end if;

  -- Mismo estado: no-op idempotente (protege contra doble clic / doble descuento)
  if v_order.status = v_new then
    return jsonb_build_object(
      'order_id', v_order.id, 'status', v_order.status,
      'changed', false, 'stock_deducted', v_order.stock_deducted, 'adjustments', v_adj
    );
  end if;

  if not (
       (v_order.status = 'PENDING'   and v_new in ('ACCEPTED', 'CANCELLED'))
    or (v_order.status = 'CANCELLED' and v_new = 'ACCEPTED')
    or (v_order.status = 'ACCEPTED'  and v_new = 'CANCELLED')
  ) then
    raise exception 'Transición no permitida: % -> %', v_order.status, v_new using errcode = '22023';
  end if;

  if v_new = 'ACCEPTED' and not v_order.stock_deducted then v_deduct := true; end if;
  if v_new = 'CANCELLED' and v_order.stock_deducted then v_restore := true; end if;

  -- Validar items solo si hay que mover stock
  if v_deduct or v_restore then
    if v_order.items is null or jsonb_typeof(v_order.items) <> 'array'
       or jsonb_array_length(v_order.items) = 0 then
      raise exception 'El pedido no tiene productos válidos' using errcode = '22023';
    end if;
    if exists (
      select 1 from jsonb_array_elements(v_order.items) e
      where coalesce(e->>'product_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         or coalesce(e->>'quantity', '') !~ '^[1-9][0-9]*$'
    ) then
      raise exception 'Pedido anterior a V3 (sin product_id): no se puede descontar stock automáticamente. Puedes cancelarlo o eliminarlo.'
        using errcode = '22023';
    end if;
  end if;

  if v_deduct then
    -- Pasada 1: bloquear productos en orden de id y reunir TODOS los faltantes
    for r in
      select (e->>'product_id')::uuid as product_id, sum((e->>'quantity')::integer) as qty
      from jsonb_array_elements(v_order.items) e
      group by 1 order by 1
    loop
      select stock, name into v_stock, v_name from public.products where id = r.product_id for update;
      if not found then
        v_short := v_short || format('%s: el producto ya no existe; ', r.product_id);
      elsif v_stock < r.qty then
        v_short := v_short || format('%s: disponible %s, requerido %s; ', v_name, v_stock, r.qty);
      end if;
    end loop;
    if v_short <> '' then
      raise exception 'Stock insuficiente — %', rtrim(v_short, '; ') using errcode = '23514';
    end if;

    -- Pasada 2: descontar
    for r in
      select (e->>'product_id')::uuid as product_id, sum((e->>'quantity')::integer) as qty
      from jsonb_array_elements(v_order.items) e
      group by 1 order by 1
    loop
      update public.products set stock = stock - r.qty where id = r.product_id;
      v_adj := v_adj || jsonb_build_object('product_id', r.product_id, 'delta', -r.qty);
    end loop;
  end if;

  if v_restore then
    for r in
      select (e->>'product_id')::uuid as product_id, sum((e->>'quantity')::integer) as qty
      from jsonb_array_elements(v_order.items) e
      group by 1 order by 1
    loop
      perform 1 from public.products where id = r.product_id for update;
      if found then
        update public.products set stock = stock + r.qty where id = r.product_id;
        v_adj := v_adj || jsonb_build_object('product_id', r.product_id, 'delta', r.qty);
      else
        v_skipped := v_skipped + 1;  -- producto eliminado: nada que restaurar
      end if;
    end loop;
  end if;

  update public.orders
     set status = v_new,
         stock_deducted = case when v_deduct then true when v_restore then false else stock_deducted end,
         updated_at = now()
   where id = v_order.id;

  return jsonb_build_object(
    'order_id', v_order.id, 'status', v_new, 'changed', true,
    'stock_deducted', case when v_deduct then true when v_restore then false else v_order.stock_deducted end,
    'adjustments', v_adj, 'skipped_missing_products', v_skipped
  );
end;
$$;

-- ---------------------------------------------------------
-- 5) RPC: eliminar un pedido CANCELLED (nunca otro estado)
-- ---------------------------------------------------------
create or replace function public.admin_delete_cancelled_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  if auth.uid() is null then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pedido no encontrado' using errcode = 'P0002';
  end if;
  if v_order.status <> 'CANCELLED' then
    raise exception 'Solo se pueden eliminar pedidos cancelados' using errcode = '22023';
  end if;
  if v_order.stock_deducted then
    raise exception 'Inconsistencia: el pedido cancelado aún tiene stock descontado' using errcode = '22023';
  end if;

  delete from public.orders where id = p_order_id;
  return jsonb_build_object('order_id', p_order_id, 'deleted', true);
end;
$$;

-- Solo usuarios autenticados pueden ejecutar las RPC (Supabase concede EXECUTE
-- a anon por defecto: se revoca explícitamente).
revoke all on function public.admin_set_order_status(uuid, text)  from public, anon;
revoke all on function public.admin_delete_cancelled_order(uuid)  from public, anon;
grant execute on function public.admin_set_order_status(uuid, text)  to authenticated;
grant execute on function public.admin_delete_cancelled_order(uuid)  to authenticated;

comment on column public.orders.status is 'PENDING | ACCEPTED | CANCELLED. Solo cambia mediante admin_set_order_status().';
comment on column public.orders.stock_deducted is 'true solo mientras el pedido ACCEPTED tiene su stock descontado. Evita doble descuento.';

commit;
