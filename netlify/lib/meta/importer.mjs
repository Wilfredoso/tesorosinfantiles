// V7-M5 — Importación de fichas revisadas como productos BORRADOR (inactivos) de la tienda.
//   · Solo se copian al Storage las imágenes ELEGIDAS en la ficha (máx. 7), al importar. Nada más se copia:
//     ni las 724 fotos de la galería ni las demás fotos de una publicación.
//   · La misma foto (mismo SHA-256) se guarda una vez y se reutiliza; una foto ya copiada no se vuelve a bajar.
//   · El producto se crea con meta_import_candidate (transaccional): repetir no duplica.
// También: «Actualizar fotos» de los productos relacionados del catálogo, selección para importar y
// enlace de Marketplace agregado a mano.
import { stripEmojis } from '../../../src/lib/emojis.js'
import { decryptSecret, parseTokenKey } from './crypto.mjs'
import { HttpError } from './auth.mjs'
import { MetaGraphError } from './graph.mjs'
import { downloadImage, probeImage, ImageError, isAllowedImageUrl } from './images.mjs'
import { CATALOG_IMAGE_FIELDS, CATALOG_IMAGE_FIELDS_BASIC, catalogImagesWithFields, catalogMediaId } from './normalize.mjs'

export const IMPORT_BUDGET_MS = 4500
export const MAX_IMAGES = 7
const iso = (ms) => new Date(ms).toISOString()
const isUuid = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
export const isGalleryRef = (id) => typeof id === 'string' && /^g:[0-9a-f-]{36}$/i.test(id)

async function activeConnection(repo, cfg) {
  const c = await repo.getConnection(cfg.pageId)
  if (!c || c.status === 'disconnected') throw new HttpError(409, 'not_connected', 'Primero conecta la página en la pestaña Conexión')
  if (c.status === 'reconnect') throw new HttpError(409, 'reconnect', 'Facebook pide volver a conectar la página (pestaña Conexión)')
  return c
}

async function tokensFor(repo, cfg, c) {
  const s = await repo.getSecrets(c.id)
  const key = parseTokenKey(cfg.tokenKey)
  return {
    page: s?.page_token ? decryptSecret(s.page_token, key, `page-token:${c.page_id}`) : null,
    user: s?.user_token ? decryptSecret(s.user_token, key, `user-token:${c.page_id}`) : null,
  }
}

// Hace tareas con un máximo de N a la vez
async function pool(items, n, fn) {
  const out = new Array(items.length)
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++
      out[k] = await fn(items[k], k)
    }
  }))
  return out
}

// ---------------------------------------------------------------------------
// Imágenes de una ficha → URL públicas del Storage (en el orden elegido)
// ---------------------------------------------------------------------------
async function resolvePhoto({ ref, item, galleryById, graph, tokens }) {
  // Devuelve { key: [itemId, mediaId], src, refresh() } para cada imagen elegida
  if (isGalleryRef(ref)) {
    const g = galleryById.get(ref.slice(2))
    if (!g) return null
    const m = g.media?.[0]
    return { key: [g.id, m?.id || g.external_id], src: m?.src, refresh: () => graph.photoImages(g.external_id, tokens.page).then((x) => x?.src) }
  }
  const m = (item.media || []).find((x) => x.id === ref)
  if (!m) return null
  if (item.source === 'catalog') {
    const productId = item.external_id
    return {
      key: [item.id, m.id],
      src: m.src,
      refresh: async () => {
        const p = await graph.product(productId, tokens.user, CATALOG_IMAGE_FIELDS).catch((e) => (e instanceof MetaGraphError && e.code === 100 ? graph.product(productId, tokens.user, CATALOG_IMAGE_FIELDS_BASIC) : Promise.reject(e)))
        return catalogImagesWithFields(p).find((x) => catalogMediaId(productId, x.src) === m.id)?.src
      },
    }
  }
  return { key: [item.id, m.id], src: m.src, refresh: () => graph.photoImages(m.id, tokens.page).then((x) => x?.src) }
}

// V7-M5b (punto 3): el archivo lleva el nombre del producto y su número de foto: «El Viejo Mc Donald Tiene una Granja01.jpg».
// Supabase Storage no acepta tildes ni «ñ» en los nombres: se escriben sin ellas («Fabulas», «Munecos»).
export function productFileName(name, n, ext, copy = 1) {
  const base =
    String(name ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9 \-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80)
      .trim() || 'Producto'
  return `${base}${String(n).padStart(2, '0')}${copy > 1 ? ` (${copy})` : ''}.${ext}`
}
const MAX_NAME_TRIES = 20

