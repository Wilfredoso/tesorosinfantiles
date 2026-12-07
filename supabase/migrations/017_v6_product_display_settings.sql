-- =========================================================
-- TESOROS INFANTILES — V6 / 017: Controles de visualización de productos (Entrega V6-3)
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query  (después de 016)
--
-- IDEMPOTENTE y NO DESTRUCTIVA: se puede ejecutar varias veces. No borra tablas, columnas, filas ni
-- políticas. Solo agrega 3 columnas a la fila única de store_settings (id = 1).
--
-- Los valores por defecto reproducen EXACTAMENTE lo que hacía V5 (todo visible):
--   product_stock_display       'always'    | 'zero_only' | 'hidden'   (V5: siempre el stock y su valor)
--   product_dimensions_display  'show'      | 'hidden'                 (V5: dimensiones cuando existen)
--   product_category_display    'show'      | 'hidden'                 (V5: categoría real del producto)
--
-- Solo controlan la VISUALIZACIÓN en las tarjetas de la Tienda y de «Productos destacados» de Inicio.
-- Nunca modifican los datos del producto.
--
-- RLS: sin cambios. store_settings ya es de lectura pública (son datos públicos de presentación) y solo
-- los usuarios autenticados (administradores) pueden actualizarla (políticas de la migración 005).
-- =========================================================

begin;

alter table public.store_settings
  add column if not exists product_stock_display      text not null default 'always',
  add column if not exists product_dimensions_display text not null default 'show',
  add column if not exists product_category_display   text not null default 'show';

alter table public.store_settings
  drop constraint if exists store_settings_product_stock_display_check;
alter table public.store_settings
  add constraint store_settings_product_stock_display_check
  check (product_stock_display in ('always', 'zero_only', 'hidden'));

alter table public.store_settings
  drop constraint if exists store_settings_product_dimensions_display_check;
alter table public.store_settings
  add constraint store_settings_product_dimensions_display_check
  check (product_dimensions_display in ('show', 'hidden'));

alter table public.store_settings
  drop constraint if exists store_settings_product_category_display_check;
alter table public.store_settings
  add constraint store_settings_product_category_display_check
  check (product_category_display in ('show', 'hidden'));

comment on column public.store_settings.product_stock_display is
  'V6: stock en tarjetas públicas: always (siempre, V5) | zero_only (solo cuando stock = 0) | hidden (no mostrar).';
comment on column public.store_settings.product_dimensions_display is
  'V6: dimensiones en tarjetas públicas: show (cuando existan, V5) | hidden.';
comment on column public.store_settings.product_category_display is
  'V6: categoría en tarjetas públicas: show (categoría real, V5) | hidden.';

notify pgrst, 'reload schema';

commit;

-- =========================================================
-- VERIFICACIÓN (solo lectura, ejecutar aparte)
-- =========================================================
-- select product_stock_display, product_dimensions_display, product_category_display
--   from public.store_settings where id = 1;            -- always | show | show (si nunca se cambió)
