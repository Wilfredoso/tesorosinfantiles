-- =========================================================
-- TESOROS INFANTILES — Parche Versión 2
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query
--
-- Este script es IDEMPOTENTE: se puede ejecutar más de una vez sin
-- duplicar datos ni fallar. NO borra ni trunca ninguna tabla ni dato
-- existente. Solo agrega columnas nuevas (con valores por defecto
-- seguros) y sus restricciones, usando IF NOT EXISTS / DO $$ ... $$
-- para que sea seguro re-ejecutarlo.
-- =========================================================

-- ---------------------------------------------------------
-- 1) products.condition — nuevo atributo "Condición"
-- ---------------------------------------------------------
alter table products
  add column if not exists condition text not null default 'Nuevo';

-- Restricción de valores permitidos (solo se crea si no existe todavía,
-- para que el script se pueda correr varias veces sin error).
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'products_condition_check'
  ) then
    alter table products
      add constraint products_condition_check
      check (condition in ('Nuevo', 'Usado', 'Oferta Nuevo', 'Oferta Usado'));
  end if;
end $$;

create index if not exists idx_products_condition on products(condition);

-- ---------------------------------------------------------
-- 2) orders — nuevas columnas del formulario "Finalizar Pedido" v2
-- ---------------------------------------------------------
alter table orders
  add column if not exists address_type text,               -- 'cercado' | 'provincia' | null (si es retiro)
  add column if not exists delivery_medium text,             -- 'delivery' | 'guarda-equipaje' | null
  add column if not exists carrier_company text,             -- empresa/línea de transporte (provincia)
  add column if not exists pickup_location text,             -- lugar de retiro elegido
  add column if not exists pickup_address_to_confirm text;   -- solo si pickup_location = 'otro'

-- Restricciones de valores permitidos para las columnas nuevas de orders
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'orders_address_type_check'
  ) then
    alter table orders
      add constraint orders_address_type_check
      check (address_type is null or address_type in ('cercado', 'provincia'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'orders_delivery_medium_check'
  ) then
    alter table orders
      add constraint orders_delivery_medium_check
      check (delivery_medium is null or delivery_medium in ('delivery', 'guarda-equipaje'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'orders_pickup_location_check'
  ) then
    alter table orders
      add constraint orders_pickup_location_check
      check (
        pickup_location is null or pickup_location in (
          'correo-ayacucho-heroinas', 'plaza-colon', 'plaza-constitucion', 'en-tienda', 'otro'
        )
      );
  end if;
end $$;

-- ---------------------------------------------------------
-- Notas:
--  - No se modifica ni elimina ninguna columna existente (address, city,
--    delivery_method, notes, items, total, customer_name, phone se
--    mantienen tal cual para no romper pedidos ya guardados).
--  - `items` sigue siendo jsonb: los nuevos pedidos incluirán un campo
--    "condition" por producto dentro de cada elemento del array, sin
--    necesidad de cambios de esquema (jsonb es flexible).
--  - Si vuelves a ejecutar este script, `ADD COLUMN IF NOT EXISTS` y los
--    bloques `DO $$ ... $$` con verificación de `pg_constraint` evitan
--    errores por duplicados.
-- =========================================================