// V7-M5f: «verify» siempre activo al importar: una foto puede haberse borrado del Storage al eliminar un producto
// «con sus fotos» o al quitarla en «Editar producto». Si falta el archivo, se vuelve a subir con el mismo nombre.
async function storeImage({ repo, fetchImpl, photo, name = '', index = 0, verify = false }) {
  const [itemId, mediaId] = photo.key
  const cached = await repo.getMediaImage(itemId, mediaId)
  // V7-M5e: al volver a importar un producto eliminado se reutilizan las mismas imágenes (no se duplican). Solo si el
  // archivo ya no está en el Storage (borrado a mano) se vuelve a subir, con el MISMO nombre.
  if (cached && (!verify || !repo.storageHas || (await repo.storageHas(cached.storage_path)))) return { url: cached.public_url, reused: true }
  let img = null
  try {
    if (!photo.src) throw new ImageError('expired', 'Sin dirección')
    img = await downloadImage(photo.src, { fetchImpl })
  } catch (e) {
    if (!(e instanceof ImageError) || !['expired', 'http', 'not_image'].includes(e.code)) throw e
    const fresh = await photo.refresh().catch(() => null) // la dirección de Meta caducó: se pide la vigente
    if (!fresh || fresh === photo.src) throw e
    img = await downloadImage(fresh, { fetchImpl })
  }
  let row = await repo.getImage(img.sha256) // la misma foto ya copiada (con el nombre del primer producto que la usó)
  if (row && verify && repo.storageHas && !(await repo.storageHas(row.storage_path))) {
    await repo.reuploadImage(row.storage_path, img.buf, img.mime)
  }
  if (!row) {
    let path = null
    for (let copy = 1; copy <= MAX_NAME_TRIES && !path; copy++) {
      const p = `products/meta/${productFileName(name, index + 1, img.ext, copy)}`
      if (await repo.uploadImage(p, img.buf, img.mime)) path = p
    }
    if (!path) {
      path = `products/meta/${img.sha256}.${img.ext}` // 20 productos con el mismo nombre: nombre único de respaldo
      await repo.uploadImage(path, img.buf, img.mime)
    }
    row = await repo.insertImage({ sha256: img.sha256, storage_path: path, public_url: repo.publicUrl(path), mime: img.mime, bytes: img.bytes, width: img.width || null, height: img.height || null })
  }
  await repo.linkMediaImage(itemId, mediaId, img.sha256)
  return { url: row.public_url, reused: false, bytes: img.bytes }
}

async function importOne({ cfg, repo, graph, user, tokens, id, fetchImpl }) {
  const cand = await repo.getCandidate(id)
  if (!cand) return { id, ok: false, error: 'La ficha ya no existe' }
  if (cand.status === 'imported' && cand.product_id) return { id, ok: true, already: true, productId: cand.product_id }
  if (cand.status !== 'ready' && !(cand.status === 'imported' && !cand.product_id)) return { id, ok: false, error: 'La ficha no está lista (falta nombre, categoría o precio)' }
  const item = await repo.getSourceItem(cand.source_item_id)
  const refs = (cand.photo_ids || []).slice(0, MAX_IMAGES)
  const galleryIds = refs.filter(isGalleryRef).map((r) => r.slice(2))
  const galleryById = new Map((galleryIds.length ? await repo.getGalleryItems(galleryIds) : []).map((g) => [g.id, g]))
  const photos = await Promise.all(refs.map((ref) => resolvePhoto({ ref, item, galleryById, graph, tokens })))
  const warnings = []
  const stored = await pool(photos, 3, async (p, i) => {
    if (!p) {
      warnings.push(`Imagen ${i + 1}: ya no está en la publicación`)
      return null
    }
    try {
      return await storeImage({ repo, fetchImpl, photo: p, name: cand.name, index: i, verify: true })
    } catch (e) {
      warnings.push(`Imagen ${i + 1}: ${e instanceof ImageError ? e.message : 'no se pudo copiar'}`)
      return null
    }
  })
  const urls = [...new Set(stored.filter(Boolean).map((s) => s.url))]
  try {
    // V7-M5d: si la ficha pide «Sin emojis», se envía la descripción sin emojis (mismos saltos de línea)
    const r = await repo.importCandidate(cand.id, urls, user.email, cand.description_emojis === false ? stripEmojis(cand.description) : null)
    if (warnings.length) await repo.updateCandidate(cand.id, { import_error: warnings.join(' · ').slice(0, 500) })
    return { id, ok: true, already: !!r.already, productId: r.product_id, images: urls.length, warnings, bytes: stored.reduce((n, s) => n + (s?.bytes || 0), 0) }
  } catch (e) {
    const msg = /candidate_incomplete|candidate_not_ready/.test(e.message) ? 'La ficha no está lista (falta nombre, categoría o precio)' : 'No se pudo crear el producto'
    await repo.updateCandidate(cand.id, { import_error: msg, updated_at: iso(Date.now()) })
    return { id, ok: false, error: msg }
  }
}

