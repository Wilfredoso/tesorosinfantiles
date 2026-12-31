// URL pública del sitio. Se usa en los mensajes de WhatsApp: el destinatario no puede abrir
// "localhost", así que el enlace del producto siempre apunta al dominio público.
// Configurable con VITE_SITE_URL (sin barra final); por defecto, el dominio de la tienda.
export const DEFAULT_SITE_URL = 'https://tesorosinfantiles.netlify.app'

export function getSiteUrl() {
  const fromEnv = (import.meta.env?.VITE_SITE_URL || '').trim().replace(/\/+$/, '')
  return fromEnv || DEFAULT_SITE_URL
}

// Página pública del producto (NO el archivo de imagen): es la que lleva Open Graph.
export function getProductUrl(productId) {
  return `${getSiteUrl()}/producto/${productId}`
}

// V7 · F7 — Enlace corto del producto para la primera línea de los mensajes de WhatsApp:
// {sitio}/p/{8 primeros caracteres del id}. La página /p/… lleva a /producto/{id} y la función Edge
// product-og arma la misma vista previa (foto y nombre). Sin migración: se busca por rango de uuid.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const SHORT_CODE_RE = /^[0-9a-f]{8}$/i

export function shortProductCode(productId) {
  const id = String(productId ?? '')
  return UUID_RE.test(id) ? id.slice(0, 8).toLowerCase() : null
}

// Enlace corto; si el id no es un uuid válido, el enlace completo de siempre.
export function getProductShortUrl(productId) {
  const code = shortProductCode(productId)
  return code ? `${getSiteUrl()}/p/${code}` : getProductUrl(productId)
}

// Límites del rango de ids que empiezan con el código (comparación de uuid en PostgreSQL).
export function shortCodeRange(code) {
  const c = String(code ?? '').toLowerCase()
  if (!SHORT_CODE_RE.test(c)) return null
  return { from: `${c}-0000-0000-0000-000000000000`, to: `${c}-ffff-ffff-ffff-ffffffffffff` }
}
