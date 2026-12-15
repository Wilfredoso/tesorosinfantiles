-- =============================================================================
-- V7 · M5b — Posibles duplicados, conteo real de productos por publicación
-- Idempotente y no destructiva: solo agrega columnas, índices, una función de conteo y su trigger,
-- y redefine meta_set_item_detection con la misma firma. No borra ni cambia datos de productos.
-- =============================================================================

-- 1) Fichas: descarte por duplicado y «Confirmar para importar» -------------------------------
alter table public.meta_candidates
  add column if not exists discard_reason        text,
  add column if not exists duplicate_of          uuid,
  add column if not exists duplicate_resolved_at timestamptz,
  add column if not exists duplicate_resolved_by text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'meta_candidates_discard_reason_check') then
    alter table public.meta_candidates add constraint meta_candidates_discard_reason_check
      check (discard_reason is null or discard_reason in ('duplicate'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meta_candidates_duplicate_of_fkey') then
    alter table public.meta_candidates add constraint meta_candidates_duplicate_of_fkey
      foreign key (duplicate_of) references public.meta_candidates (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meta_candidates_duplicate_self_check') then
    alter table public.meta_candidates add constraint meta_candidates_duplicate_self_check
      check (duplicate_of is null or duplicate_of <> id);
  end if;
end $$;

create index if not exists meta_candidates_duplicate_of_idx on public.meta_candidates (duplicate_of) where duplicate_of is not null;

-- 2) Publicaciones / productos del catálogo: conteos que sigue la base de datos ---------------
--    candidate_count     = productos de la publicación: fichas no descartadas (automáticas, a mano, importadas)
--                          + las descartadas POR DUPLICADO (siguen siendo productos de esa publicación)
--    dup_discarded_count = fichas descartadas por duplicado (filtro «Descartados por duplicado»)
alter table public.meta_source_items
  add column if not exists dup_discarded_count integer not null default 0;

create or replace function public.meta_refresh_item_counts(p_item uuid)
returns void
language sql
set search_path = public
as $$
  update public.meta_source_items i
     set candidate_count = case when i.detected_at is null and i.candidate_count is null then null
                                else (select count(*) from public.meta_candidates c where c.source_item_id = p_item and (c.status <> 'discarded' or c.discard_reason = 'duplicate')) end,
         dup_discarded_count = (select count(*) from public.meta_candidates c where c.source_item_id = p_item and c.status = 'discarded' and c.discard_reason = 'duplicate')
   where i.id = p_item;
$$;

create or replace function public.meta_candidates_counts_trg()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.meta_refresh_item_counts(new.source_item_id);
  end if;
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and old.source_item_id is distinct from new.source_item_id) then
    perform public.meta_refresh_item_counts(old.source_item_id);
  end if;
  return null;
end $$;

drop trigger if exists meta_candidates_counts on public.meta_candidates;
create trigger meta_candidates_counts
  after insert or delete or update of status, discard_reason, source_item_id on public.meta_candidates
  for each row execute function public.meta_candidates_counts_trg();

-- La detección ya no escribe un conteo propio (antes contaba solo las automáticas: punto 4)
create or replace function public.meta_set_item_detection(p_rows jsonb)
returns integer
language sql
set search_path = public
as $$
  with upd as (
    update public.meta_source_items i
       set detected_hash    = x.detected_hash,
           detected_version = x.detected_version,
           detected_at      = x.detected_at,
           candidate_count  = (select count(*) from public.meta_candidates c where c.source_item_id = i.id and (c.status <> 'discarded' or c.discard_reason = 'duplicate')),
           relevance        = coalesce(x.relevance, i.relevance),
           relevance_reason = coalesce(x.relevance_reason, i.relevance_reason)
      from jsonb_to_recordset(p_rows) as x(id uuid, detected_hash text, detected_version integer, detected_at timestamptz,
                                           candidate_count integer, relevance text, relevance_reason text)
     where i.id = x.id
    returning 1
  )
  select count(*)::integer from upd;
$$;

revoke all on function public.meta_set_item_detection(jsonb) from public, anon, authenticated;
grant execute on function public.meta_set_item_detection(jsonb) to service_role;
revoke all on function public.meta_refresh_item_counts(uuid) from public, anon, authenticated;
grant execute on function public.meta_refresh_item_counts(uuid) to service_role;
revoke all on function public.meta_candidates_counts_trg() from public, anon, authenticated;

-- Recalcula una vez lo que ya estaba detectado (corrige publicaciones como «Fábulas de Animales…»)
update public.meta_source_items i
   set candidate_count = (select count(*) from public.meta_candidates c where c.source_item_id = i.id and (c.status <> 'discarded' or c.discard_reason = 'duplicate')),
       dup_discarded_count = (select count(*) from public.meta_candidates c where c.source_item_id = i.id and c.status = 'discarded' and c.discard_reason = 'duplicate')
 where i.candidate_count is not null or i.detected_at is not null;

create index if not exists meta_source_items_dup_discarded_idx on public.meta_source_items (source) where dup_discarded_count > 0;
