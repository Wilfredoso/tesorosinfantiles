-- =============================================================================
-- 020 — V7 · M1: conexión con Meta (Facebook) — idempotente y no destructiva
-- =============================================================================
-- Crea 3 tablas nuevas. No toca products, categories, orders ni store_settings.
--
--  meta_connections  Página conectada y su estado. SIN tokens. Los administradores autenticados
--                    pueden leerla; solo el servidor (service role) escribe.
--  meta_secrets      Tokens de Meta CIFRADOS (AES-256-GCM con META_TOKEN_KEY, que vive solo en
--                    Netlify). RLS activada y SIN políticas: anon y authenticated no pueden ni leer.
--  meta_oauth_states Hash SHA-256 del «state» de OAuth (un solo uso, caduca a los 10 min).
--                    RLS activada y SIN políticas: solo el servidor.
--
-- Se puede ejecutar varias veces: «if not exists», políticas recreadas y CHECK por nombre.
-- =============================================================================

create table if not exists public.meta_connections (
  id                    uuid primary key default gen_random_uuid(),
  page_id               text not null,
  page_name             text,
  status                text not null default 'connected',
  granted_scopes        text[] not null default '{}',
  missing_scopes        text[] not null default '{}',
  user_token_expires_at timestamptz,          -- token de usuario (catálogo); el de página no caduca
  connected_by          uuid,                 -- auth.users.id de quien conectó (sin FK: no bloquea borrar usuarios)
  connected_email       text,
  connected_at          timestamptz,
  disconnected_at       timestamptz,
  last_checked_at       timestamptz,
  last_error            text,                 -- mensaje ya saneado (nunca contiene tokens)
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create unique index if not exists meta_connections_page_id_key on public.meta_connections (page_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'meta_connections_status_check') then
    alter table public.meta_connections
      add constraint meta_connections_status_check check (status in ('connected', 'reconnect', 'disconnected'));
  end if;
end $$;

create table if not exists public.meta_secrets (
  connection_id  uuid primary key references public.meta_connections (id) on delete cascade,
  page_token     text not null,   -- «v1.iv.tag.cifrado» (base64url)
  user_token     text,            -- ídem; null si no se conserva
  updated_at     timestamptz not null default now()
);

create table if not exists public.meta_oauth_states (
  state_hash  text primary key,   -- SHA-256 hex del state; el state en claro nunca se guarda
  user_id     uuid not null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);

create index if not exists meta_oauth_states_expires_idx on public.meta_oauth_states (expires_at);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.meta_connections  enable row level security;
alter table public.meta_secrets      enable row level security;
alter table public.meta_oauth_states enable row level security;

-- meta_connections: solo lectura para administradores autenticados (no contiene secretos)
drop policy if exists "meta_connections_select_authenticated" on public.meta_connections;
create policy "meta_connections_select_authenticated"
  on public.meta_connections for select
  to authenticated
  using (true);

-- Defensa adicional: aunque alguien agregara una política por error, anon y authenticated
-- no tienen privilegios sobre las tablas de secretos y estados.
revoke all on public.meta_secrets      from anon, authenticated;
revoke all on public.meta_oauth_states from anon, authenticated;
revoke insert, update, delete, truncate on public.meta_connections from anon, authenticated;
revoke all on public.meta_connections from anon;
grant select on public.meta_connections to authenticated;
