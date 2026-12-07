-- =========================================================
-- TESOROS INFANTILES — V5 / 015: Base y modelo de datos V5 (Entrega V5-1)
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query
-- (ejecutar DESPUÉS de 014 y ANTES de publicar el código V5-1)
--
-- IDEMPOTENTE y NO DESTRUCTIVO: se puede ejecutar varias veces. No borra tablas, columnas ni
-- datos; no usa DROP TABLE ni TRUNCATE. Solo se reemplazan restricciones CHECK por otras que
-- aceptan TODO lo que ya era válido (los Heroes, slides y productos existentes siguen valiendo).
--
-- Qué hace:
--   1) Hero/Banner — banner_slides.design admite claves V5 OPCIONALES:
--        · typography.{title,subtitle,description}.uppercase (antes solo la etiqueta)
--        · animations: animación inicial/continua por texto y partes animadas (máx. 6 por campo)
--        · placements: posiciones libres {x,y} en % y configuración por dispositivo
--      v5_valid_hero_design() valida las claves V5 y delega TODO lo demás en v4_valid_hero_design()
--      (la regla V4 no se copia ni se modifica).
--   2) Botones — v5_valid_hero_buttons(): claves opcionales sizes (por dispositivo) y placement
--      (posición propia); el resto lo sigue validando v4_valid_hero_buttons().
--   3) Texto principal y secundario: hasta 5 líneas (antes 3). El editor sigue limitando a 3
--      hasta la entrega V5-2.
--   4) Productos: condition_detail (estado detallado de un «Usado»), width_cm y length_cm.
--
-- IMPORTANTE: después de ejecutar esta migración NO vuelvas a ejecutar la 010 ni la 012: ambas
-- recrean las restricciones V4 y rechazarían los Heroes guardados con opciones V5.
-- =========================================================

begin;

-- ---------------------------------------------------------
-- 1) Ayudantes V5 (reutilizan los de la 012: v4_jsonb_keys_within, v4_num_between, v4_int_between,
--    v4_is_position)
-- ---------------------------------------------------------

-- Punto libre { x, y } en % del área del Hero (0–100, hasta 2 decimales). Nunca píxeles.
create or replace function public.v5_is_point(v jsonb)
returns boolean
language sql
immutable
as $$
  select case
    when jsonb_typeof(v) = 'object'
      then public.v4_jsonb_keys_within(v, array['x','y'])
           and v ? 'x' and v ? 'y'
           and public.v4_num_between(v -> 'x', 0, 100, 2)
           and public.v4_num_between(v -> 'y', 0, 100, 2)
    else false
  end
$$;

-- Valor de posición: una de las 9 posiciones predefinidas o un punto libre
create or replace function public.v5_is_placement(v jsonb)
returns boolean
language sql
immutable
as $$
  select public.v4_is_position(v) or public.v5_is_point(v)
$$;

-- Conjunto de posiciones { clave: valor } con claves permitidas
create or replace function public.v5_valid_placement_set(v jsonb, allowed text[])
returns boolean
language plpgsql
immutable
as $$
declare
  k text;
begin
  if not public.v4_jsonb_keys_within(v, allowed) then return false; end if;
  for k in select jsonb_object_keys(v) loop
    if not public.v5_is_placement(v -> k) then return false; end if;
  end loop;
  return true;
end;
$$;

-- Catálogo de animaciones (mismo listado que src/lib/heroDesign.js)
create or replace function public.v5_is_initial_animation(v text)
returns boolean
language sql
immutable
as $$
  select coalesce(v in ('fade-in','slide-up','slide-down','slide-left','slide-right','zoom-in','pop'), false)
$$;

create or replace function public.v5_is_loop_animation(v text)
returns boolean
language sql
immutable
as $$
  select coalesce(v in ('pulse','float','bounce','wiggle','glow'), false)
$$;

-- Animación de un texto: { initial?, loop?, parts? }. Las partes son rangos de CARACTERES del texto
-- (igual que spans; nunca HTML), máx. 6, ordenadas y sin solaparse dentro de un mismo modo.
create or replace function public.v5_valid_text_animation(a jsonb, txt text)
returns boolean
language plpgsql
immutable
as $$
declare
  v         jsonb;
  p         jsonb;
  s         integer;
  e         integer;
  prev_init integer := 0;
  prev_loop integer := 0;
