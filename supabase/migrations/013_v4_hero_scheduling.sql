-- =========================================================
-- TESOROS INFANTILES — V4 / 013: Programación con fecha de fin, sucesor, simulación e historial (Fase 6)
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query
-- (ejecutar DESPUÉS de 012 y ANTES de publicar el código V4 Fase 6)
--
-- IDEMPOTENTE y NO DESTRUCTIVO. No cambia ninguna fila existente.
--
-- Cómo funciona la programación (sin depender de visitantes ni de un temporizador del navegador):
--   * LO QUE SE VE lo decide siempre una regla de FECHAS con la hora del servidor
--     (v4_hero_is_public): activo + Publicado + inicio cumplido + fin NO cumplido + categoría activa.
--     Un Hero vencido deja de verse en el instante exacto, haya o no una tarea en marcha.
--   * EL ESTADO GUARDADO se sincroniza con v4_hero_rollover_at(): al vencer, Publicado -> Preparado
--     y se publica el sucesor elegido («al terminar, publicar…»). Lo ejecutan, por redundancia:
--       1) pg_cron, cada minuto (si la extensión está disponible),
--       2) cada llamada pública a get_public_hero_slides(),
--       3) el Editor Hero al abrirse (hero_rollover_now()).
--     Como los eventos se procesan en ORDEN CRONOLÓGICO por su propia fecha, el resultado es el mismo
--     aunque la tarea haya estado detenida un rato.
--   * El siguiente Hero programado aparece solo cuando llega su propio inicio.
--   * Seguridad: los visitantes ya no leen la tabla; solo get_public_hero_slides(), que entrega el contenido
--     publicado SIN nombre interno, fechas ni sucesor.
-- =========================================================

begin;

-- ---------------------------------------------------------
-- 1) Columnas y restricciones
-- ---------------------------------------------------------
alter table public.banner_slides
  add column if not exists unpublish_at    timestamptz,
  add column if not exists then_publish_id uuid references public.banner_slides(id) on delete set null;

alter table public.banner_slides drop constraint if exists banner_slides_end_after_start_check;
alter table public.banner_slides
  add constraint banner_slides_end_after_start_check
  check (unpublish_at is null or publish_at is null or unpublish_at > publish_at);

-- La fecha de fin solo tiene sentido en algo Publicado (al vencer pasa a Preparado y se limpia)
alter table public.banner_slides drop constraint if exists banner_slides_end_only_published_check;
alter table public.banner_slides
  add constraint banner_slides_end_only_published_check
  check (unpublish_at is null or status = 'published');

alter table public.banner_slides drop constraint if exists banner_slides_then_requires_end_check;
alter table public.banner_slides
  add constraint banner_slides_then_requires_end_check
  check (then_publish_id is null or unpublish_at is not null);

alter table public.banner_slides drop constraint if exists banner_slides_then_not_self_check;
alter table public.banner_slides
  add constraint banner_slides_then_not_self_check
  check (then_publish_id is null or then_publish_id <> id);

create index if not exists idx_banner_slides_expiry
  on public.banner_slides (unpublish_at)
  where status = 'published' and unpublish_at is not null;

-- El sucesor debe ser del mismo tipo y de la misma página, y no puede formar ciclos
create or replace function public.v4_banner_slides_check_successor()
returns trigger
language plpgsql
as $$
declare
  t    record;
  cur  uuid;
  hops integer := 0;
begin
  if new.then_publish_id is null then return new; end if;

  select id, kind, page_key, then_publish_id into t from public.banner_slides where id = new.then_publish_id;
  if not found then
    raise exception 'El elemento que se publicará al terminar no existe' using errcode = '23514';
  end if;
  if t.kind <> new.kind or t.page_key <> new.page_key then
    raise exception 'Lo que se publica al terminar debe ser del mismo tipo y de la misma página' using errcode = '23514';
  end if;

  cur := t.then_publish_id;
  while cur is not null and hops < 20 loop
    if cur = new.id then
      raise exception 'Esa elección crearía un ciclo de publicaciones' using errcode = '23514';
    end if;
    select then_publish_id into cur from public.banner_slides where id = cur;
    hops := hops + 1;
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_banner_slides_check_successor on public.banner_slides;
create trigger trg_banner_slides_check_successor
  before insert or update of then_publish_id, kind, page_key on public.banner_slides
  for each row execute function public.v4_banner_slides_check_successor();

-- ---------------------------------------------------------
-- 2) Regla pública de visibilidad: ahora también respeta la fecha de fin
-- ---------------------------------------------------------
create or replace function public.v4_hero_is_public(s public.banner_slides, p_at timestamptz default now())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select s.is_active
     and s.status = 'published'
     and (s.publish_at   is null or s.publish_at   <= p_at)
     and (s.unpublish_at is null or s.unpublish_at >  p_at)
     and public.v4_hero_page_visible(s.page_key)
$$;

-- ---------------------------------------------------------
-- 3) Historial: de dónde viene cada versión (persona o proceso automático)
-- ---------------------------------------------------------
alter table public.banner_slide_versions
  add column if not exists source text not null default 'manual';

