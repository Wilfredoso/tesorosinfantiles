// V7-M2 — Normaliza lo que devuelve la Graph API a filas de meta_source_items (funciones puras).
// No interpreta precios ni nombres: eso es la detección (M3). Aquí solo se guarda lo que vino.
import { createHash } from 'node:crypto'

// Campos pedidos a Meta (si Meta cambia algo, se ajusta aquí)
export const POST_FIELDS =
  'id,created_time,updated_time,message,permalink_url,full_picture,status_type,' +
  'attachments{type,media_type,description,target{id},media{image{src,width,height}},' +
  'subattachments.limit(50){type,media_type,description,target{id},media{image{src,width,height}}}}'

// V7-M4: también «images», «image_cdn_urls» y «additional_image_cdn_urls»: los catálogos creados
// automáticamente por Meta pueden tener ahí las fotos adicionales. Si la API rechazara alguno de esos
// campos, la lectura reintenta con CATALOG_FIELDS_BASIC (los de M2).
export const CATALOG_FIELDS = 'id,retailer_id,name,description,price,currency,availability,condition,image_url,additional_image_urls,images,image_cdn_urls,additional_image_cdn_urls,url'
// Solo los campos de imágenes (para «Actualizar fotos» de los relacionados)
export const CATALOG_IMAGE_FIELDS = 'id,image_url,additional_image_urls,images,image_cdn_urls,additional_image_cdn_urls'
export const CATALOG_IMAGE_FIELDS_BASIC = 'id,image_url,additional_image_urls'
export const CATALOG_FIELDS_BASIC = 'id,retailer_id,name,description,price,currency,availability,condition,image_url,additional_image_urls,url'

const MEDIA_TYPES = { photo: 'photo', image: 'photo', album: 'album', video: 'video', video_inline: 'video', video_autoplay: 'video', animated_image_video: 'video' }

function mediaFrom(att) {
  const kind = MEDIA_TYPES[String(att?.type || att?.media_type || '').toLowerCase()] || 'other'
  const img = att?.media?.image
  return {
    id: att?.target?.id ? String(att.target.id) : null,
    type: kind === 'album' ? 'photo' : kind,
    src: img?.src || null,
    width: Number(img?.width) || null,
    height: Number(img?.height) || null,
    ...(att?.description ? { description: String(att.description).slice(0, 500) } : {}),
  }
}

// Todas las fotos y vídeos de una publicación, en orden, sin duplicados (por id o por URL).
export function postMedia(post) {
  const out = []
  const seen = new Set()
  const push = (m) => {
    if (!m.src && !m.id) return
    const key = m.id || m.src
    if (seen.has(key)) return
    seen.add(key)
    out.push(m)
  }
  for (const att of post?.attachments?.data || []) {
    const subs = att?.subattachments?.data || []
    if (subs.length) subs.forEach((s) => push(mediaFrom(s)))
    else if (att?.media || att?.target) {
      const m = mediaFrom(att)
      if (m.type !== 'other' || m.src) push(m)
    }
  }
  if (!out.length && post?.full_picture) push({ id: null, type: 'photo', src: post.full_picture, width: null, height: null })
  return out
}

// Huella del contenido: cambia si cambia el texto o el conjunto/orden de fotos (no por URLs del CDN, que rotan).
export function contentHash({ message = '', mediaIds = [], extra = '' }) {
  return createHash('sha256').update(JSON.stringify([String(message ?? '').trim(), mediaIds, extra])).digest('hex')
}

export function normalizePost(post) {
  const media = postMedia(post)
  const message = typeof post?.message === 'string' ? post.message : ''
  return {
    external_id: String(post.id),
    permalink: post.permalink_url || null,
    message,
    created_time: post.created_time || null,
    updated_time: post.updated_time || post.created_time || null,
    media,
    extra: { status_type: post.status_type || null },
    content_hash: contentHash({ message, mediaIds: media.map((m) => m.id || 'sin-id') }),
  }
}

