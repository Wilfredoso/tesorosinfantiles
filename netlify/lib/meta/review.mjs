// V7-M4 — Revisión: estructura de cada publicación confirmada a mano y edición de cada producto propuesto con
// los MISMOS datos y reglas que el formulario de Productos de la tienda (sin crear productos: eso es M5).
import { randomUUID } from 'node:crypto'
import { HttpError } from './auth.mjs'

export const MAX_IMAGES = 7 // = MAX_PRODUCT_IMAGES del formulario de productos
export const CATALOG_DESC_MAX = 250 // = CATALOG_DESC_MAX de src/lib/productDetails.js (CHECK de la migración 032)
export const CONDITIONS = ['Nuevo', 'Usado'] // ofertas y promociones se configuran después en Productos
export const USED_DETAILS = ['usado', 'buen-estado', 'como-nuevo', 'estado-regular', 'con-detalles'] // = USED_DETAILS de src/lib/productDetails.js
export const STRUCTURES = ['multi', 'single', 'none']
const MAX_BULK = 2000
const iso = (ms) => new Date(ms).toISOString()
const isUuid = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

async function activeConnection(repo, cfg) {
  const c = await repo.getConnection(cfg.pageId)
  if (!c || c.status === 'disconnected') throw new HttpError(409, 'not_connected', 'Primero conecta la página en la pestaña Conexión')
  return c
}

// ---------------------------------------------------------------------------
// Estructura por publicación (varios / uno / sin productos)
// ---------------------------------------------------------------------------
export const structureFromCount = (n) => (n > 1 ? 'multi' : n === 1 ? 'single' : 'none')

export async function setStructures({ cfg, repo, user, items, now = Date.now() }) {
  const c = await activeConnection(repo, cfg)
  const list = (Array.isArray(items) ? items : []).filter((x) => isUuid(x?.id) && (x.value === null || STRUCTURES.includes(x.value)))
  if (!list.length) throw new HttpError(400, 'bad_request', 'No hay publicaciones para confirmar')
  if (list.length > MAX_BULK) throw new HttpError(400, 'too_many', `Máximo ${MAX_BULK} publicaciones por vez`)
  const prev = await repo.getStructures(list.map((x) => x.id), c.id) // Map id → { value, by, at }
  const groups = new Map()
  for (const x of list) if (prev.has(x.id)) groups.set(x.value, [...(groups.get(x.value) || []), x.id])
  for (const [value, ids] of groups) await repo.setStructure(ids, value, value ? user.email : null, value ? iso(now) : null)
  const changed = [...groups.values()].flat()
  if (changed.length) await repo.resetDetection(c.id, 'post', changed)
  return { changed: changed.length, previous: changed.map((id) => ({ id, value: prev.get(id)?.value ?? null })) }
}

// «Confirmar como están» todas las publicaciones de un filtro que aún no se confirmaron
export async function confirmStructuresByQuery({ cfg, repo, user, detected = 'any', q = '' }) {
  const c = await activeConnection(repo, cfg)
  if (!['any', 'many', '1', '0'].includes(detected)) throw new HttpError(400, 'bad_request', 'Filtro no válido')
  const rows = await repo.findUnconfirmedPosts(c.id, { detected, q: String(q ?? '').slice(0, 100) }, MAX_BULK + 1)
  if (rows.length > MAX_BULK) throw new HttpError(400, 'too_many', `El filtro abarca más de ${MAX_BULK} publicaciones: afínalo con la búsqueda`)
  if (!rows.length) return { changed: 0, previous: [] }
  return setStructures({ cfg, repo, user, items: rows.map((r) => ({ id: r.id, value: structureFromCount(r.candidate_count ?? 0) })) })
}

// ---------------------------------------------------------------------------
// Producto propuesto: validación (mismas reglas que ProductFormModal) y estado
// ---------------------------------------------------------------------------
const num = (v) => (v === '' || v === null || v === undefined ? null : Number(String(v).replace(',', '.')))