// Importa las fichas indicadas, una tras otra, hasta ~4,5 s; las que no alcanzan vuelven en «remaining».
export async function importCandidates({ cfg, repo, graph, user, ids, clock = Date.now, fetchImpl = globalThis.fetch }) {
  const c = await activeConnection(repo, cfg)
  const list = [...new Set((Array.isArray(ids) ? ids : []).filter(isUuid))]
  if (!list.length) throw new HttpError(400, 'bad_request', 'No hay fichas para importar')
  if (list.length > 2000) throw new HttpError(400, 'too_many', 'Máximo 2000 fichas por vez')
  const tokens = await tokensFor(repo, cfg, c)
  const t0 = clock()
  const results = []
  let i = 0
  while (i < list.length && (i === 0 || clock() - t0 < IMPORT_BUDGET_MS)) {
    results.push(await importOne({ cfg, repo, graph, user, tokens, id: list[i], fetchImpl }))
    i++
  }
  return { results, remaining: list.slice(i) }
}

// ---------------------------------------------------------------------------
// «Actualizar fotos» de los productos RELACIONADOS del catálogo (punto 4): se vuelven a pedir todas las fotos de
// cada producto, se quitan las rotas y se informa de qué campo de Meta vino cada una. No copia nada al Storage.
// ---------------------------------------------------------------------------
export const PHOTOS_BATCH = 10

export async function refreshCatalogPhotos({ cfg, repo, graph, after = null, fetchImpl = globalThis.fetch, now = Date.now() }) {
  const c = await activeConnection(repo, cfg)
  const tokens = await tokensFor(repo, cfg, c)
  if (!tokens.user) throw new HttpError(409, 'reconnect', 'Falta el acceso al catálogo: vuelve a conectar la página')
  const items = await repo.relevantCatalogItems(c.id, after, PHOTOS_BATCH)
  const sum = { processed: 0, photos: 0, broken: 0, external: 0, onlyOne: 0, fields: {} }
  await pool(items, 3, async (it) => {
    let p
    try {
      p = await graph.product(it.external_id, tokens.user, CATALOG_IMAGE_FIELDS)
    } catch (e) {
      if (!(e instanceof MetaGraphError) || e.code !== 100) throw e
      p = await graph.product(it.external_id, tokens.user, CATALOG_IMAGE_FIELDS_BASIC)
    }
    const found = catalogImagesWithFields(p)
    const checked = await pool(found, 4, async (x) => ({ ...x, state: await probeImage(x.src, { fetchImpl }) }))
    const keep = checked.filter((x) => x.state !== 'broken')
    const media = keep.map((x) => ({ id: catalogMediaId(it.external_id, x.src), type: 'photo', src: x.src, width: null, height: null, field: x.field, ...(x.state === 'external' ? { external: true } : {}) }))
    const changed = JSON.stringify(media.map((m) => m.id)) !== JSON.stringify((it.media || []).map((m) => m.id))
    await repo.updateItemPhotos(it.id, { media, extra: { ...(it.extra || {}), photos_checked_at: iso(now), photos_broken: checked.length - keep.length } }, changed)
    sum.processed++
    sum.photos += keep.length
    sum.broken += checked.length - keep.length
    sum.external += keep.filter((x) => x.state === 'external').length
    if (keep.length <= 1) sum.onlyOne++
    keep.forEach((x) => (sum.fields[x.field] = (sum.fields[x.field] || 0) + 1))
  })
  const next = items.length ? items[items.length - 1].id : null
  return { ...sum, next, done: items.length < PHOTOS_BATCH }
}