// Todas las imágenes de un producto del catálogo, sin repetir (la misma foto puede venir en varios campos).
// Las URL del CDN de Meta («*_cdn_urls», listas de { key, value }) solo se usan si no hay otras: caducan.
const urlKey = (u) => String(u).split('?')[0]
const cdnValues = (v) => (Array.isArray(v) ? v.flat(2) : []).map((x) => (typeof x === 'string' ? x : x?.value)).filter((x) => typeof x === 'string' && /^https?:\/\//.test(x))
export function catalogImages(p) {
  const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && /^https?:\/\//.test(x)) : [])
  const main = [p.image_url, ...strings(p.images), ...strings(p.additional_image_urls)].filter(Boolean)
  const all = main.length > 1 ? main : [...main, ...cdnValues(p.image_cdn_urls), ...cdnValues(p.additional_image_cdn_urls)]
  const seen = new Set()
  return all.filter((u) => !seen.has(urlKey(u)) && seen.add(urlKey(u))).slice(0, 20)
}
const shortHash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12)

export function normalizeCatalogProduct(p) {
  const images = catalogImages(p)
  const extra = {
    retailer_id: p.retailer_id ?? null,
    price: p.price ?? null, // texto de Meta tal cual (p. ej. «Bs120.00»); se interpreta en M3
    currency: p.currency ?? null,
    availability: p.availability ?? null,
    condition: p.condition ?? null,
    description: p.description ? String(p.description).slice(0, 5000) : null,
  }
  return {
    external_id: String(p.id),
    permalink: p.url || null,
    message: p.name ? String(p.name) : '',
    created_time: null,
    updated_time: null,
    // id estable por foto (no por posición): si Meta cambia el orden, las fotos elegidas no se confunden
    media: images.map((src) => ({ id: `${p.id}:${shortHash(urlKey(src))}`, type: 'photo', src, width: null, height: null })),
    extra,
    // Las URLs de imagen del catálogo son la identidad de la foto (no rotan como las del CDN de posts)
    content_hash: contentHash({ message: p.name, mediaIds: images.map(urlKey), extra: JSON.stringify([extra.price, extra.availability, extra.description]) }),
  }
}

// Compara el lote con lo guardado: qué es nuevo, qué cambió y qué sigue igual.
export function classifyBatch(rows, existing, { now, runId }) {
  const counts = { created: 0, updated: 0, unchanged: 0 }
  const out = rows.map((r) => {
    const old = existing.get(r.external_id)
    let lastChanged = now
    if (!old) counts.created++
    else if (old.content_hash !== r.content_hash) counts.updated++
    else {
      counts.unchanged++
      lastChanged = old.last_changed || now
    }
    return { ...r, status: 'active', first_seen: old?.first_seen || now, last_seen: now, last_changed: lastChanged, last_run_id: runId }
  })
  return { rows: out, counts }
}

// ---------------------------------------------------------------------------
// V7-M5 — Galería: fotos subidas de la página
// ---------------------------------------------------------------------------
export const PHOTO_FIELDS = 'id,created_time,updated_time,name,link,images'

export function normalizePhoto(p) {
  const best = [...(p.images || [])].sort((a, b) => (b.width || 0) - (a.width || 0))[0]
  const message = typeof p.name === 'string' ? p.name : ''
  return {
    external_id: String(p.id),
    permalink: p.link || null,
    message,
    created_time: p.created_time || null,
    updated_time: p.updated_time || p.created_time || null,
    media: best ? [{ id: String(p.id), type: 'photo', src: best.source, width: best.width || null, height: best.height || null }] : [],
    extra: {},
    content_hash: contentHash({ message, mediaIds: [String(p.id)] }),
  }
}

// Mezcla las fotos de un producto del catálogo leídas de nuevo; devuelve también de qué campo vino cada una
export function catalogImagesWithFields(p) {
  const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && /^https?:\/\//.test(x)) : [])
  const out = []
  const seen = new Set()
  const add = (u, field) => {
    if (u && !seen.has(urlKey(u))) {
      seen.add(urlKey(u))
      out.push({ src: u, field })
    }
  }
  add(p.image_url, 'image_url')
  strings(p.images).forEach((u) => add(u, 'images'))
  strings(p.additional_image_urls).forEach((u) => add(u, 'additional_image_urls'))
  cdnValues(p.image_cdn_urls).forEach((u) => add(u, 'image_cdn_urls'))
  cdnValues(p.additional_image_cdn_urls).forEach((u) => add(u, 'additional_image_cdn_urls'))
  return out.slice(0, 20)
}
export const catalogMediaId = (productId, src) => `${productId}:${shortHash(urlKey(src))}`
