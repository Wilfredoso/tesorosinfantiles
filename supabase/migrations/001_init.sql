-- =========================================================
-- TESOROS INFANTILES — Migración inicial de Supabase
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query
-- =========================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------
-- Tabla: categories
-- ---------------------------------------------------------
create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  image_url text,
  description text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------
-- Tabla: products
-- ---------------------------------------------------------
create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  price numeric(10, 2) not null check (price >= 0),
  category_id uuid references categories(id) on delete set null,
  images text[] default '{}',
  variant text,
  stock integer not null default 0 check (stock >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_products_category on products(category_id);
create index if not exists idx_products_active on products(is_active);

-- ---------------------------------------------------------
-- Tabla: orders (respaldo automático del formulario de pedido)
-- ---------------------------------------------------------
create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  phone text not null,
  address text not null,
  city text not null,
  delivery_method text not null,
  notes text,
  items jsonb not null default '[]',
  total numeric(10, 2) not null default 0,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------
alter table categories enable row level security;
alter table products enable row level security;
alter table orders enable row level security;

-- categories: lectura pública, escritura solo autenticados
create policy "categories_select_public"
  on categories for select
  using (true);

create policy "categories_insert_auth"
  on categories for insert
  to authenticated
  with check (true);

create policy "categories_update_auth"
  on categories for update
  to authenticated
  using (true)
  with check (true);

create policy "categories_delete_auth"
  on categories for delete
  to authenticated
  using (true);

-- products: lectura pública, escritura solo autenticados
create policy "products_select_public"
  on products for select
  using (true);

create policy "products_insert_auth"
  on products for insert
  to authenticated
  with check (true);

create policy "products_update_auth"
  on products for update
  to authenticated
  using (true)
  with check (true);

create policy "products_delete_auth"
  on products for delete
  to authenticated
  using (true);

-- orders: insert público (formulario sin login), select solo autenticados
create policy "orders_insert_public"
  on orders for insert
  to anon, authenticated
  with check (true);

create policy "orders_select_auth"
  on orders for select
  to authenticated
  using (true);

-- ---------------------------------------------------------
-- Categorías iniciales (opcional, puedes editarlas desde el admin)
-- ---------------------------------------------------------
insert into categories (name, description) values
  ('Juguetes', 'Juguetes para todas las edades'),
  ('Libros', 'Libros infantiles y de cuentos'),
  ('Material Escolar', 'Útiles y material para el colegio'),
  ('Aprendizaje y Desarrollo', 'Recursos educativos y de estimulación temprana')
on conflict do nothing;
