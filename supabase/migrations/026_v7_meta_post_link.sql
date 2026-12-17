-- =============================================================================
-- V7 · M5c — Enlace «Ver en Facebook» puesto a mano en un producto del catálogo
-- Idempotente y no destructiva: solo agrega una columna con su CHECK.
-- (El enlace automático, tomado de la publicación con el mismo producto, no necesita base de datos.)
-- =============================================================================
alter table public.meta_source_items
  add column if not exists post_url text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'meta_source_items_post_url_check') then
    alter table public.meta_source_items add constraint meta_source_items_post_url_check
      check (post_url is null or (char_length(post_url) <= 500
             and post_url ~ '^https://www\.facebook\.com/[^[:space:]]+$'
             and post_url !~ '^https://www\.facebook\.com/marketplace/'));
  end if;
end $$;