begin
  if not public.v4_jsonb_keys_within(a, array['initial','loop','parts']) then return false; end if;

  if a ? 'initial' then
    v := a -> 'initial';
    if not public.v4_jsonb_keys_within(v, array['type','duration','delay']) then return false; end if;
    if coalesce(jsonb_typeof(v -> 'type'), '') <> 'string' or not public.v5_is_initial_animation(v ->> 'type') then return false; end if;
    if v ? 'duration' and not public.v4_int_between(v -> 'duration', 200, 5000) then return false; end if;
    if v ? 'delay' and not public.v4_int_between(v -> 'delay', 0, 10000) then return false; end if;
  end if;

  if a ? 'loop' then
    v := a -> 'loop';
    if not public.v4_jsonb_keys_within(v, array['type','duration']) then return false; end if;
    if coalesce(jsonb_typeof(v -> 'type'), '') <> 'string' or not public.v5_is_loop_animation(v ->> 'type') then return false; end if;
    if v ? 'duration' and not public.v4_int_between(v -> 'duration', 500, 10000) then return false; end if;
  end if;

  if a ? 'parts' then
    v := a -> 'parts';
    if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 6 then return false; end if;
    if jsonb_array_length(v) > 0 and txt is null then return false; end if;
    for p in select * from jsonb_array_elements(v) loop
      if not public.v4_jsonb_keys_within(p, array['start','end','animation','mode']) then return false; end if;
      if not (p ? 'start' and p ? 'end' and p ? 'animation' and p ? 'mode') then return false; end if;
      if not public.v4_int_between(p -> 'start', 0, 100000) or not public.v4_int_between(p -> 'end', 1, 100000) then return false; end if;
      s := (p ->> 'start')::integer;
      e := (p ->> 'end')::integer;
      if s >= e or e > char_length(txt) then return false; end if;
      if coalesce(jsonb_typeof(p -> 'animation'), '') <> 'string' then return false; end if;
      case coalesce(p ->> 'mode', '')
        when 'initial' then
          if not public.v5_is_initial_animation(p ->> 'animation') or s < prev_init then return false; end if;
          prev_init := e;
        when 'loop' then
          if not public.v5_is_loop_animation(p ->> 'animation') or s < prev_loop then return false; end if;
          prev_loop := e;
        else
          return false;
      end case;
    end loop;
  end if;

  return true;
end;
$$;

-- ---------------------------------------------------------
-- 2) Validación de design V5 (envuelve a la V4)
-- ---------------------------------------------------------
create or replace function public.v5_valid_hero_design(
  d jsonb, p_kind text, p_label text, p_title text, p_subtitle text, p_description text
)
returns boolean
language plpgsql
immutable
as $$
declare
  base jsonb;
  v    jsonb;
  el   text;
  dev  text;
begin
  if d is null or jsonb_typeof(d) <> 'object' then return false; end if;

  -- Lo que V4 no conoce se valida aquí y se quita antes de llamar a la regla V4
  base := d - 'animations' - 'placements';

  -- Mayúsculas en texto principal, secundario y descripción (la etiqueta ya la tenía en V4)
  foreach el in array array['title','subtitle','description'] loop
    if base #> array['typography', el, 'uppercase'] is not null then
      if jsonb_typeof(base #> array['typography', el, 'uppercase']) <> 'boolean' then return false; end if;
      base := base #- array['typography', el, 'uppercase'];
    end if;
  end loop;

  if not public.v4_valid_hero_design(base, p_kind, p_title, p_subtitle, p_description) then return false; end if;

  -- animations
  if d ? 'animations' then
    v := d -> 'animations';
    if not public.v4_jsonb_keys_within(v, array['label','title','subtitle','description']) then return false; end if;
    for el in select jsonb_object_keys(v) loop
      if not public.v5_valid_text_animation(
        v -> el,
        case el when 'label' then p_label when 'title' then p_title when 'subtitle' then p_subtitle else p_description end
      ) then return false; end if;
    end loop;
  end if;

  -- placements
  if d ? 'placements' then
    v := d -> 'placements';
    if not public.v4_jsonb_keys_within(v, array['device_mode','buttons_mode','shared','desktop','tablet','mobile']) then return false; end if;
    if v ? 'device_mode' and coalesce(v ->> 'device_mode', '') not in ('shared', 'per-device') then return false; end if;
    if v ? 'buttons_mode' and coalesce(v ->> 'buttons_mode', '') not in ('group', 'independent') then return false; end if;
    foreach dev in array array['shared','desktop','tablet','mobile'] loop
      if v ? dev and not public.v5_valid_placement_set(v -> dev, array['text','label','title','subtitle','description','buttons']) then
        return false;
      end if;
    end loop;
  end if;

  return true;
end;
$$;

-- ---------------------------------------------------------
-- 3) Validación de botones V5 (envuelve a la V4)
-- ---------------------------------------------------------
create or replace function public.v5_valid_hero_buttons(p jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  b jsonb;
  k text;
begin
  if not public.v4_valid_hero_buttons(p) then return false; end if;

  for b in select * from jsonb_array_elements(p) loop
    if b ? 'sizes' then
      if not public.v4_jsonb_keys_within(b -> 'sizes', array['desktop','tablet','mobile']) then return false; end if;
      for k in select jsonb_object_keys(b -> 'sizes') loop
        if coalesce(b -> 'sizes' ->> k, '') not in ('sm', 'md', 'lg') then return false; end if;
      end loop;
    end if;
    if b ? 'placement' and not public.v5_valid_placement_set(b -> 'placement', array['shared','desktop','tablet','mobile']) then
      return false;
    end if;
  end loop;

  return true;
end;
$$;

-- ---------------------------------------------------------
-- 4) Restricciones de banner_slides (se recrean: re-ejecutar es seguro)
-- ---------------------------------------------------------
alter table public.banner_slides drop constraint if exists banner_slides_design_check;
alter table public.banner_slides
  add constraint banner_slides_design_check
  check (public.v5_valid_hero_design(design, kind, label, title, subtitle, description));

