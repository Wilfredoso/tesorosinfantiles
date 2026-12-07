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
