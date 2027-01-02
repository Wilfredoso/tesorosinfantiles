// V7 · F8 — Redes sociales de la tienda (Configuración → Tienda → Redes sociales).
// Orden del pie de página (sin cambios) y orden de la cabecera: Facebook, TikTok, YouTube, Instagram.
export const SOCIAL_KEYS = ['social_facebook_url', 'social_instagram_url', 'social_tiktok_url', 'social_youtube_url']
export const HEADER_SOCIAL_ORDER = ['social_facebook_url', 'social_tiktok_url', 'social_youtube_url', 'social_instagram_url']

// Claves con enlace, en el orden pedido
export function configuredSocialKeys(settings = {}, order = SOCIAL_KEYS) {
  return order.filter((key) => String(settings?.[key] ?? '').trim())
}
