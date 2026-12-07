-- =========================================================
-- TESOROS INFANTILES — V3 / 005: Configuración global de la tienda
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query
--
-- IDEMPOTENTE y NO DESTRUCTIVO: solo crea objetos nuevos
-- (store_settings, banner_slides, una función de trigger y sus políticas).
-- No toca categories, products ni orders. Se puede re-ejecutar sin riesgo.
-- =========================================================

begin;

-- ---------------------------------------------------------
-- Función genérica para mantener updated_at
-- ---------------------------------------------------------
create or replace function public.v3_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------
-- store_settings: UNA sola fila (id = 1) = única fuente de verdad
-- ---------------------------------------------------------
create table if not exists public.store_settings (
  id smallint primary key default 1 check (id = 1),

  -- Tienda / ubicación
  store_address   text,
  store_latitude  numeric(9, 6) check (store_latitude  between -90  and 90),
  store_longitude numeric(9, 6) check (store_longitude between -180 and 180),
  store_map_url   text,
  whatsapp_number text not null default '59169413321'
                  check (whatsapp_number ~ '^[0-9]{8,15}$'),

  -- PromoBar: hasta 3 mensajes (texto + color de fondo #RRGGBB)
  promo_text_1  text,
  promo_color_1 text not null default '#5FCBA0' check (promo_color_1 ~ '^#[0-9A-Fa-f]{6}$'),
  promo_text_2  text,
  promo_color_2 text not null default '#6EC6E8' check (promo_color_2 ~ '^#[0-9A-Fa-f]{6}$'),
  promo_text_3  text,
  promo_color_3 text not null default '#F4884A' check (promo_color_3 ~ '^#[0-9A-Fa-f]{6}$'),

  updated_at timestamptz not null default now()
);

drop trigger if exists trg_store_settings_updated_at on public.store_settings;
create trigger trg_store_settings_updated_at
  before update on public.store_settings
  for each row execute function public.v3_set_updated_at();

-- ---------------------------------------------------------
-- banner_slides: 0..n slides administrables
-- ---------------------------------------------------------
create table if not exists public.banner_slides (
  id uuid primary key default gen_random_uuid(),
  image_url text,
  title text,
  subtitle text,
  title_color    text not null default '#FFFFFF' check (title_color    ~ '^#[0-9A-Fa-f]{6}$'),
  subtitle_color text not null default '#FFFFFF' check (subtitle_color ~ '^#[0-9A-Fa-f]{6}$'),
  is_active  boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Un slide activo no puede estar vacío (nunca contenedores vacíos en el público)
  constraint banner_slides_active_has_content check (
    not is_active
    or coalesce(btrim(image_url), '') <> ''
    or coalesce(btrim(title), '')     <> ''
    or coalesce(btrim(subtitle), '')  <> ''
  )
);

create index if not exists idx_banner_slides_active_order
  on public.banner_slides (is_active, sort_order, created_at);

drop trigger if exists trg_banner_slides_updated_at on public.banner_slides;
create trigger trg_banner_slides_updated_at
  before update on public.banner_slides
  for each row execute function public.v3_set_updated_at();

-- ---------------------------------------------------------
-- Datos iniciales: SOLO la primera vez que se crea la fila de configuración.
-- Conservan lo que la tienda muestra hoy (hardcodeado) para no cambiar el
-- sitio público hasta que el admin lo edite. Si el admin luego borra todos
-- los slides, re-ejecutar este script NO los vuelve a crear.
-- ---------------------------------------------------------
do $$
begin
  if not exists (select 1 from public.store_settings) then
    insert into public.store_settings (id, whatsapp_number, promo_text_1)
    values (1, '59169413321', 'Envío gratis en pedidos desde Bs 350');

    insert into public.banner_slides (title, subtitle, title_color, subtitle_color, sort_order)
    values (
      'Envíos a domicilio en toda la ciudad',
      'Coordina tu pedido directamente por WhatsApp, sin complicaciones.',
      '#FFFFFF', '#FFFFFF', 0
    );
  end if;
end $$;

-- ---------------------------------------------------------
-- RLS
-- ---------------------------------------------------------
alter table public.store_settings enable row level security;
alter table public.banner_slides  enable row level security;

-- store_settings: lectura pública (solo contiene datos públicos de la tienda),
-- escritura solo autenticados, sin DELETE (la fila es permanente).
drop policy if exists store_settings_select_public on public.store_settings;
create policy store_settings_select_public
  on public.store_settings for select
  to anon, authenticated
  using (true);

drop policy if exists store_settings_insert_auth on public.store_settings;
create policy store_settings_insert_auth
  on public.store_settings for insert
  to authenticated
  with check (id = 1);

drop policy if exists store_settings_update_auth on public.store_settings;
create policy store_settings_update_auth
  on public.store_settings for update
  to authenticated
  using (true) with check (id = 1);

-- banner_slides: el público solo ve slides ACTIVOS; el admin ve todos.
drop policy if exists banner_slides_select_public on public.banner_slides;
create policy banner_slides_select_public
  on public.banner_slides for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists banner_slides_select_admin on public.banner_slides;
create policy banner_slides_select_admin
  on public.banner_slides for select
  to authenticated
  using (true);

drop policy if exists banner_slides_insert_auth on public.banner_slides;
create policy banner_slides_insert_auth
  on public.banner_slides for insert
  to authenticated
  with check (true);

drop policy if exists banner_slides_update_auth on public.banner_slides;
create policy banner_slides_update_auth
  on public.banner_slides for update
  to authenticated
  using (true) with check (true);

drop policy if exists banner_slides_delete_auth on public.banner_slides;
create policy banner_slides_delete_auth
  on public.banner_slides for delete
  to authenticated
  using (true);

comment on table public.store_settings is
  'Configuración global (fila única id=1): tienda, ubicación, WhatsApp y PromoBar.';
comment on table public.banner_slides is
  'Slides del banner de la Home. Imágenes en el bucket product-images, carpeta banners/.';

commit;
