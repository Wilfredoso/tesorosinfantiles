-- =========================================================
-- TESOROS INFANTILES — Grupo etario por producto
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query
-- =========================================================

alter table products
  add column if not exists age_groups text[] not null default '{}';

create index if not exists idx_products_age_groups on products using gin (age_groups);

comment on column products.age_groups is
  'Rangos de edad recomendados. Valores esperados: "0-12 meses", "1-2 años", "2-3 años", "3-4 años", "4-5 años", "5-6 años".';