// ---------------------------------------------------------------------------
// Selección para importar (se conserva entre páginas y sesiones)
// ---------------------------------------------------------------------------
export async function setSelection({ cfg, repo, ids, selected, now = Date.now() }) {
  await activeConnection(repo, cfg)
  const list = (Array.isArray(ids) ? ids : []).filter(isUuid)
  if (!list.length) throw new HttpError(400, 'bad_request', 'No hay fichas')
  if (list.length > 2000) throw new HttpError(400, 'too_many', 'Máximo 2000 por vez')
  return { changed: await repo.setSelected(list, !!selected, selected ? iso(now) : null) }
}

export async function selectByQuery({ cfg, repo, source = 'all', reviewed = 'all', q = '', selected = true, now = Date.now() }) {
  await activeConnection(repo, cfg)
  if (!['all', 'post', 'catalog'].includes(source) || !['all', 'yes', 'no'].includes(reviewed)) throw new HttpError(400, 'bad_request', 'Filtro no válido')
  const ids = await repo.findReadyCandidateIds({ source, reviewed, q: String(q ?? '').slice(0, 100) }, 2001)
  if (ids.length > 2000) throw new HttpError(400, 'too_many', 'El filtro abarca más de 2000 fichas: afínalo con la búsqueda')
  return { changed: ids.length ? await repo.setSelected(ids, !!selected, selected ? iso(now) : null) : 0 }
}

// ---------------------------------------------------------------------------
// Enlace de Marketplace (lo agrega la propietaria: Meta no lo entrega por la API)
// ---------------------------------------------------------------------------
export function normalizeMarketplaceUrl(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return null
  let u
  try {
    u = new URL(s)
  } catch {
    return undefined
  }
  const m = /^\/marketplace\/item\/(\d{5,25})\/?$/.exec(u.pathname)
  if (u.protocol !== 'https:' || !/^(www\.|web\.|m\.)?facebook\.com$/i.test(u.hostname) || !m) return undefined
  return `https://www.facebook.com/marketplace/item/${m[1]}/`
}

export async function setMarketplaceUrl({ cfg, repo, itemId, url }) {
  const c = await activeConnection(repo, cfg)
  if (!isUuid(itemId)) throw new HttpError(400, 'bad_request', 'Producto no válido')
  const clean = normalizeMarketplaceUrl(url)
  if (clean === undefined) throw new HttpError(422, 'invalid', 'Pega el enlace de la publicación de Marketplace (facebook.com/marketplace/item/…)')
  const item = await repo.getSourceItem(itemId)
  if (!item || item.connection_id !== c.id) throw new HttpError(404, 'not_found', 'El producto no existe')
  await repo.setMarketplaceUrl(itemId, clean)
  return { marketplace_url: clean }
}

// V7-M5c (punto 4): enlace «Ver en Facebook» puesto a mano en un producto del catálogo.
// Acepta el enlace de una publicación o foto de facebook.com (no Marketplace); quita lo que sobra de la dirección.
const KEEP_QUERY = { '/permalink.php': ['story_fbid', 'id'], '/story.php': ['story_fbid', 'id'], '/photo.php': ['fbid', 'set'], '/photo': ['fbid', 'set'], '/photo/': ['fbid', 'set'] }
export function normalizePostUrl(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return null
  let u
  try {
    u = new URL(s)
  } catch {
    return undefined
  }
  if (u.protocol !== 'https:' || !/^(www\.|web\.|m\.)?facebook\.com$/i.test(u.hostname) || u.username || u.password) return undefined
  if (u.pathname === '/' || /^\/marketplace\//i.test(u.pathname) || /\s/.test(u.pathname)) return undefined
  const keep = KEEP_QUERY[u.pathname] || []
  const q = new URLSearchParams()
  keep.forEach((k) => u.searchParams.get(k) && q.set(k, u.searchParams.get(k)))
  const out = `https://www.facebook.com${u.pathname}${q.toString() ? `?${q}` : ''}`
  return out.length <= 500 ? out : undefined
}

export async function setPostUrl({ cfg, repo, itemId, url }) {
  const c = await activeConnection(repo, cfg)
  if (!isUuid(itemId)) throw new HttpError(400, 'bad_request', 'Producto no válido')
  const clean = normalizePostUrl(url)
  if (clean === undefined) throw new HttpError(422, 'invalid', 'Pega el enlace de la publicación de Facebook (facebook.com/…)')
  const item = await repo.getSourceItem(itemId)
  if (!item || item.connection_id !== c.id) throw new HttpError(404, 'not_found', 'El producto no existe')
  await repo.setPostUrl(itemId, clean)
  return { post_url: clean }
}

export { isAllowedImageUrl }
