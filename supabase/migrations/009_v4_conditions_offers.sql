-- =========================================================
-- TESOROS INFANTILES — V4 / 009: Condiciones, ofertas y promociones
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query
-- (ejecutar DESPUÉS de 008 y ANTES de publicar el código V4 Fase 2)
--
-- IDEMPOTENTE y NO DESTRUCTIVO: no borra tablas, columnas ni filas, y NO convierte
-- ni inventa precios. Los productos con la condición antigua «Oferta Nuevo» /
-- «Oferta Usado» (si existieran) se conservan tal cual y quedan identificables por su
-- propio valor para que el admin los revise.
--
-- Qué hace:
--   1) Columnas de oferta y promoción en products.
--   2) products_condition_check: Nuevo, Usado, En Oferta, En Promoción (+ 2 antiguos).
--   3) Validaciones de negocio en la base (CHECK).
--   4) v4_effective_price(): fuente única del precio vigente (la usa también el trigger).
--   5) Trigger de pedidos: rechaza precios/total que no coinciden con el precio vigente.
--
-- Zona horaria de negocio: America/La_Paz (UTC-4, sin horario de verano). Las fechas de
-- fin se guardan como timestamptz (instante absoluto); la interfaz las muestra en hora de
-- Bolivia. Una oferta limitada vale mientras now() < fin (el fin es el final del minuto
-- elegido; ver pricing.js).
-- =========================================================

begin;

-- ---------------------------------------------------------
-- 1) Columnas nuevas
-- ---------------------------------------------------------
alter table public.products
  add column if not exists sale_type                  text,
  add column if not exists sale_price                 numeric(10, 2),
  add column if not exists sale_duration_type         text,
  add column if not exists sale_end_at                timestamptz,
  add column if not exists promotion_type             text,
  add column if not exists promotion_discount_percent numeric(5, 2),
  add column if not exists promotion_description      text,
  add column if not exists promotion_duration_type    text,
  add column if not exists promotion_end_at           timestamptz;

-- ---------------------------------------------------------
-- 2) Condición: valores nuevos + antiguos (compatibilidad histórica)
--    Solo se reemplaza la restricción; ninguna fila se modifica.
-- ---------------------------------------------------------
alter table public.products drop constraint if exists products_condition_check;
alter table public.products
  add constraint products_condition_check
  check (condition in ('Nuevo', 'Usado', 'En Oferta', 'En Promoción', 'Oferta Nuevo', 'Oferta Usado'));

-- ---------------------------------------------------------
-- 3) Validaciones de negocio
--    Cada rama nombra explícitamente "is not null": un CHECK que evalúa a NULL se acepta,
--    y aquí no debe pasar ningún dato incompleto.
-- ---------------------------------------------------------
alter table public.products drop constraint if exists products_sale_fields_check;
alter table public.products
  add constraint products_sale_fields_check
  check (
    (
      condition = 'En Oferta'
      and sale_type is not null and sale_type in ('only_price', 'strikethrough')
      and sale_price is not null and sale_price > 0 and sale_price < price
      and sale_duration_type is not null and sale_duration_type in ('limited', 'indefinite')
      and (
        (sale_duration_type = 'limited'    and sale_end_at is not null)
        or (sale_duration_type = 'indefinite' and sale_end_at is null)
      )
    )
    or (
      condition <> 'En Oferta'
      and sale_type is null and sale_price is null
      and sale_duration_type is null and sale_end_at is null
    )
  );

alter table public.products drop constraint if exists products_promotion_fields_check;
alter table public.products
  add constraint products_promotion_fields_check
  check (
    (
      condition = 'En Promoción'
      and promotion_type is not null and promotion_type in ('direct_discount', 'special')
      and (
        (promotion_type = 'direct_discount'
          and promotion_discount_percent is not null
          and promotion_discount_percent > 0 and promotion_discount_percent <= 100)
        or (promotion_type = 'special'
          and promotion_discount_percent is null
          and promotion_description is not null and btrim(promotion_description) <> '')
      )
      and promotion_duration_type is not null and promotion_duration_type in ('limited', 'indefinite')
      and (
        (promotion_duration_type = 'limited'    and promotion_end_at is not null)
        or (promotion_duration_type = 'indefinite' and promotion_end_at is null)
      )
    )
    or (
      condition <> 'En Promoción'
      and promotion_type is null and promotion_discount_percent is null
      and promotion_description is null
      and promotion_duration_type is null and promotion_end_at is null
    )
  );