alter table public.banner_slides drop constraint if exists banner_slides_buttons_check;
alter table public.banner_slides
  add constraint banner_slides_buttons_check
  check (public.v5_valid_hero_buttons(buttons));

-- Texto principal y secundario: hasta 5 líneas (4 saltos). Mismo largo máximo que en V4.
alter table public.banner_slides drop constraint if exists banner_slides_text_limits_check;
alter table public.banner_slides
  add constraint banner_slides_text_limits_check
  check (
    (title is null
      or (char_length(title) <= 120
          and char_length(title) - char_length(replace(title, E'\n', '')) <= 4))
    and
    (subtitle is null
      or (char_length(subtitle) <= 240
          and char_length(subtitle) - char_length(replace(subtitle, E'\n', '')) <= 4))
  );

comment on column public.banner_slides.design is
  'Diseño visual. V4: posiciones de etiqueta/descripción, tipografía rem/em, overlay, enfoque, imagen del título, partes coloreadas y tamaño del Hero. V5 (opcional): mayúsculas por texto, animaciones y posiciones libres/por dispositivo. {} = diseño por defecto, idéntico a antes. Validado por v5_valid_hero_design().';
comment on column public.banner_slides.buttons is
  'Botones del slide (máx. 4). Validado por v5_valid_hero_buttons() (= v4 + sizes por dispositivo y placement opcionales).';

-- ---------------------------------------------------------
-- 5) Productos: estado detallado de usados y dimensiones (todo opcional; null = como en V4)
-- ---------------------------------------------------------
alter table public.products add column if not exists condition_detail text;
alter table public.products add column if not exists width_cm  numeric(7,2);
alter table public.products add column if not exists length_cm numeric(7,2);

alter table public.products drop constraint if exists products_condition_detail_check;
alter table public.products
  add constraint products_condition_detail_check
  check (condition_detail is null
         or condition_detail in ('usado', 'buen-estado', 'como-nuevo', 'estado-regular', 'con-detalles'));

alter table public.products drop constraint if exists products_dimensions_check;
alter table public.products
  add constraint products_dimensions_check
  check ((width_cm  is null or (width_cm  > 0 and width_cm  <= 10000))
     and (length_cm is null or (length_cm > 0 and length_cm <= 10000)));

-- El detalle solo tiene sentido con condición «Usado»: si la condición cambia, se limpia solo.
-- (Así un formulario que no conoce el campo nunca deja un detalle huérfano ni falla al guardar.)
create or replace function public.v5_products_condition_detail()
returns trigger
language plpgsql
as $$
begin
  if new.condition is distinct from 'Usado' then
    new.condition_detail := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_products_condition_detail on public.products;
create trigger trg_products_condition_detail
  before insert or update on public.products
  for each row execute function public.v5_products_condition_detail();

comment on column public.products.condition_detail is
  'V5: estado detallado de un producto Usado (usado | buen-estado | como-nuevo | estado-regular | con-detalles). null = sin detalle. Se limpia solo si la condición deja de ser Usado.';
comment on column public.products.width_cm  is 'V5: ancho en cm (opcional, > 0).';
comment on column public.products.length_cm is 'V5: largo en cm (opcional, > 0).';

notify pgrst, 'reload schema';

commit;

-- =========================================================
-- VERIFICACIÓN (solo lectura, ejecutar aparte)
-- =========================================================
-- select count(*) from public.banner_slides;                                        -- igual que antes
-- select count(*) from public.banner_slides
--  where not public.v5_valid_hero_design(design, kind, label, title, subtitle, description);  -- 0
-- select count(*) from public.products where condition_detail is not null
--   or width_cm is not null or length_cm is not null;                               -- 0 (nada cambia)