alter table public.banner_slide_versions drop constraint if exists banner_slide_versions_source_check;
alter table public.banner_slide_versions
  add constraint banner_slide_versions_source_check check (source in ('manual', 'auto-end', 'auto-start'));

create or replace function public.v4_banner_slide_version()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_no     integer;
  v_source text := coalesce(nullif(current_setting('v4.source', true), ''), 'manual');
  v_skip   text[] := array['id', 'created_at', 'updated_at', 'sort_order', 'is_active'];
begin
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - v_skip) = (to_jsonb(old) - v_skip) then
      return new;
    end if;
  end if;

  select coalesce(max(version_no), 0) + 1 into v_no
    from public.banner_slide_versions where slide_id = new.id;

  -- Los cambios automáticos no se atribuyen a la persona que justo visitaba la tienda
  insert into public.banner_slide_versions (slide_id, version_no, kind, page_key, status, snapshot, created_by, source)
  values (new.id, v_no, new.kind, new.page_key, new.status, to_jsonb(new) - 'updated_at',
          case when v_source = 'manual' then auth.uid() else null end, v_source);

  return new;
end;
$$;

-- ---------------------------------------------------------
-- 4) Vencimiento y relevo
--    v4_hero_rollover_at(p_at): INTERNA (no se puede llamar desde la API: un p_at futuro vencería
--    contenido antes de tiempo). Procesa los vencimientos en orden cronológico:
--      a) Publicado con fin <= p_at  ->  Preparado (sin fechas; las fechas quedan en el historial)
--      b) su sucesor («al terminar, publicar») pasa a Publicado y Activo, solo si tiene contenido
--         visual, es del mismo tipo y página, y no está ya publicado.
--    Un sucesor que a su vez tiene fin futuro conserva su fin y su propio sucesor.
-- ---------------------------------------------------------
create or replace function public.v4_hero_rollover_at(p_at timestamptz)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_next  timestamptz;
  v_n     integer;
  v_pairs jsonb;
  v_total integer := 0;
  v_iter  integer := 0;
begin
  loop
    v_iter := v_iter + 1;
    exit when v_iter > 50;

    select min(unpublish_at) into v_next
      from public.banner_slides
     where status = 'published' and unpublish_at is not null and unpublish_at <= p_at;
    exit when v_next is null;

    perform set_config('v4.source', 'auto-end', true);
    with expired as (
      select id, then_publish_id as succ, kind, page_key
        from public.banner_slides
       where status = 'published' and unpublish_at is not null and unpublish_at <= v_next
       order by id
       for update skip locked
    ), done as (
      update public.banner_slides s
         set status = 'ready', publish_at = null, unpublish_at = null, then_publish_id = null
        from expired e
       where s.id = e.id
      returning e.succ, e.kind, e.page_key
    )
    select count(*),
           jsonb_agg(jsonb_build_object('s', succ, 'k', kind, 'p', page_key)) filter (where succ is not null)
      into v_n, v_pairs
      from done;

    exit when v_n = 0; -- todo bloqueado por otra sesión: ya lo hará quien lo tenga
    v_total := v_total + v_n;

    if v_pairs is not null then
      perform set_config('v4.source', 'auto-start', true);
      update public.banner_slides y
         set status = 'published',
             is_active = true,
             publish_at = null,
             unpublish_at    = case when y.unpublish_at is not null and y.unpublish_at > v_next then y.unpublish_at end,
             then_publish_id = case when y.unpublish_at is not null and y.unpublish_at > v_next then y.then_publish_id end
        from jsonb_to_recordset(v_pairs) as p(s uuid, k text, p text)
       where y.id = p.s and y.kind = p.k and y.page_key = p.p
         and y.status <> 'published'
         and (coalesce(btrim(y.image_url), '') <> '' or coalesce(btrim(y.video_url), '') <> '' or coalesce(btrim(y.background_color), '') <> '');
    end if;
  end loop;

  perform set_config('v4.source', '', true);
  return v_total;
end;
$$;

revoke all on function public.v4_hero_rollover_at(timestamptz) from public, anon, authenticated;

-- Para el Editor Hero (administradores): sincroniza el estado guardado con las fechas
create or replace function public.hero_rollover_now()
returns integer
language sql
volatile
security definer
set search_path = public
as $$
  select public.v4_hero_rollover_at(now())
$$;

revoke all on function public.hero_rollover_now() from public, anon;
grant execute on function public.hero_rollover_now() to authenticated;

-- ---------------------------------------------------------
-- 5) Lectura pública: ejecuta primero el relevo (así el sucesor aparece en la primera visita tras el
--    vencimiento) y devuelve solo lo que la regla de fechas permite ver.
-- ---------------------------------------------------------
create or replace function public.get_public_hero_slides(p_kind text, p_page text)
returns setof public.banner_slides
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  perform public.v4_hero_rollover_at(now());
  -- El visitante recibe solo lo necesario para dibujar: sin nombre interno, fechas de publicación ni sucesor.
  return query
    select (jsonb_populate_record(
              null::public.banner_slides,
              to_jsonb(s) - 'name' - 'publish_at' - 'unpublish_at' - 'then_publish_id'
            )).*
      from public.banner_slides s
     where s.kind = p_kind
       and s.page_key = p_page
       and public.v4_hero_is_public(s)
     order by s.sort_order, s.created_at;
