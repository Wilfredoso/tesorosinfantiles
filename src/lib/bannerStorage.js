import { supabase } from './supabase.js'
import { MEDIA_EXT, validateMediaFile, probeVideo } from './media.js'

// Los medios del banner viven en el bucket existente (product-images) bajo banners/.
// Las políticas de storage ya cubren todo el bucket: no hacen falta políticas nuevas.
// Límites de tamaño y tipo: se validan aquí (el bucket no tiene límite propio).
const BUCKET = 'product-images'
const FOLDER = 'banners'

// Compatibilidad con V3 (solo imágenes)
export const BANNER_ACCEPT = ['image/jpeg', 'image/png', 'image/webp']
export const BANNER_MAX_BYTES = 5 * 1024 * 1024

// Valida, comprueba que el navegador pueda reproducir el vídeo y lo sube.
// Devuelve { kind: 'image' | 'gif' | 'video', url, path }.
export async function uploadBannerMedia(file) {
  const check = validateMediaFile(file)
  if (!check.ok) throw new Error(check.error)
  if (check.kind === 'video') {
    try {
      await probeVideo(file)
    } catch {
      throw new Error(
        check.mime === 'video/quicktime'
          ? 'Este navegador no puede reproducir este MOV. Conviértelo a MP4 (H.264) y vuelve a subirlo.'
          : 'No se pudo leer el vídeo. Prueba con un MP4 (H.264).'
      )
    }
  }
  const ext = MEDIA_EXT[check.mime]
  const path = `${FOLDER}/${Date.now()}-${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { cacheControl: '3600', upsert: false, contentType: check.mime })
  if (error) throw error
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path)
  return { kind: check.kind, path, url: data.publicUrl }
}

// V3: solo imágenes (se conserva el nombre por compatibilidad)
export async function uploadBannerImage(file) {
  const { url, path } = await uploadBannerMedia(file)
  return { path, url }
}

// Solo reconoce rutas dentro de banners/: jamás toca imágenes de productos.
export function bannerPathFromUrl(url) {
  if (!url) return null
  const marker = `/${BUCKET}/`
  const i = url.indexOf(marker)
  if (i === -1) return null
  const path = decodeURIComponent(url.slice(i + marker.length).split('?')[0])
  return path.startsWith(`${FOLDER}/`) ? path : null
}

// ¿Algo más usa este archivo? Se consulta TODO lo que puede apuntar a un medio:
//   - otros slides/Hero (imagen o vídeo; excludeSlideId = el slide que se está editando),
//   - el historial de versiones (snapshot de cada cambio),
//   - las plantillas.
// Es el ÚNICO punto que decide si un archivo puede borrarse: lo referenciado por versiones o
// plantillas se conserva siempre (así se podrá restaurar y reutilizar).
export async function isMediaReferenced(url, { excludeSlideId = null } = {}) {
  if (!url) return false
  const checks = []
  // Columnas directas del slide y la misma ruta dentro de las copias (versiones y plantillas)
  const paths = [
    { slide: 'image_url', snap: 'snapshot->>image_url' },
    { slide: 'video_url', snap: 'snapshot->>video_url' },
    { slide: 'design->title_image->>url', snap: 'snapshot->design->title_image->>url' }, // imagen del título (Fase 5)
  ]
  for (const { slide, snap } of paths) {
    checks.push(async () => {
      let q = supabase.from('banner_slides').select('id').eq(slide, url)
      if (excludeSlideId) q = q.neq('id', excludeSlideId)
      return q
    })
    for (const table of ['banner_slide_versions', 'hero_templates']) {
      checks.push(async () => supabase.from(table).select('id').eq(snap, url))
    }
  }
  const results = await Promise.all(checks.map((run) => run()))
  for (const { data, error } of results) {
    if (error) throw error // ante la duda no se borra (removeBannerMediaIfUnused conserva el archivo)
    if ((data || []).length > 0) return true
  }
  return false
}

// Limpieza "best effort" y SEGURA: no borra un archivo que otro registro todavía usa y, ante
// cualquier duda (error de red al comprobar), lo conserva. Devuelve true si lo borró.
export async function removeBannerMediaIfUnused(url, { excludeSlideId = null } = {}) {
  const path = bannerPathFromUrl(url)
  if (!path) return false
  try {
    if (await isMediaReferenced(url, { excludeSlideId })) return false
    await supabase.storage.from(BUCKET).remove([path])
    return true
  } catch (err) {
    console.warn('No se pudo eliminar el medio del banner (se conserva):', err)
    return false
  }
}

// Compatibilidad V3
export const removeBannerImage = (url) => removeBannerMediaIfUnused(url)