-- ---------------------------------------------------------
-- 4) Precio vigente (fuente única de verdad)
--    - En Oferta vigente              -> sale_price
--    - En Promoción con descuento     -> price * (100 - %) / 100, redondeado al centavo
--    - Promoción especial / otros     -> price (no se inventa descuento)
--    - Oferta o promoción vencida     -> price
-- ---------------------------------------------------------
create or replace function public.v4_effective_price(p public.products, p_at timestamptz default now())
returns numeric
language sql
stable
as $$
  select case
    when p.condition = 'En Oferta'
         and (p.sale_duration_type = 'indefinite'
              or (p.sale_duration_type = 'limited' and p_at < p.sale_end_at))
      then p.sale_price
    when p.condition = 'En Promoción' and p.promotion_type = 'direct_discount'
         and (p.promotion_duration_type = 'indefinite'
              or (p.promotion_duration_type = 'limited' and p_at < p.promotion_end_at))
      then round(p.price * (100 - p.promotion_discount_percent) / 100, 2)
    else p.price
  end
$$;

-- ---------------------------------------------------------
-- 5) Trigger de pedidos (reemplaza v3_orders_before_insert de la 006).
--    Mantiene TODO lo anterior y añade, para cada producto del pedido:
--      - el producto debe existir y estar activo (la RLS ya oculta los inactivos al público),
--      - price debe coincidir con el precio vigente (tolerancia de medio centavo),
--      - total debe coincidir con la suma de precio x cantidad.
--    Si algo no coincide, el mensaje va en español y con hint 'cart_changed': el cliente
--    revalida su carrito y vuelve a pedir confirmación.
-- ---------------------------------------------------------
create or replace function public.v3_orders_before_insert()
returns trigger
language plpgsql
as $$
declare
  e        jsonb;
  v_p      public.products;
  v_price  numeric;
  v_eff    numeric;
  v_sum    numeric := 0;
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
    if coalesce(e->>'price', '') !~ '^[0-9]+(\.[0-9]+)?$' then
      raise exception 'Producto inválido en el pedido (precio)' using errcode = '23514';
    end if;

    -- V4: precio vigente en el servidor
    select * into v_p from public.products where id = (e->>'product_id')::uuid;
    if not found then
      raise exception 'Un producto de tu carrito ya no está disponible. Revisa tu carrito.'
        using errcode = '23514', hint = 'cart_changed';
    end if;
    v_price := (e->>'price')::numeric;
    v_eff   := public.v4_effective_price(v_p);
    if abs(v_price - v_eff) > 0.005 then
      raise exception 'El precio de "%" cambió (ahora Bs %). Revisa tu carrito y confirma nuevamente.',
        v_p.name, to_char(v_eff, 'FM999999990.00')
        using errcode = '23514', hint = 'cart_changed';
    end if;
    v_sum := v_sum + v_eff * (e->>'quantity')::numeric;
  end loop;

  if abs(coalesce(new.total, 0) - v_sum) > 0.01 then
    raise exception 'El total del pedido no coincide con los precios vigentes. Revisa tu carrito.'
      using errcode = '23514', hint = 'cart_changed';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_orders_before_insert on public.orders;
create trigger trg_orders_before_insert
  before insert on public.orders
  for each row execute function public.v3_orders_before_insert();

comment on column public.products.sale_type is 'En Oferta: only_price (solo precio de oferta) | strikethrough (precio anterior tachado + oferta).';
comment on column public.products.promotion_type is 'En Promoción: direct_discount (porcentaje) | special (dinámica con descripción, sin descuento monetario).';

commit;

-- =========================================================
-- VERIFICACIÓN (solo lectura, ejecutar aparte)
-- =========================================================
-- select condition, count(*) from public.products group by 1;      -- todos 'Nuevo' hoy
-- select name, condition from public.products
--  where condition in ('Oferta Nuevo','Oferta Usado');             -- registros antiguos a revisar (0 filas hoy)
-- select name, price, public.v4_effective_price(p) from public.products p limit 5;  -- = price