export function validateCandidateFields(input, { mediaIds = [], categoryIds = [] } = {}) {
  const f = input || {}
  const errors = {}
  const name = String(f.name ?? '').replace(/\s+/g, ' ').trim()
  if (!name) errors.name = 'Escribe el nombre del producto'
  else if (name.length > 200) errors.name = 'Máximo 200 caracteres'
  const description = String(f.description ?? '').trim()
  if (description.length > 5000) errors.description = 'Máximo 5000 caracteres'
  // V7 · FASE 5: «Desc. Catálogo PDF» (resumen de la ficha del PDF; no reemplaza a la descripción)
  const catalog_description = String(f.catalog_description ?? '').replace(/\r\n?/g, '\n').trim()
  if (catalog_description.length > CATALOG_DESC_MAX) errors.catalog_description = `Máximo ${CATALOG_DESC_MAX} caracteres`
  const price = num(f.price)
  if (price !== null && (!Number.isFinite(price) || price < 0 || price > 999999.99)) errors.price = 'Precio no válido'
  const category_id = f.category_id || null
  if (category_id && !categoryIds.includes(category_id)) errors.category_id = 'La categoría ya no existe'
  // V7-M5b (punto 2): el stock es obligatorio y admite 0
  const stockEmpty = f.stock === '' || f.stock === null || f.stock === undefined || String(f.stock).trim() === ''
  const stock = stockEmpty ? 0 : num(f.stock)
  if (stockEmpty) errors.stock = 'El stock es obligatorio (puede ser 0)'
  else if (!Number.isInteger(stock) || stock < 0 || stock > 99999) errors.stock = 'El stock debe ser un número entero desde 0'
  const dim = (v, key) => {
    const n = num(v)
    if (n === null) return null
    if (!Number.isFinite(n) || n <= 0 || n > 10000) errors[key] = 'Debe ser un número positivo (máx. 10000 cm)'
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
  }
  const width_cm = dim(f.width_cm, 'width_cm')
  const length_cm = dim(f.length_cm, 'length_cm')
  const variant = String(f.variant ?? '').trim()
  if (variant.length > 200) errors.variant = 'Máximo 200 caracteres'
  // V7 · FASE 1: edad mínima y máxima en meses (la máxima vacía = sin límite). Ya no se guardan grupos.
  const ageInt = (v) => (v === null || v === undefined || v === '' ? null : Number(v))
  const min_age_months = ageInt(f.min_age_months)
  let max_age_months = ageInt(f.max_age_months)
  if (min_age_months === null) {
    if (max_age_months !== null) errors.min_age_months = 'Indica primero la edad mínima'
    max_age_months = null
  } else if (!Number.isInteger(min_age_months) || min_age_months < 0 || min_age_months > 216) errors.min_age_months = 'La edad mínima debe estar entre 0 meses y 18 años'
  else if (max_age_months !== null && (!Number.isInteger(max_age_months) || max_age_months > 216)) errors.max_age_months = 'La edad máxima debe estar entre 0 meses y 18 años'
  else if (max_age_months !== null && max_age_months < min_age_months) errors.max_age_months = 'La edad mínima no puede superar la máxima'
  const condition = CONDITIONS.includes(f.condition) ? f.condition : null
  if (!condition) errors.condition = 'Elige Nuevo o Usado'
  const condition_detail = condition === 'Usado' ? (USED_DETAILS.includes(f.condition_detail) ? f.condition_detail : 'usado') : null
  const photo_ids = [...new Set(Array.isArray(f.photo_ids) ? f.photo_ids.filter((id) => mediaIds.includes(id)) : [])]
  if (photo_ids.length > MAX_IMAGES) errors.photo_ids = `Máximo ${MAX_IMAGES} imágenes por producto`
  const values = { name, description: description || null, catalog_description: catalog_description || null, description_emojis: f.description_emojis !== false, price, category_id, stock, width_cm, length_cm, variant: variant || null, min_age_months, max_age_months, condition, condition_detail, photo_ids: photo_ids.slice(0, MAX_IMAGES) }
  return { values, errors }
}

// Lista para importar = los obligatorios del formulario de Productos: nombre, categoría, precio y condición
export function reviewedStatus(v) {
  const issues = []
  if (!v.name) issues.push('sin_nombre')
  if (v.price === null || v.price === undefined) issues.push('sin_precio')
  if (!v.category_id) issues.push('sin_categoria')
  if (!v.photo_ids?.length) issues.push('sin_fotos') // aviso: las imágenes son opcionales
  const blocking = issues.filter((i) => i !== 'sin_fotos')
  return { status: blocking.length ? 'incomplete' : 'ready', issues }
}

