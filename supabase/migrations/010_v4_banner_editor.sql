-- =========================================================
-- TESOROS INFANTILES — V4 / 010: Banner V3 -> Editor Hero (Fase 3)
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query
-- (ejecutar DESPUÉS de 009 y ANTES de publicar el código V4 Fase 3)
--
-- IDEMPOTENTE y NO DESTRUCTIVO: extiende banner_slides, no crea un segundo sistema de
-- banner, no borra tablas/columnas/filas y no duplica slides. Los slides existentes se
-- ven igual: posición por defecto = abajo a la izquierda (el diseño de V3).
-- Único cambio visible: los slides SIN imagen reciben background_color = #61BBDB
-- (punto medio del degradado celeste de V3: #3FA6CC → #83D0EA; editable).
--
-- Qué hace:
--   1) Columnas: video_url, background_color, modo y posiciones de textos, buttons (jsonb).
--   2) Función v4_valid_hero_buttons(): valida los botones (reutilizable por el Hero V4).
--   3) Restricciones: colores, posiciones, límites de texto (<=3 líneas), URL de vídeo.
--   4) Reemplaza banner_slides_active_has_content (imagen o texto) por
--      banner_slides_active_has_visual (imagen, GIF, vídeo o color de fondo).
--
-- Storage: se reutiliza el bucket product-images (carpeta banners/); no hay cambios.
-- RLS: sin cambios (el público sigue viendo solo is_active = true; el estado
-- borrador/preparado/publicado llega en la Fase 4).
-- =========================================================

begin;

-- ---------------------------------------------------------
-- 1) Columnas nuevas
-- ---------------------------------------------------------
alter table public.banner_slides
  add column if not exists video_url          text,
  add column if not exists background_color   text,
  add column if not exists text_position_mode text  not null default 'group',
  add column if not exists text_position      text  not null default 'bottom-left',
  add column if not exists title_position     text  not null default 'bottom-left',
  add column if not exists subtitle_position  text  not null default 'bottom-left',
  add column if not exists buttons_position   text  not null default 'bottom-left',
  add column if not exists buttons            jsonb not null default '[]'::jsonb;

-- Slides existentes sin medio: conservar un fondo celeste (antes era un degradado fijo)
update public.banner_slides
   set background_color = '#61BBDB'
 where background_color is null
   and coalesce(btrim(image_url), '') = ''
   and coalesce(btrim(video_url), '') = '';

