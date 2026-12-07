-- Prueba SQL de la migración 018 (PostgreSQL local con stubs de auth; NO ejecutar en producción: borra public.orders)
\set ON_ERROR_STOP 0
\i /tmp/018_v6_dashboard_stats.sql
\i /tmp/018_v6_dashboard_stats.sql
set session_replication_role = replica;  -- datos de prueba: sin el trigger de inserción
delete from public.orders;
insert into public.orders (customer_name, phone, address, city, delivery_method, status, created_at, total, items) values
 ('o1','70000000','x','x','x','ACCEPTED','2026-11-10 10:00-04',100,'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","name":"Producto A","quantity":2},{"product_id":"bbbbbbbb-0000-4000-8000-000000000002","name":"Producto B","quantity":1}]'),
 ('o2','70000000','x','x','x','ACCEPTED','2026-11-10 23:30-04',60,'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","name":"Producto A (nuevo nombre)","quantity":3}]'),
 ('o3','70000000','x','x','x','PENDING','2026-11-12 10:00-04',500,'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","quantity":10}]'),
 ('o4','70000000','x','x','x','CANCELLED','2026-11-13 10:00-04',500,'[{"product_id":"bbbbbbbb-0000-4000-8000-000000000002","quantity":7}]'),
 ('o5','70000000','x','x','x','ACCEPTED','2026-11-14 10:00-04',50,'[{"name":"Viejo sin id","quantity":4},{"product_id":"cccccccc-0000-4000-8000-000000000003","name":"Producto C","quantity":1}]'),
 ('o6','70000000','x','x','x','ACCEPTED','2026-11-09 10:00-04',40,'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","quantity":5}]'),
 ('o7','70000000','x','x','x','ACCEPTED','2026-11-02 10:00-04',10,'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","quantity":1}]'),
 ('o8','70000000','x','x','x','ACCEPTED','2026-11-16 23:59:59-04',30,'[{"product_id":"bbbbbbbb-0000-4000-8000-000000000002","name":"Producto B","quantity":2}]'),
 ('o9','70000000','x','x','x','ACCEPTED','2026-11-17 00:00:00-04',99,'[{"product_id":"bbbbbbbb-0000-4000-8000-000000000002","quantity":9}]'),
 ('o10','70000000','x','x','x','ACCEPTED','2026-11-15 10:00-04',0,'[]'),
 ('o11','70000000','x','x','x','ACCEPTED','2026-11-11 10:00-04',0,'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","quantity":"abc"},{"product_id":"no-uuid","quantity":0}]');
set session_replication_role = origin;
grant select on public.orders to authenticated;
-- 1) sin sesión
select public.admin_dashboard_sales('2026-11-10 00:00-04','2026-11-17 00:00-04','day');
-- 2) anon sin permiso
select 'anon puede ejecutar' t, has_function_privilege('anon','public.admin_dashboard_sales(timestamptz,timestamptz,text,integer)','execute');
set role anon;
select public.admin_dashboard_sales('2026-11-10 00:00-04','2026-11-17 00:00-04','day');
reset role;
-- 3) autenticado
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111', false);
\o /tmp/r_day.json
select public.admin_dashboard_sales('2026-11-10 00:00-04','2026-11-17 00:00-04','day')::text;
\o /tmp/r_week.json
select public.admin_dashboard_sales('2026-11-10 00:00-04','2026-11-17 00:00-04','week')::text;
\o /tmp/r_all.json
select public.admin_dashboard_sales(null,'2026-12-01 00:00-04','month')::text;
\o
select public.admin_dashboard_sales('2026-11-10 00:00-04','2026-11-17 00:00-04','year');
select public.admin_dashboard_sales('2026-11-17 00:00-04','2026-11-10 00:00-04','day');
reset role;
-- 4) RLS: un rol autenticado sin política de lectura no ve pedidos (INVOKER)
create role sinpolitica; grant usage on schema public, auth to sinpolitica; grant execute on function auth.uid() to sinpolitica; grant execute on function public.admin_dashboard_sales(timestamptz,timestamptz,text,integer) to sinpolitica; grant select on public.orders to sinpolitica;
set role sinpolitica;
select 'rol sin política RLS: orders' t, (public.admin_dashboard_sales(null,'2026-12-01 00:00-04','month')->>'orders');
reset role;
select 'filas intactas' t, count(*) from public.orders;
