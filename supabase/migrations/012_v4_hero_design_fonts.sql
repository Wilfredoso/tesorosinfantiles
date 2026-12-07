-- =========================================================
-- TESOROS INFANTILES — V4 / 012: Editor visual del Hero + tipos de letra de Google Fonts (Fase 5)
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query
-- (ejecutar DESPUÉS de 011 y ANTES de publicar el código V4 Fase 5)
--
-- IDEMPOTENTE y NO DESTRUCTIVO. Una columna nueva con valor por defecto '{}' (= se ve
-- EXACTAMENTE igual que antes) y una tabla nueva de tipos de letra.
--
-- Qué hace:
--   1) banner_slides.design (jsonb): posiciones propias, tipografía (tamaño numérico en rem/em),
--      overlay, punto de enfoque, imagen del título, partes de texto coloreadas y tamaño del Hero.
--      Validado por v4_valid_hero_design(): rechaza claves desconocidas, rangos y colores inválidos.
--   2) site_fonts: tipos de letra de Google Fonts añadidos desde el editor (máx. 12).
--      El público puede leer las ACTIVAS (el navegador necesita cargarlas); solo admin escribe.
--   3) v4_valid_hero_buttons(): los botones también pueden usar esos tipos de letra (font = 'f:slug').
--
-- El tamaño propio del Hero (design.size) solo se permite en kind='hero': el banner conserva su
-- proporción 8:3.
-- =========================================================

begin;

-- ---------------------------------------------------------
-- 1) Ayudantes de validación (jsonb)
-- ---------------------------------------------------------
create or replace function public.v4_jsonb_keys_within(obj jsonb, allowed text[])
returns boolean
language sql
immutable
as $$
  select case
    when jsonb_typeof(obj) = 'object'
      then not exists (select 1 from jsonb_object_keys(obj) k where k <> all (allowed))
    else false
  end
$$;

