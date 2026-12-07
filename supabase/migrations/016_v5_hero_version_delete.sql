-- =========================================================
-- TESOROS INFANTILES — V5 / 016: Eliminar UNA versión del historial del Editor Hero (Entrega V5-5)
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query  (después de 015)
--
-- IDEMPOTENTE y NO DESTRUCTIVO por sí misma: solo crea/reemplaza una función. No borra datos al
-- ejecutarse; las versiones se borran únicamente cuando un administrador lo pide desde el Historial.
--
-- admin_delete_hero_version(p_version_id):
--   · Solo usuarios autenticados (administradores), igual que admin_delete_cancelled_order (006).
--   · Borra EXACTAMENTE una fila de banner_slide_versions. Nunca toca banner_slides (el Hero/Slide
--     principal) ni las demás versiones.
--   · No permite borrar la versión MÁS RECIENTE de un Hero/Slide que todavía existe: es su estado
--     actual y, además, el disparador numera las versiones con max(version_no)+1, así que borrarla
--     haría que el próximo cambio reutilizara su número. Las versiones de elementos ya eliminados
--     (slide_id nulo) se pueden borrar todas.
--   · La tabla sigue sin política DELETE: el único camino es esta función.
-- =========================================================

begin;

create or replace function public.admin_delete_hero_version(p_version_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v       public.banner_slide_versions%rowtype;
  v_last  integer;
begin
  if auth.uid() is null then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  select * into v from public.banner_slide_versions where id = p_version_id for update;
  if not found then
    raise exception 'Versión no encontrada' using errcode = 'P0002';
  end if;

  if v.slide_id is not null then
    -- Bloquea las versiones de ese elemento para que no aparezca una nueva mientras se decide
    perform 1 from public.banner_slides where id = v.slide_id for update;
    select max(version_no) into v_last from public.banner_slide_versions where slide_id = v.slide_id;
    if v.version_no = v_last then
      raise exception 'La versión más reciente es el estado actual y no se puede eliminar' using errcode = '22023';
    end if;
  end if;

  delete from public.banner_slide_versions where id = p_version_id;

  return jsonb_build_object('version_id', p_version_id, 'slide_id', v.slide_id, 'version_no', v.version_no, 'deleted', true);
end;
$$;

revoke all on function public.admin_delete_hero_version(uuid) from public, anon;
grant execute on function public.admin_delete_hero_version(uuid) to authenticated;

comment on function public.admin_delete_hero_version(uuid) is
  'V5-5: elimina una sola versión del historial (no la más reciente de un elemento existente). Solo administradores.';

notify pgrst, 'reload schema';

commit;