end;
$$;

grant execute on function public.get_public_hero_slides(text, text) to anon, authenticated;

-- ---------------------------------------------------------
-- 5b) Los visitantes ya NO leen la tabla directamente: todo pasa por la función de arriba.
--     (Antes podían leer las filas ya públicas, con su nombre interno y sus fechas.)
-- ---------------------------------------------------------
drop policy if exists banner_slides_select_public on public.banner_slides;
revoke all on public.banner_slides          from anon;
revoke all on public.banner_slide_versions  from anon;
revoke all on public.hero_templates         from anon;
-- La función del historial es de disparador: nadie necesita ejecutarla directamente
revoke all on function public.v4_banner_slide_version() from public, anon, authenticated;
-- Las funciones auxiliares son internas: las usa el propietario desde las funciones de arriba
revoke all on function public.v4_hero_is_public(public.banner_slides, timestamptz) from public, anon, authenticated;
revoke all on function public.v4_hero_page_visible(text) from public, anon, authenticated;

-- ---------------------------------------------------------
-- 6) Simulación (solo administradores): qué vería el público en una fecha, aplicando las mismas reglas
--    de vencimiento y relevo en una transacción interna que se DESHACE: no cambia nada.
-- ---------------------------------------------------------
create or replace function public.simulate_hero_slides(p_kind text, p_page text, p_at timestamptz)
returns setof public.banner_slides
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  r jsonb := '[]'::jsonb;
begin
  begin
    perform public.v4_hero_rollover_at(p_at);
    select coalesce(jsonb_agg(to_jsonb(s) order by s.sort_order, s.created_at), '[]'::jsonb) into r
      from public.banner_slides s
     where s.kind = p_kind and s.page_key = p_page and public.v4_hero_is_public(s, p_at);
    raise exception 'v4_simulacion_deshacer' using errcode = 'P9999';
  exception when sqlstate 'P9999' then
    null; -- deshace TODO lo hecho arriba (estados, fechas y versiones); r conserva el resultado
  end;
  return query select * from jsonb_populate_recordset(null::public.banner_slides, r);
end;
$$;

revoke all on function public.simulate_hero_slides(text, text, timestamptz) from public, anon;
grant execute on function public.simulate_hero_slides(text, text, timestamptz) to authenticated;

-- ---------------------------------------------------------
-- 7) Autores del historial (correo del administrador) — solo administradores
-- ---------------------------------------------------------
create or replace function public.get_version_authors(p_ids uuid[])
returns table (id uuid, email text)
language sql
stable
security definer
set search_path = public, auth
as $$
  select u.id, u.email::text from auth.users u where u.id = any (p_ids)
$$;

revoke all on function public.get_version_authors(uuid[]) from public, anon;
grant execute on function public.get_version_authors(uuid[]) to authenticated;

-- ---------------------------------------------------------
-- 8) Tarea programada (pg_cron): cada minuto mantiene el estado guardado al día.
--    Si pg_cron no está disponible no falla nada: lo visible sigue siendo correcto (regla de fechas) y el
--    estado se sincroniza al visitar la tienda o abrir el Editor Hero.
-- ---------------------------------------------------------
do $$
begin
  create extension if not exists pg_cron;
exception when others then
  raise notice 'pg_cron no disponible (%): actívalo en Database > Extensions y vuelve a ejecutar esta migración.', sqlerrm;
end
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('v4-hero-rollover', '* * * * *', 'select public.v4_hero_rollover_at(now())');
  end if;
exception when others then
  raise notice 'No se pudo programar la tarea (%): ejecútalo manualmente: select cron.schedule(''v4-hero-rollover'', ''* * * * *'', ''select public.v4_hero_rollover_at(now())'');', sqlerrm;
end
$$;

comment on column public.banner_slides.unpublish_at    is 'Fecha de fin: desde este instante deja de verse. El proceso de relevo lo pasa a Preparado y publica su sucesor.';
comment on column public.banner_slides.then_publish_id is 'Qué se publica al terminar (mismo tipo y página). Requiere fecha de fin.';
comment on column public.banner_slide_versions.source  is 'manual = una persona; auto-end = vencimiento automático; auto-start = relevo automático.';

notify pgrst, 'reload schema';

commit;

-- =========================================================
-- VERIFICACIÓN (solo lectura, ejecutar aparte)
-- =========================================================
-- select count(*) from public.banner_slides where unpublish_at is not null;   -- 0 hasta que programes un fin
-- select jobname, schedule, active from cron.job where jobname = 'v4-hero-rollover';  -- 1 fila si pg_cron está activo
-- select public.hero_rollover_now();   -- cuántos vencimientos aplicó (0 normalmente)
