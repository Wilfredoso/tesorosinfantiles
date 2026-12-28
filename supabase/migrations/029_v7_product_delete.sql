-- =========================================================================================
-- TESOROS INFANTILES ABBY — V7 · M5f: eliminar un producto con sus fotos y liberar las fotos quitadas
-- Idempotente y no destructiva: solo crea (o reemplaza) dos funciones. No modifica tablas ni datos.
--
-- Una foto (dirección pública) solo se puede borrar del Storage si:
--   * es un archivo propio: está en el bucket «product-images», carpeta «products/»;
--   * ningún producto la usa (columna products.images).
-- Para esas fotos también se borran, en la MISMA operación, sus registros de la importación de Facebook
-- (meta_images y, en cascada, meta_media_images): el medidor de espacio queda correcto y una futura
-- importación vuelve a copiar la foto desde Facebook, con el mismo nombre.
-- Las funciones devuelven las direcciones liberadas; el panel borra esos archivos del Storage.
-- =========================================================================================

-- Fotos de la lista que nadie usa ya (y que son archivos propios). Borra sus registros de Facebook.
create or replace function public.product_images_release(p_urls text[])
returns text[]
language plpgsql
security definer
set search_path = public
as $$
declare
  freed text[];
begin
  select coalesce(array_agg(distinct u), '{}') into freed
  from unnest(coalesce(p_urls, '{}')) as u
  where u is not null
    and u like '%/storage/v1/object/public/product-images/products/%'
    and not exists (select 1 from public.products p where p.images @> array[u]);

  if array_length(freed, 1) > 0 and to_regclass('public.meta_images') is not null then
    execute 'delete from public.meta_images where public_url = any($1)' using freed;
  end if;
  return freed;
end;
$$;

-- Fotos quitadas en «Editar producto» (o subidas y descartadas sin guardar).
create or replace function public.product_release_images(p_urls text[])
returns text[]
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Solo un administrador puede liberar fotos' using errcode = '42501';
  end if;
  return public.product_images_release(p_urls);
end;
$$;

-- Eliminar un producto; con p_with_images = true, también libera sus fotos que nadie más usa.
create or replace function public.product_delete(p_id uuid, p_with_images boolean default false)
returns text[]
language plpgsql
security definer
set search_path = public
as $$
declare
  imgs text[];
begin
  if auth.uid() is null then
    raise exception 'Solo un administrador puede eliminar productos' using errcode = '42501';
  end if;
  delete from public.products where id = p_id returning images into imgs;
  if not found then
    raise exception 'El producto no existe' using errcode = 'P0002';
  end if;
  if not coalesce(p_with_images, false) then
    return '{}';
  end if;
  return public.product_images_release(imgs);
end;
$$;

revoke all on function public.product_images_release(text[]) from public, anon, authenticated;
revoke all on function public.product_release_images(text[]) from public, anon;
revoke all on function public.product_delete(uuid, boolean) from public, anon;
grant execute on function public.product_release_images(text[]) to authenticated;
grant execute on function public.product_delete(uuid, boolean) to authenticated;
