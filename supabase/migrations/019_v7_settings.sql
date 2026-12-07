-- =========================================================
-- TESOROS INFANTILES ABBY — V7 / 019: Stock bajo configurable y textos del Catálogo PDF
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query  (después de 018)
--
-- IDEMPOTENTE y NO DESTRUCTIVA: se puede ejecutar varias veces. No borra tablas, columnas, filas ni
-- políticas. Solo agrega 6 columnas a la fila única de store_settings (id = 1), con valores por defecto.
--
--   low_stock_max          Rango de «Stock bajo» = 1 a N (N entre 1 y 99; por defecto 2).
--                          Lo usan el Dashboard (lista, conteo, etiqueta, disponibilidad) y el aviso
--                          «¡Últimas N!» de la tienda (StockBadge). Se edita en Administración →
--                          Productos → «Configurar vista» (entrega V7-1).
--   catalog_pdf_name       «Nombre del PDF»            (máx. 40; vacío = el PDF no dibuja el título)
--   catalog_pdf_slogan     «Lema del PDF»              (máx. 50; vacío = sin cinta)
--   catalog_pdf_footer_1   «Compras y promociones»     (máx. 60; vacío = se omite ese bloque)
--   catalog_pdf_footer_2   «Envíos a toda Bolivia»     (máx. 60)
--   catalog_pdf_footer_3   «Atención y entregas»       (máx. 60)
--   Las columnas catalog_pdf_* se usan en la entrega V7-4 (Configuración → «Catálogo PDF»). Se crean
--   aquí para ejecutar una sola migración.
--
-- RLS: sin cambios. store_settings ya es de lectura pública (datos de presentación) y solo los usuarios
-- autenticados (administradores) pueden actualizarla (políticas de la migración 005).
-- =========================================================

begin;

alter table public.store_settings
  add column if not exists low_stock_max        smallint not null default 2,
  add column if not exists catalog_pdf_name     text     not null default 'TESOROS INFANTILES ABBY',
  add column if not exists catalog_pdf_slogan   text     not null default '',
  add column if not exists catalog_pdf_footer_1 text     not null default 'Compra segura',
  add column if not exists catalog_pdf_footer_2 text     not null default 'Envíos a toda Bolivia',
  add column if not exists catalog_pdf_footer_3 text     not null default 'Atención personalizada';

alter table public.store_settings drop constraint if exists store_settings_low_stock_max_check;
alter table public.store_settings
  add constraint store_settings_low_stock_max_check check (low_stock_max between 1 and 99);

alter table public.store_settings drop constraint if exists store_settings_catalog_pdf_name_check;
alter table public.store_settings
  add constraint store_settings_catalog_pdf_name_check check (char_length(catalog_pdf_name) <= 40);

alter table public.store_settings drop constraint if exists store_settings_catalog_pdf_slogan_check;
alter table public.store_settings
  add constraint store_settings_catalog_pdf_slogan_check check (char_length(catalog_pdf_slogan) <= 50);

alter table public.store_settings drop constraint if exists store_settings_catalog_pdf_footer_check;
alter table public.store_settings
  add constraint store_settings_catalog_pdf_footer_check check (
    char_length(catalog_pdf_footer_1) <= 60
    and char_length(catalog_pdf_footer_2) <= 60
    and char_length(catalog_pdf_footer_3) <= 60
  );

comment on column public.store_settings.low_stock_max is
  'V7: «Stock bajo» = productos activos con stock de 1 a low_stock_max (1–99). Dashboard y aviso «¡Últimas N!».';
comment on column public.store_settings.catalog_pdf_name is 'V7: «Nombre del PDF» (cabecera del catálogo). Vacío = sin título.';
comment on column public.store_settings.catalog_pdf_slogan is 'V7: «Lema del PDF» (cinta de la cabecera). Vacío = sin cinta.';
comment on column public.store_settings.catalog_pdf_footer_1 is 'V7: pie del PDF, bloque «Compras y promociones». Vacío = se omite.';
comment on column public.store_settings.catalog_pdf_footer_2 is 'V7: pie del PDF, bloque «Envíos a toda Bolivia». Vacío = se omite.';
comment on column public.store_settings.catalog_pdf_footer_3 is 'V7: pie del PDF, bloque «Atención y entregas». Vacío = se omite.';

notify pgrst, 'reload schema';

commit;

-- =========================================================
-- VERIFICACIÓN (solo lectura, ejecutar aparte)
-- =========================================================
-- select low_stock_max, catalog_pdf_name, catalog_pdf_slogan,
--        catalog_pdf_footer_1, catalog_pdf_footer_2, catalog_pdf_footer_3
--   from public.store_settings where id = 1;   -- 2 | TESOROS INFANTILES ABBY | '' | Compra segura | …
