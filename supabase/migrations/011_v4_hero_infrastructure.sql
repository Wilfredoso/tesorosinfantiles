-- =========================================================
-- TESOROS INFANTILES — V4 / 011: Infraestructura del Hero por página (Fase 4)
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query
-- (ejecutar DESPUÉS de 010 y ANTES de publicar el código V4 Fase 4)
--
-- IDEMPOTENTE y NO DESTRUCTIVO. Sigue extendiendo banner_slides (un solo sistema):
--   - los slides actuales pasan a kind='banner', page_key='inicio', status='published'
--     y se ven EXACTAMENTE igual que antes;
--   - no se borran ni duplican filas; nada de Storage cambia.
--
-- Qué hace:
--   1) banner_slides: kind (banner|hero), page_key, status (draft|ready|published),
--      publish_at, name, label, description (+ restricciones).
--   2) Regla de contenido: solo un BORRADOR puede estar incompleto; Preparado y Publicado
--      exigen imagen, GIF, vídeo o color de fondo.
--   3) Visibilidad pública en el SERVIDOR (hora del servidor, sin cron):
--      v4_hero_is_public(), v4_hero_page_visible(), get_public_hero_slides(), política pública.
--      «Programado» = Publicado con publish_at en el futuro (se calcula al leer).
--   4) banner_slide_versions: historial de solo-agregar, creado por trigger.
--   5) hero_templates: plantillas = copias independientes (nunca se publican).
-- =========================================================

begin;

-- ---------------------------------------------------------
-- 1) Columnas (se añaden nulables, se rellenan y luego se vuelven obligatorias)
-- ---------------------------------------------------------
alter table public.banner_slides
  add column if not exists kind        text,
  add column if not exists page_key    text,
  add column if not exists status      text,
  add column if not exists publish_at  timestamptz,
  add column if not exists name        text,
  add column if not exists label       text,
  add column if not exists description text;

update public.banner_slides set kind     = 'banner' where kind is null;
update public.banner_slides set page_key = 'inicio' where page_key is null;
-- Lo que ya existía con contenido visual seguía siendo visible: queda Publicado.
-- Lo que no tenía nada visual (inactivo y vacío) queda como Borrador.
update public.banner_slides
   set status = case
         when coalesce(btrim(image_url), '') <> ''
           or coalesce(btrim(video_url), '') <> ''
           or coalesce(btrim(background_color), '') <> '' then 'published'
         else 'draft'
       end
 where status is null;

alter table public.banner_slides
  alter column kind     set default 'banner',
  alter column kind     set not null,
  alter column page_key set default 'inicio',
  alter column page_key set not null,
  alter column status   set default 'draft',   -- seguro por defecto: nada nuevo se publica solo
  alter column status   set not null;

-- ---------------------------------------------------------
-- 2) Restricciones
-- ---------------------------------------------------------
alter table public.banner_slides drop constraint if exists banner_slides_kind_check;
alter table public.banner_slides
  add constraint banner_slides_kind_check check (kind in ('banner', 'hero'));

alter table public.banner_slides drop constraint if exists banner_slides_status_check;
alter table public.banner_slides
  add constraint banner_slides_status_check check (status in ('draft', 'ready', 'published'));

-- page_key: clave interna estable (inicio, promociones-ofertas o el slug de una categoría)
alter table public.banner_slides drop constraint if exists banner_slides_page_key_check;
alter table public.banner_slides
  add constraint banner_slides_page_key_check
  check (char_length(page_key) <= 60 and page_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

-- El carrusel del banner solo existe en Inicio
alter table public.banner_slides drop constraint if exists banner_slides_banner_only_home_check;
alter table public.banner_slides
  add constraint banner_slides_banner_only_home_check check (kind <> 'banner' or page_key = 'inicio');

alter table public.banner_slides drop constraint if exists banner_slides_hero_texts_check;
alter table public.banner_slides
  add constraint banner_slides_hero_texts_check
  check (
    (name is null or char_length(btrim(name)) between 1 and 80)
    and (label is null or (char_length(btrim(label)) between 1 and 60 and position(E'\n' in label) = 0))
    and (description is null
         or (char_length(description) <= 1000
             and char_length(description) - char_length(replace(description, E'\n', '')) <= 9))
  );

-- Contenido visual: solo el Borrador puede estar incompleto (reemplaza a la regla de la 010)
alter table public.banner_slides drop constraint if exists banner_slides_active_has_visual;
alter table public.banner_slides drop constraint if exists banner_slides_ready_has_visual;
alter table public.banner_slides
  add constraint banner_slides_ready_has_visual
  check (
    status = 'draft'
    or coalesce(btrim(image_url), '')        <> ''
    or coalesce(btrim(video_url), '')        <> ''
    or coalesce(btrim(background_color), '') <> ''
  );

create index if not exists idx_banner_slides_kind_page_order
  on public.banner_slides (kind, page_key, sort_order);

-- ---------------------------------------------------------
-- 3) Visibilidad pública (una sola regla, en el servidor)
--    Un slide se ve en público si: está ACTIVO, PUBLICADO, su fecha de publicación ya llegó
--    (hora del servidor) y su página no es una categoría INACTIVA.
--    SECURITY DEFINER: la RLS de categories oculta las inactivas al público, así que sin esto
--    la pregunta «¿la categoría está inactiva?» siempre daría «no».
-- ---------------------------------------------------------
create or replace function public.v4_hero_page_visible(p_page text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.categories c where c.slug = p_page and c.is_active = false
  )
$$;