export async function saveCandidate({ cfg, repo, user, id, fields, now = Date.now() }) {
  await activeConnection(repo, cfg)
  if (!isUuid(id)) throw new HttpError(400, 'bad_request', 'Producto no válido')
  const cand = await repo.getCandidate(id)
  if (!cand) throw new HttpError(404, 'not_found', 'El producto propuesto ya no existe')
  if (cand.status === 'imported' && cand.product_id) throw new HttpError(409, 'imported', 'Ya se importó: edítalo en Productos')
  const item = await repo.getSourceItem(cand.source_item_id)
  // Fotos válidas: las de la propia publicación / producto + las de la galería de la página («g:<id>»)
  const galleryRefs = (Array.isArray(fields?.photo_ids) ? fields.photo_ids : []).filter((x) => /^g:[0-9a-f-]{36}$/i.test(String(x)))
  const okGallery = galleryRefs.length ? await repo.galleryRefsExist(galleryRefs.map((x) => x.slice(2))) : new Set()
  const mediaIds = [...(item?.media || []).map((m) => m.id).filter(Boolean), ...galleryRefs.filter((x) => okGallery.has(x.slice(2)))]
  const { values, errors } = validateCandidateFields(fields, { mediaIds, categoryIds: await repo.categoryIds() })
  if (Object.keys(errors).length) throw new HttpError(422, 'invalid', 'Revisa los datos marcados', { errors })
  // V7 · FASE 5: sin la migración 032 (la fila no trae la columna) un resumen vacío no se envía
  if (!('catalog_description' in cand) && values.catalog_description === null) delete values.catalog_description
  const st = cand.status === 'discarded' ? { status: 'discarded', issues: reviewedStatus(values).issues } : reviewedStatus(values)
  return repo.updateCandidate(id, { ...values, ...st, suggested_photo_ids: [], reviewed_at: iso(now), reviewed_by: user.email, updated_at: iso(now) })
}

// Estado al volver de «Descartada»: el de su revisión, o el que dicen sus datos
export function restoredStatus(c) {
  return c.reviewed_at && !c.issues?.some((i) => ['confirmar_estructura', 'conteo_no_coincide', 'precio_compartido', 'varios_precios', 'lista_no_encontrada'].includes(i))
    ? reviewedStatus(c)
    : { status: c.price == null || !c.category_id ? 'incomplete' : 'ready' }
}

export async function discardCandidates({ cfg, repo, user, ids, discarded = true, now = Date.now() }) {
  await activeConnection(repo, cfg)
  const list = (Array.isArray(ids) ? ids : []).filter(isUuid)
  if (!list.length) throw new HttpError(400, 'bad_request', 'No hay productos')
  if (list.length > MAX_BULK) throw new HttpError(400, 'too_many', `Máximo ${MAX_BULK} por vez`)
  const rows = await repo.getCandidates(list)
  let changed = 0
  for (const c of rows) {
    if (c.status === 'imported' && c.product_id) continue
    const st = discarded ? { status: 'discarded', selected: false } : restoredStatus(c)
    // Se marca como revisado para que «Volver a detectar» no lo vuelva a crear. V7-M5b: un descarte o una
    // restauración normal quitan la marca de «duplicado».
    await repo.updateCandidate(c.id, { ...st, discard_reason: null, duplicate_of: null, reviewed_at: c.reviewed_at || iso(now), reviewed_by: c.reviewed_by || user.email, updated_at: iso(now) })
    changed++
  }
  return { changed }
}

// «Agregar producto» a una publicación (cuando la detección se saltó uno): ficha vacía, revisada a mano
export async function createCandidate({ cfg, repo, user, sourceItemId, now = Date.now() }) {
  const c = await activeConnection(repo, cfg)
  if (!isUuid(sourceItemId)) throw new HttpError(400, 'bad_request', 'Publicación no válida')
  const item = await repo.getSourceItem(sourceItemId)
  if (!item || item.connection_id !== c.id) throw new HttpError(404, 'not_found', 'La publicación no existe')
  const ordinal = (await repo.maxOrdinal(sourceItemId)) + 1
  const [row] = await repo.insertCandidates([
    {
      connection_id: c.id, source_item_id: item.id, source: item.source, ordinal, fingerprint: `manual-${randomUUID()}`, kind: 'single', origin: 'manual',
      name: null, description: null, price: null, age_groups: [], condition: 'Nuevo', stock: 0, photo_ids: [], suggested_photo_ids: [],
      confidence: {}, issues: ['sin_nombre', 'sin_precio', 'sin_categoria', 'sin_fotos'], status: 'incomplete', source_hash: item.content_hash,
      reviewed_at: iso(now), reviewed_by: user.email, created_at: iso(now), updated_at: iso(now),
    },
  ], { returning: true })
  return row
}
