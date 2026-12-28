// V7-M5f: borrar del Storage las fotos de productos que ya nadie usa.
// La base de datos decide qué fotos se pueden borrar (migración 029): ningún producto las usa y son archivos
// propios. También borra sus registros de la importación de Facebook. Aquí solo se borran los archivos.
import { supabase } from './supabase.js'

export const PRODUCT_BUCKET = 'product-images'
const MARKER = `/storage/v1/object/public/${PRODUCT_BUCKET}/`

// Ruta dentro del bucket de una dirección pública, solo si es una foto de productos («products/…»).
// Cualquier otra dirección (otro sitio, banners, categorías, logo) devuelve null y jamás se borra.
export function productImagePath(url) {
  if (typeof url !== 'string') return null
  const i = url.indexOf(MARKER)
  if (i === -1) return null
  let path = url.slice(i + MARKER.length).split(/[?#]/)[0]
  try {
    path = decodeURIComponent(path)
  } catch {
    return null
  }
  if (!path.startsWith('products/') || path.includes('..') || path.endsWith('/')) return null
  return path
}

export const isOwnProductImage = (url) => productImagePath(url) !== null

// Fotos quitadas de la lista: las de antes (más las subidas ahora) que ya no están.
export function removedImages(before = [], after = []) {
  const keep = new Set(after)
  return [...new Set(before)].filter((u) => u && !keep.has(u))
}

// ¿Falta la migración 029?
export const isMissingFunction = (error) =>
  Boolean(error) && (error.code === 'PGRST202' || error.code === '42883' || /could not find the function|does not exist/i.test(error.message || ''))

// Borra del Storage los archivos de las direcciones liberadas. Devuelve { removed, failed }.
export async function removeProductFiles(urls, client = supabase) {
  const paths = [...new Set((urls || []).map(productImagePath).filter(Boolean))]
  if (!paths.length) return { removed: 0, failed: 0 }
  try {
    const { data, error } = await client.storage.from(PRODUCT_BUCKET).remove(paths)
    if (error) return { removed: 0, failed: paths.length }
    const removed = Math.min((data || []).length, paths.length)
    return { removed, failed: paths.length - removed }
  } catch {
    return { removed: 0, failed: paths.length }
  }
}

// Libera fotos que ya no se usan (quitadas en «Editar producto» o subidas y descartadas).
// Devuelve { removed, failed, kept, missing }; nunca lanza: si algo falla, los archivos se conservan.
export async function releaseProductImages(urls, client = supabase) {
  const own = [...new Set((urls || []).filter(isOwnProductImage))]
  if (!own.length) return { removed: 0, failed: 0, kept: 0, missing: false }
  const { data, error } = await client.rpc('product_release_images', { p_urls: own })
  if (error) return { removed: 0, failed: 0, kept: own.length, missing: isMissingFunction(error) }
  const freed = Array.isArray(data) ? data : []
  const res = await removeProductFiles(freed, client)
  return { ...res, kept: own.length - freed.length, missing: false }
}

// Elimina el producto. Con withImages, también sus fotos que ningún otro producto usa.
// Devuelve { ok, message?, removed, failed, kept, missing }.
export async function deleteProduct(product, withImages, client = supabase) {
  if (!withImages) {
    const { error } = await client.from('products').delete().eq('id', product.id)
    return error ? { ok: false, message: 'No se pudo eliminar el producto.' } : { ok: true, removed: 0, failed: 0, kept: 0 }
  }
  const { data, error } = await client.rpc('product_delete', { p_id: product.id, p_with_images: true })
  if (error) {
    if (isMissingFunction(error)) {
      return { ok: false, missing: true, message: 'Falta ejecutar la migración 029_v7_product_delete.sql en Supabase. Mientras tanto puedes usar «Eliminar solo el producto».' }
    }
    return { ok: false, message: 'No se pudo eliminar el producto.' }
  }
  const freed = Array.isArray(data) ? data : []
  const own = new Set((product.images || []).filter(isOwnProductImage))
  const res = await removeProductFiles(freed, client)
  return { ok: true, ...res, kept: Math.max(own.size - freed.length, 0) }
}

// Otros productos que usan alguna de estas fotos: { url → [nombres] }.
export async function sharedImageOwners(product, client = supabase) {
  const urls = (product.images || []).filter(Boolean)
  if (!urls.length) return {}
  const { data, error } = await client.from('products').select('id,name,images').overlaps('images', urls).neq('id', product.id)
  if (error) return {}
  const out = {}
  for (const p of data || []) for (const u of p.images || []) if (urls.includes(u)) (out[u] ||= []).push(p.name)
  return out
}
