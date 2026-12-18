-- =============================================================================
-- V7 · M5e — Volver a importar una ficha cuyo producto se eliminó en Productos
-- Idempotente y no destructiva: una función de trigger, su trigger y una corrección única de los casos existentes.
--
-- Al eliminar un producto en Productos, la 024 pone en NULL el product_id de su ficha (on delete set null), pero la
-- ficha seguía como «Importada», sin aparecer en «Listos para importar» ni permitir «Revisar». Ahora vuelve sola a
-- «Listos para importar» (o «Por completar» si le falta algún dato). Se conserva imported_at como historial.
-- =============================================================================
create or replace function public.meta_candidates_product_gone_trg()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.product_id is not null and new.product_id is null and new.status = 'imported' then
    new.status := case
      when nullif(btrim(coalesce(new.name, '')), '') is not null and new.price is not null and new.category_id is not null and new.condition is not null
        then 'ready' else 'incomplete' end;
    new.selected := false;
  end if;
  return new;
end $$;

revoke all on function public.meta_candidates_product_gone_trg() from public, anon, authenticated;

drop trigger if exists meta_candidates_product_gone on public.meta_candidates;
create trigger meta_candidates_product_gone
  before update of product_id on public.meta_candidates
  for each row execute function public.meta_candidates_product_gone_trg();

-- Fichas que ya quedaron así (por ejemplo, «Cami el Camaleón Colorido - libro troquelado»)
update public.meta_candidates
   set status = case
         when nullif(btrim(coalesce(name, '')), '') is not null and price is not null and category_id is not null and condition is not null
           then 'ready' else 'incomplete' end,
       selected = false
 where status = 'imported' and product_id is null;
