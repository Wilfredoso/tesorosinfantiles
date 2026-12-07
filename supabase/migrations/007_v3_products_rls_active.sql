-- =========================================================
-- TESOROS INFANTILES — V3 / 007 (RECOMENDADA, independiente)
-- Productos inactivos dejan de ser visibles para el público.
--
-- Hoy products_select_public usa using (true): cualquiera con la URL de un
-- producto inactivo (o la preview Open Graph) lo vería. Tras este cambio:
--   - anónimos: solo productos con is_active = true
--   - autenticados (admin): ven todos
-- Si NO la ejecutas, V3 funciona igual; solo se mantiene esa exposición.
-- Idempotente; no modifica datos.
-- =========================================================

begin;

drop policy if exists products_select_public on public.products;
create policy products_select_public
  on public.products for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists products_select_admin on public.products;
create policy products_select_admin
  on public.products for select
  to authenticated
  using (true);

commit;
