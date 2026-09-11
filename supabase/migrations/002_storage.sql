-- =========================================================
-- TESOROS INFANTILES — Configuración de Storage
-- Ejecutar DESPUÉS de crear el bucket "product-images"
-- desde Supabase Dashboard > Storage > New bucket (público)
-- =========================================================

-- Lectura pública de las imágenes
create policy "product_images_select_public"
  on storage.objects for select
  using (bucket_id = 'product-images');

-- Solo usuarios autenticados pueden subir/editar/borrar imágenes
create policy "product_images_insert_auth"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'product-images');

create policy "product_images_update_auth"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'product-images');

create policy "product_images_delete_auth"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'product-images');
