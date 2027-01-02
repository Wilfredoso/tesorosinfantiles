// V7 · F9 — Fotos de categorías: quitar y borrar del Storage las que ya no se usan.
// Solo se borran archivos propios de la carpeta «categories/» del bucket y que ninguna otra categoría usa.
// Las fotos de productos, Hero, logo o direcciones externas nunca se tocan.
import { supabase } from './supabase.js'
import { PRODUCT_BUCKET } from './productImages.js'

const MARKER = `/storage/v1/object/public/${PRODUCT_BUCKET}/`

// Ruta dentro del bucket, solo para fotos de categorías («categories/…»); cualquier otra dirección → null.
export function categoryImagePath(url) {
  if (typeof url !== 'string') return null
  const i = url.indexOf(MARKER)
  if (i === -1) return null
  let path = url.slice(i + MARKER.length).split(/[?#]/)[0]
  try {
    path = decodeURIComponent(path)
  } catch {
    return null
  }
  if (!path.startsWith('categories/') || path.includes('..') || path.endsWith('/')) return null
  return path
}

export const isOwnCategoryImage = (url) => categoryImagePath(url) !== null

// Fotos que dejó de usar la categoría al guardar: la anterior (si cambió o se quitó) y las subidas en la
// ventana que no quedaron elegidas.
export function categoryImagesToRelease({ before = '', after = '', uploads = [] } = {}) {
  const keep = after || ''
  return [...new Set([before, ...uploads])].filter((u) => u && u !== keep && isOwnCategoryImage(u))
}

// Borra del Storage las fotos de la lista que ninguna otra categoría usa. Nunca lanza.
// Devuelve { removed, failed, kept }.
export async function releaseCategoryImages(urls, { exceptId = null, client = supabase } = {}) {
  const own = [...new Set((urls || []).filter(isOwnCategoryImage))]
  if (!own.length) return { removed: 0, failed: 0, kept: 0 }
  let used = new Set()
  try {
    let q = client.from('categories').select('id,image_url').in('image_url', own)
    if (exceptId) q = q.neq('id', exceptId)
    const { data, error } = await q
    if (error) return { removed: 0, failed: 0, kept: own.length }
    used = new Set((data || []).map((r) => r.image_url))
  } catch {
    return { removed: 0, failed: 0, kept: own.length }
  }
  const free = own.filter((u) => !used.has(u))
  const paths = free.map(categoryImagePath)
  if (!paths.length) return { removed: 0, failed: 0, kept: own.length }
  try {
    const { data, error } = await client.storage.from(PRODUCT_BUCKET).remove(paths)
    if (error) return { removed: 0, failed: paths.length, kept: own.length - free.length }
    const removed = Math.min((data || []).length, paths.length)
    return { removed, failed: paths.length - removed, kept: own.length - free.length }
  } catch {
    return { removed: 0, failed: paths.length, kept: own.length - free.length }
  }
}
