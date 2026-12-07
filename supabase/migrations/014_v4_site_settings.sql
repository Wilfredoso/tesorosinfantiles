-- 014_v4_site_settings.sql
-- Fase 7 — Redes sociales, logo, favicon e imagen Open Graph.
-- Idempotente: se puede ejecutar varias veces sin errores ni pérdida de datos.
-- Todas las columnas nuevas arrancan como NULL (sin valor) hasta que el administrador
-- las configure por primera vez.

begin;

-- ============================================================
-- 1. Columnas nuevas en store_settings
-- ============================================================

alter table public.store_settings
  add column if not exists social_facebook_url  text,
  add column if not exists social_instagram_url text,
  add column if not exists social_tiktok_url    text,
  add column if not exists social_youtube_url   text,
  add column if not exists site_logo_url        text,
  add column if not exists site_favicon_url     text,
  add column if not exists site_og_image_url    text;

-- ============================================================
-- 2. Restricciones CHECK para redes sociales
--    Cada URL debe empezar por https:// con el dominio correcto,
--    tener algo después del dominio y no contener espacios.
--    NULL pasa (red no configurada).
-- ============================================================

-- Facebook
alter table public.store_settings
  drop constraint if exists store_settings_social_facebook_check;
alter table public.store_settings
  add constraint store_settings_social_facebook_check
  check (
    social_facebook_url is null
    or (
      char_length(social_facebook_url) <= 300
      and social_facebook_url ~*
        '^https://(www\.|m\.|web\.)?(facebook\.com|fb\.com|fb\.me|fb\.watch)/[^[:space:]]+$'
    )
  );

-- Instagram
alter table public.store_settings
  drop constraint if exists store_settings_social_instagram_check;
alter table public.store_settings
  add constraint store_settings_social_instagram_check
  check (
    social_instagram_url is null
    or (
      char_length(social_instagram_url) <= 300
      and social_instagram_url ~*
        '^https://(www\.)?(instagram\.com|instagr\.am)/[^[:space:]]+$'
    )
  );

-- TikTok
alter table public.store_settings
  drop constraint if exists store_settings_social_tiktok_check;
alter table public.store_settings
  add constraint store_settings_social_tiktok_check
  check (
    social_tiktok_url is null
    or (
      char_length(social_tiktok_url) <= 300
      and social_tiktok_url ~*
        '^https://(www\.|m\.|vm\.|vt\.)?tiktok\.com/[^[:space:]]+$'
    )
  );

-- YouTube
alter table public.store_settings
  drop constraint if exists store_settings_social_youtube_check;
alter table public.store_settings
  add constraint store_settings_social_youtube_check
  check (
    social_youtube_url is null
    or (
      char_length(social_youtube_url) <= 300
      and social_youtube_url ~*
        '^https://(www\.|m\.)?(youtube\.com|youtu\.be)/[^[:space:]]+$'
    )
  );

-- ============================================================
-- 3. Restricciones CHECK para logo, favicon y OG image
--    Solo URLs que apunten al Storage del propio proyecto
--    (bucket product-images, carpetas site/logo, site/favicon, site/og).
--    El dominio del Storage varía por proyecto, así que se valida
--    que empiece por https:// y contenga la ruta exacta del bucket.
-- ============================================================

-- Logo
alter table public.store_settings
  drop constraint if exists store_settings_site_logo_check;
alter table public.store_settings
  add constraint store_settings_site_logo_check
  check (
    site_logo_url is null
    or (
      char_length(site_logo_url) <= 500
      and site_logo_url ~ '^https://[^[:space:]/]+/storage/v1/object/public/product-images/site/logo/[^[:space:]/]+$'
    )
  );

-- Favicon
alter table public.store_settings
  drop constraint if exists store_settings_site_favicon_check;
alter table public.store_settings
  add constraint store_settings_site_favicon_check
  check (
    site_favicon_url is null
    or (
      char_length(site_favicon_url) <= 500
      and site_favicon_url ~ '^https://[^[:space:]/]+/storage/v1/object/public/product-images/site/favicon/[^[:space:]/]+$'
    )
  );

-- OG image
alter table public.store_settings
  drop constraint if exists store_settings_site_og_check;
alter table public.store_settings
  add constraint store_settings_site_og_check
  check (
    site_og_image_url is null
    or (
      char_length(site_og_image_url) <= 500
      and site_og_image_url ~ '^https://[^[:space:]/]+/storage/v1/object/public/product-images/site/og/[^[:space:]/]+$'
    )
  );

-- ============================================================
-- 4. Comentarios descriptivos
-- ============================================================

comment on column public.store_settings.social_facebook_url  is 'URL de la página de Facebook (https://facebook.com/…). Opcional.';
comment on column public.store_settings.social_instagram_url is 'URL del perfil de Instagram (https://instagram.com/…). Opcional.';
comment on column public.store_settings.social_tiktok_url    is 'URL del perfil de TikTok (https://tiktok.com/…). Opcional.';
comment on column public.store_settings.social_youtube_url   is 'URL del canal de YouTube (https://youtube.com/…). Opcional.';
comment on column public.store_settings.site_logo_url        is 'URL del logo del encabezado en Storage (site/logo/). Opcional: sin valor se usa el logo de texto.';
comment on column public.store_settings.site_favicon_url     is 'URL del favicon en Storage (site/favicon/). Opcional: sin valor se usa favicon.svg.';
comment on column public.store_settings.site_og_image_url    is 'URL de la imagen Open Graph en Storage (site/og/). Opcional: sin valor se usa og-default.png.';

-- ============================================================
-- 5. Notificar a PostgREST que recargue el esquema
-- ============================================================

notify pgrst, 'reload schema';

commit;

-- Verificación (solo lectura): las columnas nuevas son NULL hasta que se configuren.
-- select social_facebook_url, social_instagram_url, social_tiktok_url, social_youtube_url,
--        site_logo_url, site_favicon_url, site_og_image_url
-- from store_settings where id = 1;