create or replace function public.v4_hero_is_public(s public.banner_slides, p_at timestamptz default now())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select s.is_active
     and s.status = 'published'
     and (s.publish_at is null or s.publish_at <= p_at)
     and public.v4_hero_page_visible(s.page_key)
$$;

-- La tienda lee SIEMPRE por aquí: así un admin con sesión abierta ve lo mismo que un visitante
-- (la RLS de admin deja ver borradores y programados).
create or replace function public.get_public_hero_slides(p_kind text, p_page text)
returns setof public.banner_slides
language sql
stable
security definer
set search_path = public
as $$
  select s.*
    from public.banner_slides s
   where s.kind = p_kind
     and s.page_key = p_page
     and public.v4_hero_is_public(s)
   order by s.sort_order, s.created_at
$$;

grant execute on function public.get_public_hero_slides(text, text) to anon, authenticated;

-- Defensa en profundidad: la lectura directa de la tabla aplica la misma regla
drop policy if exists banner_slides_select_public on public.banner_slides;
create policy banner_slides_select_public
  on public.banner_slides for select
  to anon, authenticated
  using (public.v4_hero_is_public(banner_slides));
-- banner_slides_select_admin (005) sigue permitiendo al admin ver todo.

-- ---------------------------------------------------------
-- 4) Versiones (solo agregar)
-- ---------------------------------------------------------
create table if not exists public.banner_slide_versions (
  id          uuid primary key default gen_random_uuid(),
  slide_id    uuid references public.banner_slides(id) on delete set null,
  version_no  integer not null,
  kind        text not null,
  page_key    text not null,
  status      text not null,
  snapshot    jsonb not null,
  created_at  timestamptz not null default now(),
  created_by  uuid
);

create unique index if not exists idx_banner_slide_versions_slide_no
  on public.banner_slide_versions (slide_id, version_no) where slide_id is not null;
create index if not exists idx_banner_slide_versions_slide
  on public.banner_slide_versions (slide_id, version_no desc);

alter table public.banner_slide_versions enable row level security;

-- Solo lectura para administradores. NO hay políticas de insert/update/delete: el historial
-- solo lo escribe el trigger y nadie puede modificarlo ni borrarlo desde la API.
drop policy if exists banner_slide_versions_select_admin on public.banner_slide_versions;
create policy banner_slide_versions_select_admin
  on public.banner_slide_versions for select
  to authenticated
  using (true);

-- Una versión por cada cambio de CONTENIDO, estado, página o fecha. Reordenar o
-- activar/desactivar NO crea versión (sort_order e is_active quedan dentro de la copia).
create or replace function public.v4_banner_slide_version()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_no integer;
  v_skip text[] := array['id', 'created_at', 'updated_at', 'sort_order', 'is_active'];
begin
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - v_skip) = (to_jsonb(old) - v_skip) then
      return new;
    end if;
  end if;

  select coalesce(max(version_no), 0) + 1 into v_no
    from public.banner_slide_versions where slide_id = new.id;

  insert into public.banner_slide_versions (slide_id, version_no, kind, page_key, status, snapshot, created_by)
  values (new.id, v_no, new.kind, new.page_key, new.status, to_jsonb(new) - 'updated_at', auth.uid());

  return new;
end;
$$;

drop trigger if exists trg_banner_slides_version on public.banner_slides;
create trigger trg_banner_slides_version
  after insert or update on public.banner_slides
  for each row execute function public.v4_banner_slide_version();

-- Versión inicial de lo que ya existía (una sola vez; no repite si se vuelve a ejecutar)
insert into public.banner_slide_versions (slide_id, version_no, kind, page_key, status, snapshot)
select s.id, 1, s.kind, s.page_key, s.status, to_jsonb(s) - 'updated_at'
  from public.banner_slides s
 where not exists (select 1 from public.banner_slide_versions v where v.slide_id = s.id);

-- ---------------------------------------------------------
-- 5) Plantillas: copias independientes del contenido (no dependen de ningún registro publicado)
-- ---------------------------------------------------------
create table if not exists public.hero_templates (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  kind        text not null default 'hero' check (kind in ('banner', 'hero')),
  snapshot    jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);

alter table public.hero_templates enable row level security;

drop policy if exists hero_templates_admin_all on public.hero_templates;
create policy hero_templates_admin_all
  on public.hero_templates for all
  to authenticated
  using (true) with check (true);
-- Sin política para anon: el público nunca ve plantillas.

comment on column public.banner_slides.kind        is 'banner = carrusel bajo el Hero de Inicio (V3). hero = cabecera de una página.';
comment on column public.banner_slides.page_key    is 'Clave estable de la página: inicio, promociones-ofertas o el slug de una categoría (categories.slug).';
comment on column public.banner_slides.status      is 'draft (puede estar incompleto) | ready (listo para publicar) | published. Programado = published con publish_at futuro.';
comment on column public.banner_slides.publish_at  is 'Visible solo cuando publish_at <= now() del servidor (y status=published, is_active). NULL = de inmediato.';
comment on table  public.banner_slide_versions     is 'Historial de solo-agregar de banner_slides; lo escribe el trigger v4_banner_slide_version().';
comment on table  public.hero_templates            is 'Plantillas de slide/Hero: copias independientes, solo administradores.';

notify pgrst, 'reload schema';

commit;

-- =========================================================
-- VERIFICACIÓN (solo lectura, ejecutar aparte)
-- =========================================================
-- select kind, page_key, status, count(*) from public.banner_slides group by 1,2,3;
--   -> banner | inicio | published | (tus slides actuales)
-- select count(*) from public.banner_slide_versions;       -- una versión inicial por slide
-- select count(*) from public.get_public_hero_slides('banner', 'inicio');   -- = slides activos de antes
