// Utilidades de configuración global de la tienda (tabla store_settings, fila única id = 1).
// Una sola fuente de verdad para defaults, validación, colores y formato de WhatsApp.
import { WHATSAPP_NUMBER } from './whatsapp.js'
import { LOW_STOCK_DEFAULT, normalizeLowStockMax } from './stock.js'

export const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/
export const PROMO_SLOTS = [1, 2, 3]
export const PROMO_TEXT_MAX = 100
export const ADDRESS_MAX = 200

// Centro inicial del mapa cuando aún no hay ubicación guardada (no se guarda en la BD).
export const MAP_DEFAULT_CENTER = { lat: -17.3935, lng: -66.157 }

// Paleta de la marca (tailwind.config.js) para elegir colores con un clic.
export const BRAND_COLORS = [
  { name: 'Menta', hex: '#5FCBA0' },
  { name: 'Cielo', hex: '#6EC6E8' },
  { name: 'Coral', hex: '#F4884A' },
  { name: 'Sol', hex: '#FFC94A' },
  { name: 'Azul marino', hex: '#1F3A5F' },
  { name: 'Tinta', hex: '#2E2A26' },
  { name: 'Blanco', hex: '#FFFFFF' },
]

const DEFAULT_PROMO_COLORS = ['#5FCBA0', '#6EC6E8', '#F4884A']

// Valores de respaldo si la tabla aún no existe o la red falla. El número de
// WhatsApp conserva la constante histórica para que los enlaces nunca queden rotos.
export const DEFAULT_SETTINGS = {
  store_address: '',
  store_latitude: null,
  store_longitude: null,
  store_map_url: '',
  whatsapp_number: WHATSAPP_NUMBER,
  promo_text_1: '',
  promo_color_1: DEFAULT_PROMO_COLORS[0],
  promo_text_2: '',
  promo_color_2: DEFAULT_PROMO_COLORS[1],
  promo_text_3: '',
  promo_color_3: DEFAULT_PROMO_COLORS[2],
  social_facebook_url: null,
  social_instagram_url: null,
  social_tiktok_url: null,
  social_youtube_url: null,
  site_logo_url: null,
  site_favicon_url: null,
  site_og_image_url: null,
  // V6-3 (migración 017): visualización en las tarjetas públicas. Por defecto = comportamiento V5.
  product_stock_display: 'always',
  product_dimensions_display: 'show',
  product_category_display: 'show',
  // V7-1 (migración 019): «Stock bajo» = 1 a N. Textos del Catálogo PDF (se editan en V7-4).
  low_stock_max: LOW_STOCK_DEFAULT,
  catalog_pdf_name: 'TESOROS INFANTILES ABBY',
  catalog_pdf_slogan: '',
  catalog_pdf_footer_1: 'Compra segura',
  catalog_pdf_footer_2: 'Envíos a toda Bolivia',
  catalog_pdf_footer_3: 'Atención personalizada',
  // V7 · FASE 5 (migración 032): «Tienda online» del encabezado del PDF. Vacío = no se muestra.
  catalog_pdf_store_text: '',
  updated_at: null,
}

// V7: límites de los textos del Catálogo PDF (iguales a los CHECK de la migración 019)
export const CATALOG_PDF_LIMITS = Object.freeze({
  catalog_pdf_name: 40,
  catalog_pdf_slogan: 50,
  catalog_pdf_footer_1: 60,
  catalog_pdf_footer_2: 60,
  catalog_pdf_footer_3: 60,
  catalog_pdf_store_text: 80, // V7 · FASE 5 (032)
})

export function toNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function normalizeSettings(row) {
  const settings = { ...DEFAULT_SETTINGS }
  if (!row) return settings
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (row[key] !== null && row[key] !== undefined) settings[key] = row[key]
  }
  settings.store_latitude = toNumberOrNull(row.store_latitude)
  settings.store_longitude = toNumberOrNull(row.store_longitude)
  // V6-3: un valor desconocido (o la columna aún inexistente) vuelve al comportamiento V5
  for (const key of Object.keys(PRODUCT_DISPLAY_OPTIONS)) {
    if (!PRODUCT_DISPLAY_OPTIONS[key].some((o) => o.value === settings[key])) settings[key] = DEFAULT_SETTINGS[key]
  }
  // V7: sin la migración 019 (o con un valor inválido) se usan los valores por defecto
  settings.low_stock_max = normalizeLowStockMax(row.low_stock_max)
  for (const [key, max] of Object.entries(CATALOG_PDF_LIMITS)) {
    settings[key] = typeof settings[key] === 'string' ? settings[key].slice(0, max) : DEFAULT_SETTINGS[key]
  }
  return settings
}

// ---------- V6-3: controles de visualización de productos ----------
// Se configuran en Administración → Productos y se aplican SOLO a las tarjetas de la Tienda y de
// «Productos destacados» de Inicio (ProductCard). Nunca cambian los datos del producto.
export const PRODUCT_DISPLAY_OPTIONS = {
  // label: descripción completa · short: texto del selector (bajo su título «Stock», «Dimensión», «Categoría»)
  product_stock_display: [
    { value: 'always', label: 'Mostrar siempre el stock y su valor', short: 'Siempre, con su valor' },
    { value: 'zero_only', label: 'Mostrar solo cuando el stock es 0', short: 'Solo cuando es 0' },
    { value: 'hidden', label: 'No mostrar el stock', short: 'No mostrar' },
  ],
  product_dimensions_display: [
    { value: 'show', label: 'Mostrar las dimensiones cuando existan', short: 'Mostrar cuando existan' },
    { value: 'hidden', label: 'No mostrar dimensiones', short: 'No mostrar' },
  ],
  product_category_display: [
    { value: 'show', label: 'Mostrar la categoría del producto', short: 'Mostrar' },
    { value: 'hidden', label: 'No mostrar categoría', short: 'No mostrar' },
  ],
}
export const PRODUCT_DISPLAY_KEYS = Object.keys(PRODUCT_DISPLAY_OPTIONS)

