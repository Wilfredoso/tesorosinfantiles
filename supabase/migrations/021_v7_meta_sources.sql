-- =============================================================================
-- 021 — V7 · M2: lectura de publicaciones y catálogo de Meta — idempotente y no destructiva
-- =============================================================================
-- Requiere la 020. Crea 2 tablas nuevas; no toca products, categories, orders ni store_settings.
--
--  meta_runs          Cada lectura («Buscar publicaciones» / «Leer catálogo»): estado, conteos,
--                     cursor para continuar y error saneado. Sin tokens.
--  meta_source_items  Cada publicación o producto de catálogo TAL COMO VINO de Meta (texto, fotos,
--                     fecha, enlace). Es la materia prima de la detección (M3); aquí no se crea
--                     ningún producto de la tienda.
--
-- Lectura para administradores autenticados; escritura solo del servidor (service role).
-- =============================================================================

create table if not exists public.meta_runs (
  id             uuid primary key default gen_random_uuid(),
  connection_id  uuid not null references public.meta_connections (id) on delete cascade,
  source         text not null,                      -- 'post' | 'catalog'
  status         text not null default 'running',    -- running | done | partial | error
  started_by     text,                               -- correo del administrador
  started_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  finished_at    timestamptz,
  pages_read     integer not null default 0,
  fetched        integer not null default 0,         -- elementos recibidos de Meta
  created_count  integer not null default 0,         -- nuevos en la tienda
  updated_count  integer not null default 0,         -- cambiaron desde la lectura anterior
  unchanged_count integer not null default 0,
  missing_count  integer not null default 0,         -- ya no están en Meta (solo al terminar completa)
  cursor         text,                               -- cursor «after» de Meta para continuar
  catalog_id     text,
  error          text                                -- mensaje saneado (sin tokens)
);

create index if not exists meta_runs_started_idx on public.meta_runs (connection_id, source, started_at desc);

create table if not exists public.meta_source_items (
  id             uuid primary key default gen_random_uuid(),
  connection_id  uuid not null references public.meta_connections (id) on delete cascade,
  source         text not null,                      -- 'post' | 'catalog'
  external_id    text not null,                      -- id del post o del producto en Meta
  permalink      text,
  message        text,                               -- texto completo de la publicación / nombre del producto
  created_time   timestamptz,
  updated_time   timestamptz,
  media          jsonb not null default '[]'::jsonb, -- [{ id, type, src, width, height }] (URLs temporales de Meta)
  extra          jsonb not null default '{}'::jsonb, -- datos propios de la fuente (catálogo: precio, retailer_id…)
  content_hash   text not null,                      -- SHA-256 del texto + fotos: detecta cambios
  status         text not null default 'active',     -- active | missing
  first_seen     timestamptz not null default now(),
  last_seen      timestamptz not null default now(),
  last_changed   timestamptz not null default now(),
  last_run_id    uuid references public.meta_runs (id) on delete set null
);

create unique index if not exists meta_source_items_key on public.meta_source_items (connection_id, source, external_id);
create index if not exists meta_source_items_list_idx on public.meta_source_items (connection_id, source, created_time desc);
create index if not exists meta_source_items_status_idx on public.meta_source_items (status);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'meta_runs_source_check') then
    alter table public.meta_runs add constraint meta_runs_source_check check (source in ('post', 'catalog'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meta_runs_status_check') then
    alter table public.meta_runs add constraint meta_runs_status_check check (status in ('running', 'done', 'partial', 'error'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meta_source_items_source_check') then
    alter table public.meta_source_items add constraint meta_source_items_source_check check (source in ('post', 'catalog'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meta_source_items_status_check') then
    alter table public.meta_source_items add constraint meta_source_items_status_check check (status in ('active', 'missing'));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- RLS: solo lectura para administradores autenticados; escritura solo del servidor
-- ---------------------------------------------------------------------------
alter table public.meta_runs         enable row level security;
alter table public.meta_source_items enable row level security;

drop policy if exists "meta_runs_select_authenticated" on public.meta_runs;
create policy "meta_runs_select_authenticated" on public.meta_runs for select to authenticated using (true);

drop policy if exists "meta_source_items_select_authenticated" on public.meta_source_items;
create policy "meta_source_items_select_authenticated" on public.meta_source_items for select to authenticated using (true);

revoke all on public.meta_runs, public.meta_source_items from anon;
revoke insert, update, delete, truncate on public.meta_runs, public.meta_source_items from authenticated;
grant select on public.meta_runs, public.meta_source_items to authenticated;