-- ---------------------------------------------------------
-- 2) Validación de botones (jsonb). Cada botón:
--    id, label (1-60 car., <=2 líneas), url (/ruta interna o https://), bg_color, text_color,
--    style, size, weight, font, visible. El orden es el del arreglo. Máximo 4 botones.
--    Se rechaza cualquier otro esquema de URL (javascript:, data:, http:, //host...).
-- ---------------------------------------------------------
create or replace function public.v4_valid_hero_buttons(p jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  b     jsonb;
  label text;
  url   text;
begin
  if p is null or jsonb_typeof(p) <> 'array' then return false; end if;
  if jsonb_array_length(p) > 4 then return false; end if;

  for b in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(b) <> 'object' then return false; end if;

    if coalesce(jsonb_typeof(b->'id'), '') <> 'string'
       or char_length(b->>'id') not between 1 and 64 then return false; end if;

    if coalesce(jsonb_typeof(b->'label'), '') <> 'string' then return false; end if;
    label := b->>'label';
    if char_length(btrim(label)) not between 1 and 60 then return false; end if;
    if char_length(label) - char_length(replace(label, E'\n', '')) > 1 then return false; end if;

    if coalesce(jsonb_typeof(b->'url'), '') <> 'string' then return false; end if;
    url := b->>'url';
    if char_length(url) > 500 then return false; end if;
    if not (url = '/' or url ~ '^/[^/\s][^\s]*$' or url ~* '^https://[^\s/][^\s]*$') then return false; end if;

    if coalesce(b->>'bg_color', '')   !~ '^#[0-9A-Fa-f]{6}$' then return false; end if;
    if coalesce(b->>'text_color', '') !~ '^#[0-9A-Fa-f]{6}$' then return false; end if;

    if coalesce(b->>'style', '') not in
       ('square', 'square-rounded', 'rectangle', 'rectangle-rounded', 'circle', 'oval', 'link') then return false; end if;
    if coalesce(b->>'size', '')   not in ('sm', 'md', 'lg') then return false; end if;
    if coalesce(b->>'weight', '') not in ('normal', 'semibold', 'bold') then return false; end if;
    if coalesce(b->>'font', '')   not in ('display', 'body') then return false; end if;
    if coalesce(jsonb_typeof(b->'visible'), '') <> 'boolean' then return false; end if;
  end loop;

  return true;
end;
$$;

-- ---------------------------------------------------------
-- 3) Restricciones (se recrean si ya existían: re-ejecutar es seguro)
-- ---------------------------------------------------------
alter table public.banner_slides drop constraint if exists banner_slides_bg_color_check;
alter table public.banner_slides
  add constraint banner_slides_bg_color_check
  check (background_color is null or background_color ~ '^#[0-9A-Fa-f]{6}$');

alter table public.banner_slides drop constraint if exists banner_slides_text_position_mode_check;
alter table public.banner_slides
  add constraint banner_slides_text_position_mode_check
  check (text_position_mode in ('group', 'independent'));

alter table public.banner_slides drop constraint if exists banner_slides_positions_check;
alter table public.banner_slides
  add constraint banner_slides_positions_check
  check (
    text_position     in ('top-left','top-center','top-right','middle-left','middle-center','middle-right','bottom-left','bottom-center','bottom-right')
    and title_position    in ('top-left','top-center','top-right','middle-left','middle-center','middle-right','bottom-left','bottom-center','bottom-right')
    and subtitle_position in ('top-left','top-center','top-right','middle-left','middle-center','middle-right','bottom-left','bottom-center','bottom-right')
    and buttons_position  in ('top-left','top-center','top-right','middle-left','middle-center','middle-right','bottom-left','bottom-center','bottom-right')
  );

-- Textos: hasta 3 líneas (2 saltos) y largo acotado. Los slides de V3 (80/160 car.) ya cumplen.
alter table public.banner_slides drop constraint if exists banner_slides_text_limits_check;
alter table public.banner_slides
  add constraint banner_slides_text_limits_check
  check (
    (title is null
      or (char_length(title) <= 120
          and char_length(title) - char_length(replace(title, E'\n', '')) <= 2))
    and
    (subtitle is null
      or (char_length(subtitle) <= 240
          and char_length(subtitle) - char_length(replace(subtitle, E'\n', '')) <= 2))
  );

alter table public.banner_slides drop constraint if exists banner_slides_video_url_check;
alter table public.banner_slides
  add constraint banner_slides_video_url_check
  check (video_url is null or video_url ~ '^https://[^\s]+$');

alter table public.banner_slides drop constraint if exists banner_slides_buttons_check;
alter table public.banner_slides
  add constraint banner_slides_buttons_check
  check (public.v4_valid_hero_buttons(buttons));

-- Regla de V3 (activo => imagen o texto) sustituida: ahora un slide activo necesita un
-- medio visual (imagen, GIF o vídeo) o un color de fondo. Los textos son opcionales.
alter table public.banner_slides drop constraint if exists banner_slides_active_has_content;
alter table public.banner_slides drop constraint if exists banner_slides_active_has_visual;
alter table public.banner_slides
  add constraint banner_slides_active_has_visual
  check (
    not is_active
    or coalesce(btrim(image_url), '')        <> ''
    or coalesce(btrim(video_url), '')        <> ''
    or coalesce(btrim(background_color), '') <> ''
  );

comment on column public.banner_slides.image_url        is 'Imagen o GIF del slide. Si hay video_url, sirve de portada y de respaldo.';
comment on column public.banner_slides.video_url        is 'Vídeo (MP4 o MOV compatible) en product-images/banners/. Se reproduce sin sonido y en bucle.';
comment on column public.banner_slides.background_color is 'Color de fondo #RRGGBB. Obligatorio (para activar) si no hay imagen/GIF/vídeo; respaldo durante la carga si los hay.';
comment on column public.banner_slides.text_position_mode is 'group: título y subtítulo comparten text_position. independent: cada uno usa su posición.';
comment on column public.banner_slides.buttons          is 'Botones del slide (máx. 4). Esquema validado por v4_valid_hero_buttons(); mismo sistema que usará el Hero V4.';

commit;

-- =========================================================
-- VERIFICACIÓN (solo lectura, ejecutar aparte)
-- =========================================================
-- select id, title, is_active, background_color, text_position_mode, text_position, buttons
--   from public.banner_slides order by sort_order;
--   -> mismos slides de antes; los que no tenían imagen ahora traen #61BBDB; posición bottom-left; buttons = [].
-- select count(*) from public.banner_slides;   -- igual que antes de la migración