// ¿Qué se muestra en la tarjeta de este producto según la configuración?
export function productCardVisibility(product, settings = DEFAULT_SETTINGS) {
  const stockMode = settings.product_stock_display
  const stock = Number(product?.stock)
  return {
    stock: stockMode === 'hidden' ? false : stockMode === 'zero_only' ? stock <= 0 : true,
    dimensions: settings.product_dimensions_display !== 'hidden',
    category: settings.product_category_display !== 'hidden',
  }
}

// ---------- Ubicación ----------
export const isValidLatitude = (n) => Number.isFinite(n) && n >= -90 && n <= 90
export const isValidLongitude = (n) => Number.isFinite(n) && n >= -180 && n <= 180

export function buildMapUrl(lat, lng) {
  if (!isValidLatitude(lat) || !isValidLongitude(lng)) return ''
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`
}

// ---------- WhatsApp ----------
// Deja solo dígitos; si escriben un celular boliviano de 8 dígitos (6xxxxxxx / 7xxxxxxx)
// antepone el código de país 591.
export function normalizeWhatsappNumber(input) {
  const digits = String(input ?? '').replace(/\D/g, '')
  return /^[67]\d{7}$/.test(digits) ? `591${digits}` : digits
}
export const isValidWhatsappNumber = (n) => /^[0-9]{8,15}$/.test(n)
export function formatWhatsappDisplay(n) {
  if (/^591\d{8}$/.test(n)) return `+591 ${n.slice(3)}`
  return n ? `+${n}` : ''
}

// ---------- Colores y contraste (WCAG) ----------
const TEXT_LIGHT = '#FFFFFF'
const TEXT_DARK = '#2E2A26'

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(a, b) {
  const la = luminance(a)
  const lb = luminance(b)
  const [hi, lo] = la > lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}

export function getReadableTextColor(bg) {
  if (!HEX_COLOR_RE.test(bg)) return TEXT_DARK
  return contrastRatio(bg, TEXT_LIGHT) >= contrastRatio(bg, TEXT_DARK) ? TEXT_LIGHT : TEXT_DARK
}

export function bestContrast(bg) {
  if (!HEX_COLOR_RE.test(bg)) return 0
  return Math.max(contrastRatio(bg, TEXT_LIGHT), contrastRatio(bg, TEXT_DARK))
}

// ---------- PromoBar ----------
// Mensajes válidos (texto no vacío). Misma lógica para vista previa admin y PromoBar público.
export function getPromoMessages(settings) {
  return PROMO_SLOTS.map((i) => {
    const text = String(settings[`promo_text_${i}`] ?? '').trim()
    const raw = settings[`promo_color_${i}`]
    const color = HEX_COLOR_RE.test(raw) ? raw : DEFAULT_PROMO_COLORS[i - 1]
    return { id: i, text, color, textColor: getReadableTextColor(color) }
  }).filter((m) => m.text)
}

// ---------- Redes sociales ----------
// Patrones de validación (mismos que la migración 014)
const SOCIAL_PATTERNS = {
  facebook:  /^https:\/\/(www\.|m\.|web\.)?(facebook\.com|fb\.com|fb\.me|fb\.watch)\/[^\s]+$/i,
  instagram: /^https:\/\/(www\.)?(instagram\.com|instagr\.am)\/[^\s]+$/i,
  tiktok:    /^https:\/\/(www\.|m\.|vm\.|vt\.)?tiktok\.com\/[^\s]+$/i,
  youtube:   /^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\/[^\s]+$/i,
}

export function isValidSocialUrl(network, url) {
  if (!url) return true // NULL/vacío siempre válido
  const re = SOCIAL_PATTERNS[network]
  return re ? re.test(url) && url.length <= 300 : false
}

// Limpia la URL: trim y eliminar barra final (si el usuario la copió con barra sobrante).
export function normalizeSocialUrl(url) {
  const trimmed = String(url ?? '').trim()
  if (!trimmed) return null
  return trimmed
}

// Para construir la URL de Google Maps en el Footer público
export function buildMapsLink(address, lat, lng) {
  if (isValidLatitude(lat) && isValidLongitude(lng)) {
    return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`
  }
  if (address && address.trim()) {
    return `https://www.google.com/maps/search/${encodeURIComponent(address.trim())}`
  }
  return ''
}

// ---------- SVG seguridad ----------
// Rechaza SVGs con <script>, handlers on*, referencias externas (xlink:href, href=http)
const SVG_DANGEROUS_RE = /<script[\s>]|on\w+\s*=/i
const SVG_EXTERNAL_REF_RE = /xlink:href\s*=\s*["']https?:|href\s*=\s*["']https?:/i

export function isSafeSvg(svgText) {
  if (SVG_DANGEROUS_RE.test(svgText)) return false
  if (SVG_EXTERNAL_REF_RE.test(svgText)) return false
  return true
}

// ---------- Errores ----------
// La migración 005 aún no se ejecutó en Supabase.
export function isMissingTableError(error) {
  if (!error) return false
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /does not exist|schema cache/i.test(error.message || '')
  )
}
