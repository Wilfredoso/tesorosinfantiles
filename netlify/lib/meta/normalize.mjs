// V7-M2 — Normaliza lo que devuelve la Graph API a filas de meta_source_items (funciones puras).
// No interpreta precios ni nombres: eso es la detección (M3). Aquí solo se guarda lo que vino.
import { createHash } from 'node:crypto'

// Campos pedidos a Meta (si Meta cambia algo, se ajusta aquí)
export const POST_FIELDS =
  'id,created_time,updated_time,message,permalink_url,full_picture,status_type,' +
  'attachments{type,media_type,description,target{id},media{image{src,width,height}},' +
  'subattachments.limit(50){type,media_type,description,target{id},media{image{src,width,height}}}}'

export const CATALOG_FIELDS = 'id,retailer_id,name,description,price,currency,availability,condition,image_url,additional_image_urls,url'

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

export function normalizeCatalogProduct(p) {
  const images = [p.image_url, ...(Array.isArray(p.additional_image_urls) ? p.additional_image_urls : [])].filter(Boolean)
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
    media: images.map((src, i) => ({ id: `${p.id}:${i}`, type: 'photo', src, width: null, height: null })),
    extra,
    // Las URLs de imagen del catálogo son la identidad de la foto (no rotan como las del CDN de posts)
    content_hash: contentHash({ message: p.name, mediaIds: images.map((u) => String(u).split('?')[0]), extra: JSON.stringify([extra.price, extra.availability, extra.description]) }),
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