-- número entre lo y hi con a lo sumo `dec` decimales
create or replace function public.v4_num_between(v jsonb, lo numeric, hi numeric, decimals integer default 2)
returns boolean
language sql
immutable
as $$
  select case
    when jsonb_typeof(v) = 'number'
      then (v #>> '{}')::numeric between lo and hi
           and round((v #>> '{}')::numeric, decimals) = (v #>> '{}')::numeric
    else false
  end
$$;

-- entero entre lo y hi
create or replace function public.v4_int_between(v jsonb, lo integer, hi integer)
returns boolean
language sql
immutable
as $$
  select public.v4_num_between(v, lo, hi, 0)
$$;

create or replace function public.v4_is_hex(v jsonb)
returns boolean
language sql
immutable
as $$
  select case when jsonb_typeof(v) = 'string' then (v #>> '{}') ~ '^#[0-9A-Fa-f]{6}$' else false end
$$;

create or replace function public.v4_is_position(v jsonb)
returns boolean
language sql
immutable
as $$
  select case when jsonb_typeof(v) = 'string'
    then (v #>> '{}') in ('top-left','top-center','top-right','middle-left','middle-center','middle-right','bottom-left','bottom-center','bottom-right')
    else false end
$$;

-- ---------------------------------------------------------
-- 2) Validación completa de design
-- ---------------------------------------------------------
create or replace function public.v4_valid_hero_design(
  d jsonb, p_kind text, p_title text, p_subtitle text, p_description text
)
returns boolean
language plpgsql
immutable
as $$
declare
  k       text;
  e       text;
  v       jsonb;
  el      jsonb;
  sub     jsonb;
  sp      jsonb;
  txt     text;
  n       integer;
  prev    integer;
  has_s   integer;
  has_e   integer;
begin
  if d is null or jsonb_typeof(d) <> 'object' then return false; end if;
  if not public.v4_jsonb_keys_within(d, array['positions','typography','overlay','focal','title_image','spans','size']) then
    return false;
  end if;

  -- positions: solo etiqueta y descripción (título, subtítulo y botones usan sus columnas)
  if d ? 'positions' then
    v := d -> 'positions';
    if not public.v4_jsonb_keys_within(v, array['label','description']) then return false; end if;
    for k in select jsonb_object_keys(v) loop
      if not public.v4_is_position(v -> k) then return false; end if;
    end loop;
  end if;

  -- typography
  if d ? 'typography' then
    v := d -> 'typography';
    if not public.v4_jsonb_keys_within(v, array['label','title','subtitle','description']) then return false; end if;
    for e in select jsonb_object_keys(v) loop
      el := v -> e;
      if not public.v4_jsonb_keys_within(el,
           case e
             when 'label'       then array['size','font','weight','color','uppercase']
             when 'description' then array['size','font','weight','color']
             else array['size','font','weight']  -- título y subtítulo: su color sigue en title_color / subtitle_color
           end) then return false; end if;

      if el ? 'size' then
        sub := el -> 'size';
        if not public.v4_jsonb_keys_within(sub, array['unit','desktop','tablet','mobile']) then return false; end if;
        if coalesce(sub ->> 'unit', '') not in ('rem', 'em') then return false; end if;
        for k in select jsonb_object_keys(sub) loop
          if k <> 'unit' and not public.v4_num_between(sub -> k, 0.5, 10, 2) then return false; end if;
        end loop;
      end if;

      if el ? 'font' then
        if jsonb_typeof(el -> 'font') <> 'string'
           or (el ->> 'font') !~ '^(display|body|f:[a-z0-9]+(-[a-z0-9]+)*)$'
           or char_length(el ->> 'font') > 43 then return false; end if;
      end if;

      if el ? 'weight' then
        if not public.v4_int_between(el -> 'weight', 100, 900) or ((el ->> 'weight')::integer % 100) <> 0 then return false; end if;
      end if;

      if el ? 'color' and not public.v4_is_hex(el -> 'color') then return false; end if;
      if el ? 'uppercase' and coalesce(jsonb_typeof(el -> 'uppercase'), '') <> 'boolean' then return false; end if;
    end loop;
  end if;

  -- overlay
  if d ? 'overlay' then
    v := d -> 'overlay';
    if not public.v4_jsonb_keys_within(v, array['mode','color','opacity']) then return false; end if;
    if coalesce(v ->> 'mode', '') not in ('gradient', 'solid', 'none') then return false; end if;
    if v ? 'color' and not public.v4_is_hex(v -> 'color') then return false; end if;
    if v ? 'opacity' and not public.v4_int_between(v -> 'opacity', 0, 90) then return false; end if;
  end if;

  -- focal (punto de enfoque de la imagen, en %)
  if d ? 'focal' then
    v := d -> 'focal';
    if not public.v4_jsonb_keys_within(v, array['x','y']) then return false; end if;
    if not (v ? 'x' and v ? 'y') then return false; end if;
    if not public.v4_int_between(v -> 'x', 0, 100) or not public.v4_int_between(v -> 'y', 0, 100) then return false; end if;
  end if;

  -- title_image
  if d ? 'title_image' then
    v := d -> 'title_image';
    if not public.v4_jsonb_keys_within(v, array['url','mode','width_pct','opacity']) then return false; end if;
    if coalesce(jsonb_typeof(v -> 'url'), '') <> 'string'
       or (v ->> 'url') !~ '^https://[^[:space:]]+$'
       or char_length(v ->> 'url') > 500 then return false; end if;
    if coalesce(v ->> 'mode', '') not in ('replace', 'reference') then return false; end if;
    if v ? 'width_pct' and not public.v4_int_between(v -> 'width_pct', 10, 100) then return false; end if;
    if v ? 'opacity' and not public.v4_int_between(v -> 'opacity', 10, 100) then return false; end if;
  end if;

  -- spans: partes de texto coloreadas (rangos de caracteres; NUNCA html)
  if d ? 'spans' then
    v := d -> 'spans';
    if not public.v4_jsonb_keys_within(v, array['title','subtitle','description']) then return false; end if;
    for e in select jsonb_object_keys(v) loop
      txt := case e when 'title' then p_title when 'subtitle' then p_subtitle else p_description end;
      el := v -> e;
      if jsonb_typeof(el) <> 'array' then return false; end if;
      n := jsonb_array_length(el);
      if n > 6 then return false; end if;
      if n > 0 and txt is null then return false; end if;
      prev := 0;
      for sp in select * from jsonb_array_elements(el) loop
        if not public.v4_jsonb_keys_within(sp, array['start','end','color']) then return false; end if;
        if not (sp ? 'start' and sp ? 'end' and sp ? 'color') then return false; end if;
        if not public.v4_int_between(sp -> 'start', 0, 100000) or not public.v4_int_between(sp -> 'end', 1, 100000) then return false; end if;
        if not public.v4_is_hex(sp -> 'color') then return false; end if;
        has_s := (sp ->> 'start')::integer;
        has_e := (sp ->> 'end')::integer;
        if has_s >= has_e or has_s < prev or has_e > char_length(txt) then return false; end if; -- ordenados, sin solaparse, dentro del texto
        prev := has_e;
      end loop;
    end loop;
  end if;

  -- size: tamaño propio del Hero (el banner conserva 8:3)
  if d ? 'size' then
    if p_kind <> 'hero' then return false; end if;
    v := d -> 'size';
    if not public.v4_jsonb_keys_within(v, array['width','height']) then return false; end if;
    if coalesce(v ->> 'width', '') not in ('container', 'full', 'wide1600', 'wide1920') then return false; end if;
    sub := v -> 'height';
    if not public.v4_jsonb_keys_within(sub, array['mode','aspect','vh','px']) then return false; end if;
    case coalesce(sub ->> 'mode', '')
      when 'screen' then
        if sub ? 'aspect' or sub ? 'vh' or sub ? 'px' then return false; end if;
      when 'aspect' then
        if coalesce(sub ->> 'aspect', '') not in ('8:3', '16:5', '16:9', '4:3', '3:1') or sub ? 'vh' or sub ? 'px' then return false; end if;
      when 'vh' then
        if not (sub ? 'vh') or not public.v4_int_between(sub -> 'vh', 30, 100) or sub ? 'aspect' or sub ? 'px' then return false; end if;
      when 'px' then
        if not (sub ? 'px') or sub ? 'aspect' or sub ? 'vh' then return false; end if;
        el := sub -> 'px';
        if not public.v4_jsonb_keys_within(el, array['desktop','tablet','mobile']) or el = '{}'::jsonb then return false; end if;
        for k in select jsonb_object_keys(el) loop
          if not public.v4_int_between(el -> k, 200, 1200) then return false; end if;
        end loop;
      else
        return false;
    end case;
  end if;

  return true;
end;
$$;

-- ---------------------------------------------------------
-- 3) Columna design + restricción
-- ---------------------------------------------------------
alter table public.banner_slides
  add column if not exists design jsonb not null default '{}'::jsonb;

alter table public.banner_slides drop constraint if exists banner_slides_design_check;
alter table public.banner_slides
  add constraint banner_slides_design_check
  check (public.v4_valid_hero_design(design, kind, title, subtitle, description));

comment on column public.banner_slides.design is
  'Diseño visual (posiciones de etiqueta/descripción, tipografía rem/em, overlay, enfoque, imagen del título, partes coloreadas y tamaño del Hero). {} = diseño por defecto, idéntico a antes.';

-- ---------------------------------------------------------
-- 4) Tipos de letra de Google Fonts añadidos desde el editor
-- ---------------------------------------------------------
create table if not exists public.site_fonts (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null,
  family         text not null,
  css_url        text not null,
  fallback       text not null default 'sans-serif',
  weights        integer[] not null default '{400}',
  default_weight integer not null default 400,
  style          text not null default 'normal',
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid(),
  constraint site_fonts_slug_check    check (char_length(slug) <= 40 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  constraint site_fonts_family_check  check (family ~ '^[A-Za-z0-9][A-Za-z0-9 \-]{0,59}$'),
  -- Solo la API de CSS de Google Fonts, con los caracteres que usa su URL
  constraint site_fonts_url_check     check (char_length(css_url) <= 400
                                             and css_url ~ '^https://fonts\.googleapis\.com/css2\?family=[A-Za-z0-9+:;,@.=&%_\-]+$'),
  constraint site_fonts_fallback_check check (fallback in ('sans-serif', 'serif', 'cursive', 'monospace', 'fantasy')),
  constraint site_fonts_style_check   check (style in ('normal', 'italic')),
  constraint site_fonts_weights_check check (cardinality(weights) between 1 and 9
                                             and weights <@ array[100,200,300,400,500,600,700,800,900]),
  constraint site_fonts_default_weight_check check (default_weight = any (weights))
);

create unique index if not exists idx_site_fonts_slug on public.site_fonts (slug);

-- Máximo 12 tipos de letra añadidos (cada uno es una descarga extra para los visitantes)
create or replace function public.v4_site_fonts_limit()
returns trigger
language plpgsql
as $$
begin
  if (select count(*) from public.site_fonts) >= 12 then
    raise exception 'Máximo 12 tipos de letra añadidos. Elimina alguno para añadir otro.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_site_fonts_limit on public.site_fonts;
create trigger trg_site_fonts_limit before insert on public.site_fonts
  for each row execute function public.v4_site_fonts_limit();

alter table public.site_fonts enable row level security;

drop policy if exists site_fonts_select_public on public.site_fonts;
create policy site_fonts_select_public
  on public.site_fonts for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists site_fonts_select_admin on public.site_fonts;
create policy site_fonts_select_admin
  on public.site_fonts for select
  to authenticated
  using (true);

drop policy if exists site_fonts_write_admin on public.site_fonts;
create policy site_fonts_write_admin
  on public.site_fonts for all
  to authenticated
  using (true) with check (true);

-- ---------------------------------------------------------
-- 5) Botones: también pueden usar esos tipos de letra (font = 'display' | 'body' | 'f:slug')
--    (misma función de la 010, con una sola condición cambiada)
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
    if coalesce(b->>'font', '')   !~ '^(display|body|f:[a-z0-9]+(-[a-z0-9]+)*)$' then return false; end if;
    if char_length(coalesce(b->>'font', '')) > 43 then return false; end if;
    if coalesce(jsonb_typeof(b->'visible'), '') <> 'boolean' then return false; end if;
  end loop;

  return true;
end;
$$;

notify pgrst, 'reload schema';

commit;

-- =========================================================
-- VERIFICACIÓN (solo lectura, ejecutar aparte)
-- =========================================================
-- select count(*) from public.banner_slides where design = '{}'::jsonb;   -- = todos tus slides (sin cambios)
-- select count(*) from public.site_fonts;                                  -- 0 hasta que añadas una fuente
