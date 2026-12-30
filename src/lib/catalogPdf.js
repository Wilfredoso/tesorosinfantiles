// V5-7 — Catálogo PDF (solo administradores; la interfaz está en CatalogPdfDialog).
//
// Regla técnica: el PDF NUNCA se arma desde lo visible en pantalla. Siempre se consulta la base de
// datos y se recuperan TODOS los productos activos (por bloques, sin el límite por petición de
// Supabase ni la paginación de 8 de la Tienda); luego se aplica la opción elegida:
//   all       Catálogo completo
//   in-stock  Catálogo completo sin stock 0 (stock > 0)
//   filters   Catálogo con los filtros actuales de la Tienda (misma función filterCatalog)
//   out-of-stock  V6-2: solo productos sin stock (stock = 0)
//   used          V6-2: solo productos usados (condition = 'Usado', con cualquier detalle de condition_detail)
//
// jsPDF se carga solo al generar (import dinámico): los visitantes no descargan la librería.
//
// V7-4 — Diseño nuevo según rediseñoCatalogoPDF.png (A4 vertical, estilo infantil celeste/azul, estrellas
// amarillas, franja inferior rosa/amarilla). Todo se dibuja con primitivas de jsPDF y Helvetica: el texto
// sigue siendo seleccionable y la imagen de referencia NO se usa como fondo. Nombre, lema y los 3 textos
// del pie salen de Configuración → «Catálogo PDF» (store_settings, migración 019); el logo es el
// «Logo del encabezado» (store_settings.site_logo_url). La selección de productos, los datos de cada
// ficha, la consulta por bloques y el nombre de archivo NO cambian.
//
// V7 · FASE 5 — Orden A–Z (español, sin distinguir mayúsculas ni tildes, Ñ tras N, «2» antes que «10»);
// «Desc. Catálogo PDF» (products.catalog_description, migración 032) bajo el precio y antes de Edad (máx. 4
// líneas, se acorta para que Edad/Variante/Dimensión se vean siempre); nombre con enlace a la ficha pública;
// «Pedidos al Num.» (encabezado) y «Pedidos al Número» (pie) con enlace a wa.me (número de Configuración →
// Tienda); título y «Tienda online» (catalog_pdf_store_text) centrados, este con enlace a /tienda;
// F5b: el botón «Página X de Y» del pie lleva a la página siguiente completa.
// F5c (diseño final): ↗ azul tras los textos con enlace (nombre y «Tienda online»); WhatsApp como botón de borde
// verde con texto negro (cuadro informativo y pie; el verde se reserva a WhatsApp); paginación con flechas ‹ ›
// en círculos (apagadas sin destino): ‹ = página anterior, texto y › = página siguiente. Los enlaces se
// escriben como anotaciones del PDF: funcionan en el archivo descargado.
import { supabase } from './supabase.js'
import { PRODUCT_SELECT } from '../hooks/useProducts.js'
import { filterCatalog } from './catalogFilters.js'
import { getPricing, formatPercent, formatEndAt } from './pricing.js'
import { formatBs } from './whatsapp.js'
import { badgeLabelFor, formatDimensions } from './productDetails.js'
import { parseVariants } from './variants.js'
import { AGE_GROUPS, formatProductAge } from './ageGroups.js'
import { CONDITION_USED } from './conditions.js'
import { getSiteUrl, getProductUrl } from './siteUrl.js'
import { formatWhatsappDisplay } from './storeSettings.js'

export const CATALOG_OPTIONS = {
  ALL: 'all',
  IN_STOCK: 'in-stock',
  FILTERS: 'filters',
  OUT_OF_STOCK: 'out-of-stock', // V6-2
  USED: 'used', // V6-2
}
export const CATALOG_OPTION_LABEL = {
  all: 'Catálogo completo',
  'in-stock': 'Catálogo completo sin stock 0',
  filters: 'Catálogo con filtros actuales',
  'out-of-stock': 'Solo productos sin stock',
  used: 'Solo productos usados',
}
// Orden en que se ofrecen (Prompt Maestro V6, módulo 2). «filters» solo existe abriendo desde la Tienda.
export const CATALOG_OPTION_ORDER = ['all', 'in-stock', 'filters', 'out-of-stock', 'used']
const FETCH_CHUNK = 1000 // máximo por petición en Supabase (PostgREST)

// Todos los productos activos, en el mismo orden que la Tienda (más recientes primero)
export async function fetchAllCatalogProducts(client = supabase) {
  const all = []
  for (let from = 0; ; from += FETCH_CHUNK) {
    const { data, error } = await client
      .from('products')
      .select(PRODUCT_SELECT)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true }) // desempate estable entre bloques
      .range(from, from + FETCH_CHUNK - 1)
    if (error) throw error
    all.push(...(data || []))
    if (!data || data.length < FETCH_CHUNK) break
  }
  return all
}

export function selectCatalogProducts(products, option, filters = null, now = Date.now()) {
  if (option === CATALOG_OPTIONS.IN_STOCK) return products.filter((p) => Number(p.stock) > 0)
  if (option === CATALOG_OPTIONS.FILTERS) return filterCatalog(products, filters || {}, now)
  // V6-2: exactamente stock 0 (la columna no admite negativos)
  if (option === CATALOG_OPTIONS.OUT_OF_STOCK) return products.filter((p) => Number(p.stock) === 0)
  // V6-2: solo la condición principal «Usado» (sus 5 detalles van en condition_detail). Se excluyen las demás
  // condiciones, también las históricas «Oferta Usado» / «Oferta Nuevo».
  if (option === CATALOG_OPTIONS.USED) return products.filter((p) => p.condition === CONDITION_USED)
  return [...products]
}

// V7 · FASE 5 — Orden alfabético A–Z del catálogo (antes de repartir en páginas). Collator del español:
// ignora mayúsculas y tildes («árbol» = «Arbol»), ordena la Ñ después de la N y compara los números por su
// valor («Bloques 2» antes que «Bloques 10»). Desempate estable por id. Devuelve una lista nueva.
const NAME_COLLATOR = new Intl.Collator('es', { sensitivity: 'base', numeric: true, ignorePunctuation: false })
export function sortCatalogProducts(products = []) {
  return [...products].sort(
    (a, b) => NAME_COLLATOR.compare(String(a?.name ?? '').trim(), String(b?.name ?? '').trim()) || String(a?.id ?? '').localeCompare(String(b?.id ?? '')),
  )
}

// V7 · FASE 5 — Número de WhatsApp para el enlace: solo dígitos (sin espacios, guiones, paréntesis ni «+»),
// con el código de país tal como está configurado. Inválido o vacío → null (el PDF omite el bloque).
export function whatsappDigits(number) {
  const digits = String(number ?? '').replace(/[\s\-()+.]/g, '')
  return /^\d{8,15}$/.test(digits) ? digits : null
}
export const whatsappChatUrl = (number) => {
  const d = whatsappDigits(number)
  return d ? `https://wa.me/${d}` : null
}

// Un texto con a lo sumo `max` líneas: los saltos de línea sobrantes se convierten en espacios.
export function limitLines(text, max = 2) {
  const parts = String(text ?? '').replace(/\r\n?/g, '\n').split('\n')
  if (parts.length <= max) return parts.join('\n')
  return [...parts.slice(0, max - 1), parts.slice(max - 1).join(' ')].join('\n')
}

// V6-2 — Grupos etarios del producto, en el orden de la Tienda (0-12 meses … 5-6 años); los valores que no
// estén en esa lista se conservan al final. Sin grupos: lista vacía (en el PDF no se inventa «Todas las edades»).
export function ageGroupsOf(product) {
  const raw = Array.isArray(product?.age_groups) ? product.age_groups.filter((a) => typeof a === 'string' && a.trim()) : []
  const unique = [...new Set(raw.map((a) => a.trim()))]
  const rank = (a) => (AGE_GROUPS.includes(a) ? AGE_GROUPS.indexOf(a) : AGE_GROUPS.length)
  return unique.map((a, i) => [a, i]).sort((x, y) => rank(x[0]) - rank(y[0]) || x[1] - y[1]).map(([a]) => a)
}

// ---------------------------------------------------------------------------
// Datos de cada ficha (sin depender de jsPDF: se pueden probar por separado)
// ---------------------------------------------------------------------------
export function catalogEntry(product, now = Date.now()) {
  const pricing = getPricing(product, now)
  const variants = parseVariants(product.variant)
  // La condición («En Oferta» / «En Promoción») ya se imprime; aquí va solo lo que la complementa
  const offer = []
  if (pricing.kind === 'promo_discount') offer.push(`${formatPercent(pricing.discountPercent)}% de rebaja`)
  if (pricing.description) offer.push(pricing.description)
  if (pricing.endsAt) offer.push(`Hasta el ${formatEndAt(pricing.endsAt)}`)
  return {
    id: product.id ?? null,
    name: product.name || '',
    // V7 · FASE 5: ficha pública del producto (URL pública configurada + id real)
    url: product.id ? getProductUrl(product.id) : null,
    // V7 · FASE 5: «Desc. Catálogo PDF» (vacío = no se imprime). Los saltos de línea se respetan.
    catalogDesc: String(product.catalog_description ?? '').trim() || null,
    image: (product.images || []).find(Boolean) || null,
    condition: pricing.badgeCondition ? badgeLabelFor(product, pricing.badgeCondition) : null,
    price: formatBs(pricing.unitPrice),
    strikePrice: pricing.strikePrice != null ? formatBs(pricing.strikePrice) : null,
    offer: offer.length ? offer.join(' · ') : null,
    variant: variants.length ? variants.join(', ') : null,
    dimensions: formatDimensions(product), // null si no hay medidas válidas: no se imprime nada
    // V7 · FASE 1: una sola descripción de la edad («2 a 5 años», «Desde 1 año»); '' = no se imprime la línea
    age: formatProductAge(product),
  }
}

// Las fuentes estándar de PDF solo cubren Latin-1 (español incluido: á é í ó ú ñ ¿ ¡ ×). Lo demás
// (emoji, comillas tipográficas…) se reemplaza o se omite para que nunca salgan caracteres rotos.
export function pdfSafe(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/…/g, '...')
    .replace(/[•·]/g, '·')
    .replace(/[\u00a0\u2009\u202f]/g, ' ') // espacios especiales (p. ej. «7:27 p. m.» de Intl) → espacio normal
    .replace(/[^\n -~ -ÿ]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

// ---------------------------------------------------------------------------
// V7-4 — Funciones de maquetación puras (se prueban sin jsPDF, con una función que mide el texto)
// ---------------------------------------------------------------------------
export const PER_PAGE = 10 // 2 columnas × 5 filas
export const pageCount = (n) => Math.max(1, Math.ceil((Number(n) || 0) / PER_PAGE))
export const pageLabel = (n, total) => `Página ${n} de ${total}`
// F5c: destinos del botón «Página X de Y». null = sin enlace (flecha apagada): en la primera página no hay
// anterior y en la última no hay siguiente; con una sola página, ninguno.
export const prevPageOf = (n, total) => (total > 1 && n > 1 ? n - 1 : null)
export const nextPageOf = (n, total) => (total > 1 && n < total ? n + 1 : null)

// F5c: ajusta un texto dejando lugar para un ícono al final de su última línea (↗ de enlace). Si con el ancho
// completo el ícono no entra en la última línea, vuelve a ajustar con el ancho reducido en `extra`.
export function fitTextWithTrailing(text, width, measure, opts = {}, extra = 0) {
  const fit = fitTextLines(text, width, measure, opts)
  const last = fit.lines[fit.lines.length - 1] ?? ''
  if (!extra || measure(last, fit.size) + extra <= width) return fit
  return fitTextLines(text, width - extra, measure, opts)
}

// Ajuste de línea por palabras con una función measure(texto) → ancho. Las palabras más largas que el
// ancho se cortan por caracteres (nunca sobresalen).
export function wrapText(text, width, measure) {
  // V7 · FASE 5: los saltos de línea del texto se respetan (cada párrafo se ajusta por separado)
  const raw = String(text ?? '')
  if (raw.includes('\n')) return raw.split('\n').flatMap((p) => wrapText(p, width, measure))
  const words = raw.split(/\s+/).filter(Boolean)
  const lines = []
  let cur = ''
  const pushLong = (word) => {
    let piece = ''
    for (const ch of word) {
      if (piece && measure(piece + ch) > width) {
        lines.push(piece)
        piece = ch
      } else piece += ch
    }
    return piece
  }
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (measure(next) <= width) cur = next
    else {
      if (cur) lines.push(cur)
      cur = measure(w) <= width ? w : pushLong(w)
    }
  }
  if (cur) lines.push(cur)
  return lines
}

// Elige el mayor tamaño de letra (de `sizes`) con el que el texto entra en `maxLines` líneas de `width`.
// Si ni el menor alcanza, recorta la última línea con «...». measure(texto, tamaño) → ancho.
export function fitTextLines(text, width, measure, { maxLines = 1, sizes = [8] } = {}) {
  const clean = String(text ?? '').trim()
  if (!clean) return { size: sizes[sizes.length - 1], lines: [], truncated: false }
  for (const size of sizes) {
    const lines = wrapText(clean, width, (t) => measure(t, size))
    if (lines.length <= maxLines) return { size, lines, truncated: false }
  }
  const size = sizes[sizes.length - 1]
  const m = (t) => measure(t, size)
  const lines = wrapText(clean, width, m).slice(0, maxLines)
  let last = lines[lines.length - 1]
  while (last && m(`${last}...`) > width) last = last.slice(0, -1).trimEnd()
  lines[lines.length - 1] = `${last}...`
  return { size, lines, truncated: true }
}

// Bloques del pie: se omiten los vacíos y los demás se reparten el ancho. `slot` (0, 1, 2) conserva el icono.
export function footerLayout(texts = [], { x = 0, width = 100 } = {}) {
  const items = texts.map((t, slot) => ({ slot, text: pdfSafe(t) })).filter((i) => i.text)
  const w = items.length ? width / items.length : 0
  return items.map((it, i) => ({ ...it, x: x + i * w, w }))
}

export function initialsOf(name) {
  const words = pdfSafe(name).split(/\s+/).filter((w) => /[A-Za-zÀ-ÿ0-9]/.test(w))
  return words.slice(0, 2).map((w) => w[0].toLocaleUpperCase('es')).join('')
}

// Fecha y hora de la cabecera, en hora de Bolivia: «5 de diciembre de 2026» y «a las 7:27 p. m.»
export function headerDateParts(now = Date.now()) {
  const d = new Date(now)
  const tz = 'America/La_Paz'
  const date = new Intl.DateTimeFormat('es-BO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: tz }).format(d)
  const time = new Intl.DateTimeFormat('es-BO', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz }).format(d)
  return { date: pdfSafe(date), time: pdfSafe(`a las ${time}`) }
}

// Texto de un bloque del pie (hasta 60 caracteres): 3 líneas de 8 a 6,5 pt; si no entra, 4 líneas de 6 pt.
export function fitFooterText(text, width, measure) {
  const three = fitTextLines(text, width, measure, { maxLines: 3, sizes: [8, 7.5, 7, 6.5] })
  return three.truncated ? fitTextLines(text, width, measure, { maxLines: 4, sizes: [6.2, 6, 5.8] }) : three
}

// V7 · FASE 5 — Bloque WhatsApp del pie: «Pedidos al Número» (1–2 líneas) y el número en su propia línea.
export function fitWhatsappFooter(wa, width, measure) {
  if (!wa) return { size: 8, lines: [], truncated: false }
  const label = pdfSafe(wa.footerLabel)
  const number = pdfSafe(wa.display)
  for (const size of [8, 7.5, 7, 6.5, 6.2, 6]) {
    const labelLines = wrapText(label, width, (t) => measure(t, size))
    if (labelLines.length <= 2 && measure(number, size) <= width) return { size, lines: [...labelLines, number], truncated: false }
  }
  return fitTextLines(`${label} ${number}`, width, measure, { maxLines: 3, sizes: [6] })
}

// V7 · FASE 5 — Alto que necesitan Edad, Variante y Dimensión al pie del texto de la ficha (mismas medidas
// que las usa la ficha: 7 pt, interlineado 1,22, 0,3 mm de separación). El resumen usa solo el espacio restante.
export function cardTailHeight(entry, width, measure, { size = 7, leading = 1.22, gap = 0.3 } = {}) {
  const lh = size * 0.3528 * leading
  const count = (t, max) => (t ? Math.min(max, Math.max(1, wrapText(pdfSafe(t), width, (x) => measure(x, size)).length)) : 0)
  const blocks = [count(entry.age && `Edad: ${entry.age}`, 2), count(entry.variant && `Variante: ${entry.variant}`, 2), count(entry.dimensions && `Dimensión: ${entry.dimensions}`, 1)]
  return blocks.reduce((h, n) => (n ? h + gap + lh * n : h), 0) + 0.01
}

export const DEFAULT_BRANDING = Object.freeze({
  name: 'TESOROS INFANTILES ABBY',
  slogan: '',
  footer: ['Compra segura', 'Envíos a toda Bolivia', 'Atención personalizada'],
  logoUrl: null,
  storeText: '', // V7 · FASE 5
  whatsapp: null, // V7 · FASE 5: número (como está en Configuración → Tienda); null = sin bloque
})

// Datos de marca desde store_settings (normalizeSettings). Un nombre vacío se respeta (el PDF no dibuja título).
export function brandingFromSettings(settings = {}) {
  const str = (v, fallback) => (typeof v === 'string' ? v : fallback)
  return {
    name: str(settings.catalog_pdf_name, DEFAULT_BRANDING.name).trim(),
    slogan: str(settings.catalog_pdf_slogan, DEFAULT_BRANDING.slogan).trim(),
    footer: [1, 2, 3].map((n, i) => str(settings[`catalog_pdf_footer_${n}`], DEFAULT_BRANDING.footer[i]).trim()),
    logoUrl: settings.site_logo_url || null,
    storeText: limitLines(str(settings.catalog_pdf_store_text, '').trim(), 2),
    // Celular / WhatsApp de la tienda (no hay un campo aparte para el PDF)
    whatsapp: whatsappDigits(settings.whatsapp_number),
  }
}

// V7 · FASE 5 — Textos de WhatsApp del PDF; null si no hay número válido.
export function whatsappPdfInfo(number) {
  const digits = whatsappDigits(number)
  if (!digits) return null
  const display = formatWhatsappDisplay(digits)
  return { digits, display, url: `https://wa.me/${digits}`, header: `Pedidos al Num. ${display}`, footerLabel: 'Pedidos al Número' }
}

// ---------------------------------------------------------------------------
// Imágenes: se descargan y se reducen (archivo liviano). Si una falla, se dibuja la alternativa.
// ---------------------------------------------------------------------------
const IMG_PX = 360
const LOGO_PX = 420

// format 'jpeg' (fichas, con fondo blanco) o 'png' (logo, conserva la transparencia; admite SVG y WebP)
async function loadImageData(url, { px = IMG_PX, format = 'jpeg' } = {}) {
  if (!url) return null
  try {
    const res = await fetch(url, { mode: 'cors' })
    if (!res.ok) return null
    const blob = await res.blob()
    const objectUrl = URL.createObjectURL(blob)
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image()
        el.onload = () => resolve(el)
        el.onerror = reject
        el.src = objectUrl
      })
      const w = img.naturalWidth || px // los SVG sin tamaño propio se dibujan a px × px
      const h = img.naturalHeight || px
      const scale = Math.min(format === 'png' ? 4 : 1, px / Math.max(w, h))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(w * scale))
      canvas.height = Math.max(1, Math.round(h * scale))
      const ctx = canvas.getContext('2d')
      if (format === 'jpeg') {
        ctx.fillStyle = '#FFFFFF' // fondo blanco para PNG transparentes
        ctx.fillRect(0, 0, canvas.width, canvas.height)
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      return format === 'png'
        ? { data: canvas.toDataURL('image/png'), w: canvas.width, h: canvas.height, format: 'PNG' }
        : { data: canvas.toDataURL('image/jpeg', 0.82), w: canvas.width, h: canvas.height, format: 'JPEG' }
    } finally {
      URL.revokeObjectURL(objectUrl)
    }
  } catch {
    return null
  }
}

async function loadAll(urls, onProgress, concurrency = 6) {
  const out = new Array(urls.length).fill(null)
  let next = 0
  let done = 0
  const worker = async () => {
    while (next < urls.length) {
      const i = next++
      out[i] = await loadImageData(urls[i])
      onProgress?.(++done, urls.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, worker))
  return out
}

// ---------------------------------------------------------------------------
// PDF — composición V7-4 (medidas en mm, A4 210 × 297)
// ---------------------------------------------------------------------------
const PAGE = { w: 210, h: 297, margin: 10 }
const GRID = { top: 63, bottom: 269, cols: 2, rows: 5, gapX: 5, gapY: 3.5 }
const FOOTER_TOP = 272
const C = {
  bg: [234, 246, 253],
  skyTop: [186, 226, 248],
  navy: [31, 58, 95],
  title: [20, 74, 168],
  ribbon: [24, 62, 140],
  blue: [36, 104, 196],
  border: [140, 205, 240],
  red: [205, 32, 44],
  coral: [214, 98, 44],
  ink: [46, 42, 38],
  soft: [105, 108, 118],
  star: [255, 201, 74],
  starEdge: [238, 156, 34],
  white: [255, 255, 255],
  imgBg: [243, 249, 254],
  pinkLight: [252, 208, 224],
  pink: [226, 74, 134],
  yellow: [255, 214, 102],
  green: [37, 211, 102], // V7 · FASE 5: WhatsApp (exclusivo de las acciones de WhatsApp)
  black: [17, 17, 17], // F5c: texto de los botones de WhatsApp
  pinkSoft: [238, 128, 172], // F5c: flecha de paginación sin destino
}
const PT = 0.3528 // mm por punto tipográfico
const FONT = 'helvetica'

export const catalogFileName = (date = new Date()) => {
  const p = (n) => String(n).padStart(2, '0')
  return `catalogo-tesoros-infantiles-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}.pdf`
}

// branding: { name, slogan, footer: [3 textos], logoUrl }. storeName se conserva por compatibilidad (V5/V6).
export async function buildCatalogPdf(products, { title, subtitle = '', storeName = 'Tesoros Infantiles', branding = null, now = Date.now(), onProgress } = {}) {
  const { jsPDF } = await import('jspdf')
  const brand = { ...DEFAULT_BRANDING, ...(branding || {}) }
  // V7 · FASE 5: A–Z antes de repartir en páginas (foto, precio, resumen, edad y enlace van con su ficha)
  const entries = sortCatalogProducts(products).map((p) => catalogEntry(p, now))
  const wa = whatsappPdfInfo(brand.whatsapp)
  const storeUrl = `${getSiteUrl()}/tienda`
  const images = await loadAll(entries.map((e) => e.image), (d, t) => onProgress?.({ step: 'images', done: d, total: t }))
  const logo = brand.logoUrl ? await loadImageData(brand.logoUrl, { px: LOGO_PX, format: 'png' }) : null
  if (brand.logoUrl && !logo) onProgress?.({ step: 'logo-failed' })

  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })
  const docTitle = brand.name || storeName
  doc.setProperties({ title: pdfSafe(`${docTitle} — ${title}`), subject: 'Catálogo de productos', creator: pdfSafe(docTitle) })

  const pages = pageCount(entries.length)
  const { date, time } = headerDateParts(now)
  const measure = (style) => (t, size) => {
    doc.setFont(FONT, style).setFontSize(size)
    return doc.getTextWidth(t)
  }
  const fill = (rgb) => doc.setFillColor(...rgb)
  const stroke = (rgb, lw = 0.3) => doc.setDrawColor(...rgb).setLineWidth(lw)
  const text = (t, x, y, { size = 8, style = 'normal', color = C.ink, align = 'left' } = {}) => {
    doc.setFont(FONT, style).setFontSize(size).setTextColor(...color)
    doc.text(t, x, y, { align })
  }
  // V7 · FASE 5: zona clicable (anotación de enlace del PDF)
  const link = (x, y, w, h, url) => {
    if (url && w > 0 && h > 0) doc.link(x, y, w, h, { url })
  }

  // ---- Adornos -------------------------------------------------------------
  const star = (cx, cy, r, color = C.star, edge = C.starEdge) => {
    const pts = []
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      const rr = i % 2 === 0 ? r : r * 0.45
      pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)])
    }
    const rel = pts.slice(1).map((p, i) => [p[0] - pts[i][0], p[1] - pts[i][1]])
    fill(color)
    stroke(edge, 0.25)
    doc.lines(rel, pts[0][0], pts[0][1], [1, 1], 'FD', true)
  }
  const cloud = (cx, cy, s = 1) => {
    fill(C.white)
    ;[[-5, 1, 3.2], [-1.5, -1.2, 4.2], [3, 0, 3.6], [6.2, 1.4, 2.6], [0.5, 2, 3.4]].forEach(([dx, dy, r]) => doc.circle(cx + dx * s, cy + dy * s, r * s, 'F'))
  }
  const background = () => {
    fill(C.bg)
    doc.rect(0, 0, PAGE.w, PAGE.h, 'F')
    const bands = 14
    for (let i = 0; i < bands; i++) {
      const t = i / (bands - 1)
      fill(C.skyTop.map((v, k) => Math.round(v + (C.bg[k] - v) * t)))
      doc.rect(0, (60 / bands) * i, PAGE.w, 60 / bands + 0.2, 'F')
    }
    cloud(12, 11, 1.1)
    cloud(118, 6, 0.75)
    cloud(203, 58, 0.7)
    cloud(96, 58, 0.6)
    star(54, 8, 2.4)
    star(137, 6, 1.9)
    star(6, 52, 1.8)
    star(108, 4.5, 1.4)
    star(204, 6, 1.6)
    star(5, 120, 1.4)
    star(205, 200, 1.4)
  }

  // ---- Iconos dibujados (sin fuentes de iconos ni imágenes externas) --------
  const icon = {
    cart(x, y, color = C.navy) {
      stroke(color, 0.45)
      doc.lines([[1.2, 0], [1, 3.4], [3.6, 0], [0.9, -2.4], [-5, 0]], x - 3.4, y - 2, [1, 1], 'S')
      fill(color)
      doc.circle(x - 0.6, y + 2.1, 0.45, 'F')
      doc.circle(x + 1.9, y + 2.1, 0.45, 'F')
    },
    box(x, y, color = C.navy) {
      stroke(color, 0.45)
      doc.rect(x - 2.2, y - 1.6, 4.4, 3.6, 'S')
      doc.line(x - 2.2, y - 0.4, x + 2.2, y - 0.4)
      doc.line(x, y - 1.6, x, y - 0.4)
    },
    calendar(x, y, color = C.navy) {
      stroke(color, 0.45)
      doc.roundedRect(x - 2.2, y - 1.8, 4.4, 4, 0.5, 0.5, 'S')
      doc.line(x - 2.2, y - 0.6, x + 2.2, y - 0.6)
      doc.line(x - 1.1, y - 2.5, x - 1.1, y - 1.3)
      doc.line(x + 1.1, y - 2.5, x + 1.1, y - 1.3)
    },
    clock(x, y, color = C.navy) {
      stroke(color, 0.45)
      doc.circle(x, y, 2.1, 'S')
      doc.line(x, y, x, y - 1.3)
      doc.line(x, y, x + 1, y + 0.5)
    },
    shield(x, y, color = C.navy) {
      stroke(color, 0.55)
      doc.lines([[2.6, 0.9], [0, 2], [-0.4, 1.9], [-2.2, 1.6], [-2.2, -1.6], [-0.4, -1.9], [0, -2]], x, y - 3, [1, 1], 'S', true)
      doc.lines([[0.9, 0.9], [1.7, -1.8]], x - 1.3, y + 0.2, [1, 1], 'S')
    },
    truck(x, y, color = C.navy) {
      stroke(color, 0.5)
      doc.rect(x - 3.2, y - 1.8, 3.8, 2.8, 'S')
      doc.lines([[1.5, 0], [1, 1.2], [0, 1.6], [-2.5, 0]], x + 0.6, y - 0.6, [1, 1], 'S', true)
      fill(C.white)
      doc.circle(x - 1.9, y + 1.5, 0.75, 'FD')
      doc.circle(x + 1.9, y + 1.5, 0.75, 'FD')
    },
    chat(x, y, color = C.navy) {
      stroke(color, 0.5)
      doc.roundedRect(x - 3, y - 2.3, 6, 3.8, 1.2, 1.2, 'S')
      doc.lines([[-0.4, 1.4], [1.6, -1.4]], x - 1.2, y + 1.5, [1, 1], 'S')
      fill(color)
      ;[-1.4, 0, 1.4].forEach((dx) => doc.circle(x + dx, y - 0.4, 0.35, 'F'))
    },
    // F5c: «↗» de enlace externo: cuadro con la esquina superior derecha abierta y flecha diagonal.
    // (x, y) = esquina inferior izquierda; s = lado.
    extLink(x, y, s, color = C.blue) {
      stroke(color, Math.max(0.22, s * 0.11))
      const g = s * 0.42
      doc.lines([[0, -s], [g, 0]], x, y, [1, 1], 'S')
      doc.lines([[s, 0], [0, -g]], x, y, [1, 1], 'S')
      doc.line(x + s * 0.38, y - s * 0.38, x + s, y - s)
      doc.lines([[s * 0.42, 0], [0, s * 0.42]], x + s * 0.58, y - s, [1, 1], 'S')
    },
    // V7 · FASE 5: WhatsApp (círculo verde con globo y auricular blancos)
    whatsapp(x, y, r = 2.3) {
      fill(C.green)
      doc.circle(x, y, r, 'F')
      stroke(C.white, r * 0.16)
      doc.circle(x, y - r * 0.04, r * 0.6, 'S')
      doc.lines([[-r * 0.32, r * 0.42], [r * 0.5, -r * 0.14]], x - r * 0.38, y + r * 0.42, [1, 1], 'S')
      // F5c: auricular curvo (como el logotipo de WhatsApp) en lugar de una línea recta
      fill(C.white)
      doc.circle(x - r * 0.24, y - r * 0.24, r * 0.12, 'F')
      doc.circle(x + r * 0.24, y + r * 0.24, r * 0.12, 'F')
      doc.setLineWidth(r * 0.15)
      doc.setLineCap('round')
      doc.lines([[-r * 0.12, r * 0.22, r * 0.2, r * 0.5, r * 0.48, r * 0.48]], x - r * 0.24, y - r * 0.24, [1, 1], 'S')
      doc.setLineCap('butt')
    },
    gift(x, y, s, color = C.border) {
      stroke(color, 0.5)
      doc.rect(x - 3 * s, y - 1.5 * s, 6 * s, 4.5 * s, 'S')
      doc.rect(x - 3.5 * s, y - 3 * s, 7 * s, 1.5 * s, 'S')
      doc.line(x, y - 3 * s, x, y + 3 * s)
      doc.circle(x - 1 * s, y - 3.8 * s, 0.9 * s, 'S')
      doc.circle(x + 1 * s, y - 3.8 * s, 0.9 * s, 'S')
    },
  }

  // ---- Cabecera ------------------------------------------------------------
  const LOGO = { cx: 31, cy: 30, r: 20 }
  const TITLE = { x: 56, w: 80 }
  const INFO = { x: 141, y: 9, w: 59 }
  const nameFit = brand.name
    ? fitTextLines(pdfSafe(brand.name).toLocaleUpperCase('es'), TITLE.w, measure('bold'), { maxLines: 2, sizes: [28, 26, 24, 22, 20, 18, 16, 14] })
    : null
  const sloganText = pdfSafe(brand.slogan)
  const sloganFit = sloganText ? fitTextLines(sloganText, TITLE.w - 15, measure('bold'), { maxLines: 1, sizes: [11, 10, 9, 8, 7, 6.5] }) : null
  const modalityFit = fitTextLines(pdfSafe(title), INFO.w - 13, measure('bold'), { maxLines: 2, sizes: [9, 8.5, 8, 7.5] })
  const countText = `${entries.length} producto${entries.length === 1 ? '' : 's'}`
  const modalityLh = modalityFit.size * PT * 1.15
  // V7 · FASE 5: línea «Pedidos al Num. …» después de la hora (solo con número configurado)
  // F5c: botón de borde verde; el texto (negro) va dentro del botón
  const waHeaderFit = wa ? fitTextLines(pdfSafe(wa.header), INFO.w - 15, measure('bold'), { sizes: [7.5, 7, 6.5, 6] }) : null
  INFO.h = 6.5 + modalityLh * (modalityFit.lines.length - 1) + 4 + 3 + 6 + 6 + 4.5 + (waHeaderFit ? 7.6 : 0)

  // V7 · FASE 5: «Tienda online» (hasta 2 líneas, 1 pt más que el lema; sin lema, 12 pt), azul oscuro y negrita
  const storeText = pdfSafe(brand.storeText)
  const storeBase = (sloganFit ? sloganFit.size : 11) + 1
  // F5c: reserva lugar para el ↗ al final de la última línea
  const storeIcon = (size) => 1.3 + size * PT * 0.72
  const storeFit = storeText
    ? fitTextWithTrailing(storeText, TITLE.w, measure('bold'), { maxLines: 2, sizes: [storeBase, storeBase - 1, storeBase - 2, storeBase - 3].filter((z) => z >= 7) }, storeIcon(storeBase))
    : null
  // Bloque vertical nombre → tienda online → cinta. Sin «Tienda online» se conservan las posiciones de V7-4.
  const nameLh = nameFit ? nameFit.size * PT * 1.02 : 0
  const storeLh = storeFit ? storeFit.size * PT * 1.2 : 0
  const RIBBON_H = 9
  let nameTop
  let storeTop = 0
  let ribbonY
  if (!storeFit) {
    nameTop = nameFit ? 25 - (nameLh * nameFit.lines.length) / 2 : 0
    ribbonY = nameFit ? 43 : 25.5
  } else {
    const nameH = nameFit ? nameLh * nameFit.lines.length : 0
    const storeH = storeLh * storeFit.lines.length
    const total = nameH + (nameFit ? 1.6 : 0) + storeH + (sloganFit ? 2.2 + RIBBON_H : 0)
    nameTop = Math.max(8, Math.min(LOGO.cy - total / 2, 54 - total))
    storeTop = nameTop + nameH + (nameFit ? 1.6 : 0)
    ribbonY = storeTop + storeH + 2.2
  }

  const header = () => {
    // Logo del encabezado en un círculo blanco; sin logo: iniciales del nombre (o una estrella)
    fill(C.white)
    stroke([150, 210, 245], 0.9)
    doc.circle(LOGO.cx, LOGO.cy, LOGO.r, 'FD')
    if (logo) {
      const box = LOGO.r * 1.42
      const k = Math.min(box / logo.w, box / logo.h)
      doc.addImage(logo.data, logo.format, LOGO.cx - (logo.w * k) / 2, LOGO.cy - (logo.h * k) / 2, logo.w * k, logo.h * k, undefined, 'FAST')
    } else {
      fill(C.navy)
      doc.circle(LOGO.cx, LOGO.cy, LOGO.r - 3.5, 'F')
      const ini = initialsOf(brand.name)
      if (ini) text(ini, LOGO.cx, LOGO.cy + 4.2, { size: 24, style: 'bold', color: C.white, align: 'center' })
      else star(LOGO.cx, LOGO.cy, 9)
    }

    // Nombre (hasta 2 líneas, tamaño automático) — V7 · FASE 5: centrado entre el logo y el cuadro informativo
    if (nameFit) {
      const lh = nameLh
      const firstBase = nameTop + lh * 0.78
      nameFit.lines.forEach((l, i) => text(l, TITLE.x + TITLE.w / 2, firstBase + i * lh, { size: nameFit.size, style: 'bold', color: C.title, align: 'center' }))
    }
    // V7 · FASE 5: «Tienda online» alineado a la izquierda, con enlace a la Tienda en todo el texto
    if (storeFit) {
      const first = storeTop + storeLh * 0.8
      // F5b: centrado entre el logo y el cuadro informativo (mismo eje que el nombre)
      // F5c: la última línea se centra junto con su ↗
      const cx = TITLE.x + TITLE.w / 2
      const iconW = storeIcon(storeFit.size)
      const iconS = storeFit.size * PT * 0.72
      const lastIdx = storeFit.lines.length - 1
      let widest = 0
      storeFit.lines.forEach((l, i) => {
        const w = measure('bold')(l, storeFit.size)
        const base = first + i * storeLh
        if (i < lastIdx) {
          text(l, cx, base, { size: storeFit.size, style: 'bold', color: C.navy, align: 'center' })
          widest = Math.max(widest, w)
        } else {
          const lx = cx - (w + iconW) / 2
          text(l, lx, base, { size: storeFit.size, style: 'bold', color: C.navy })
          icon.extLink(lx + w + 1.3, base - 0.15, iconS)
          widest = Math.max(widest, w + iconW)
        }
      })
      link(cx - widest / 2, storeTop, widest, storeLh * storeFit.lines.length, storeUrl)
    }
    // Cinta azul con el lema
    if (sloganFit) {
      fill(C.ribbon)
      doc.roundedRect(TITLE.x, ribbonY, TITLE.w, RIBBON_H, 4.5, 4.5, 'F')
      star(TITLE.x + 5.5, ribbonY + 4.5, 2.6)
      text(sloganFit.lines[0], TITLE.x + 10.5, ribbonY + 4.5 + sloganFit.size * PT * 0.35, { size: sloganFit.size, style: 'bold', color: C.white })
    }

    // Bloque blanco: modalidad, número de productos, fecha y hora
    fill(C.white)
    stroke(C.border, 0.5)
    doc.roundedRect(INFO.x, INFO.y, INFO.w, INFO.h, 4, 4, 'FD')
    const ix = INFO.x + 5.5
    const tx = INFO.x + 10.5
    let y = INFO.y + 6.5
    icon.cart(ix, y - 1)
    const mlh = modalityLh
    modalityFit.lines.forEach((l, i) => text(l, tx, y + i * mlh, { size: modalityFit.size, style: 'bold', color: C.navy }))
    y += mlh * (modalityFit.lines.length - 1) + 4
    stroke(C.border, 0.3)
    doc.line(INFO.x + 4, y - 1.6, INFO.x + INFO.w - 4, y - 1.6)
    y += 3
    icon.box(ix, y - 1)
    text(countText, tx, y, { size: 8.5, style: 'bold', color: C.ink })
    y += 6
    icon.calendar(ix, y - 1)
    text(fitTextLines(date, INFO.w - 13, measure('normal'), { sizes: [7.5, 7, 6.5] }).lines[0], tx, y, { size: 7.5, color: C.ink })
    y += 6
    icon.clock(ix, y - 1)
    text(time, tx, y, { size: 7.5, color: C.ink })
    // V7 · FASE 5: WhatsApp de la tienda (toda la línea abre el chat)
    // F5c: botón de borde verde (fondo blanco), ícono verde y texto negro; todo el botón abre el chat
    if (waHeaderFit) {
      y += 7
      const bx = INFO.x + 1.8
      const bw = INFO.w - 3.6
      const bh = 6.8
      const by = y - 4.6
      fill(C.white)
      stroke(C.green, 0.55)
      doc.roundedRect(bx, by, bw, bh, bh / 2, bh / 2, 'FD')
      icon.whatsapp(bx + 4.4, by + bh / 2, 2.1)
      text(waHeaderFit.lines[0], tx, y, { size: waHeaderFit.size, style: 'bold', color: C.black })
      link(bx, by, bw, bh, wa.url)
    }

    // «Con filtros actuales»: descripción de los filtros (una línea)
    if (subtitle) {
      const f = fitTextLines(pdfSafe(`Filtros: ${subtitle}`), PAGE.w - PAGE.margin * 2, measure('normal'), { sizes: [7] })
      text(f.lines[0], PAGE.margin, 59.6, { size: 7, color: C.navy })
    }
  }

  // ---- Pie: franja rosa/amarilla, 3 bloques configurables y «Página X de Y» --------
  // F5c: el botón de paginación pasa de 35 a 41 mm (dos flechas); los bloques ceden ese ancho
  const ITEMS = { x: PAGE.margin, w: 147 }
  const PILL = { x: 159, y: 278.5, w: 41, h: 11 }
  // V7 · FASE 5: 4.º bloque «Pedidos al Número» + número (después de «Atención personalizada»)
  const footerItems = footerLayout([...brand.footer, wa ? `${wa.footerLabel} ${wa.display}` : ''], { x: ITEMS.x, width: ITEMS.w }).map((it) => ({
    ...it,
    fit: it.slot === 3 ? fitWhatsappFooter(wa, it.w - 15, measure('bold')) : fitFooterText(it.text, it.w - 13.5, measure('bold')),
  }))
  const FOOTER_ICONS = [icon.shield, icon.truck, icon.chat, (x, y) => icon.whatsapp(x, y, 3.5)]
  // F5c: flecha de paginación (‹ o ›) en un círculo; sin destino se ve apagada
  const pageArrow = (cx, cy, dir, enabled) => {
    fill(enabled ? C.white : C.pinkSoft)
    doc.circle(cx, cy, 3.1, 'F')
    stroke(enabled ? C.pink : C.white, 0.6)
    const d = dir === 'next' ? 1 : -1
    doc.lines([[1.2 * d, 1.2], [-1.2 * d, 1.2]], cx - 0.5 * d, cy - 1.2, [1, 1], 'S')
  }
  const wave = (y0, amp, color, period = 35) => {
    const segs = []
    const n = Math.ceil(PAGE.w / period)
    for (let i = 0; i < n; i++) segs.push([period / 3, -amp, (2 * period) / 3, amp, period, 0])
    segs.push([0, PAGE.h - y0 + amp], [-n * period, 0])
    fill(color)
    doc.lines(segs, 0, y0, [1, 1], 'F', true)
  }
  const footer = (n) => {
    wave(FOOTER_TOP + 3, 2.2, C.pinkLight)
    wave(292.5, 1.4, C.yellow, 28)
    const cy = 283.6
    footerItems.forEach((it, i) => {
      if (i > 0) {
        stroke([170, 120, 150], 0.3)
        doc.line(it.x, cy - 5.2, it.x, cy + 5.2)
      }
      const isWa = it.slot === 3
      const icx = it.x + (isWa ? 7.4 : 6.5)
      if (isWa) {
        // F5c: botón de borde verde (fondo blanco), ícono verde y texto negro; todo el botón abre el chat
        fill(C.white)
        stroke(C.green, 0.6)
        doc.roundedRect(it.x + 1.8, cy - 6.2, it.w - 2.6, 12.4, 3.2, 3.2, 'FD')
      } else {
        fill(C.white)
        doc.circle(icx, cy, 4.6, 'F')
      }
      FOOTER_ICONS[it.slot](icx, cy)
      const lh = it.fit.size * PT * 1.15
      const first = cy - (lh * it.fit.lines.length) / 2 + lh * 0.78
      it.fit.lines.forEach((l, k) => text(l, it.x + 13, first + k * lh, { size: it.fit.size, style: 'bold', color: isWa ? C.black : C.navy }))
      if (isWa) link(it.x + 1.8, cy - 6.2, it.w - 2.6, 12.4, wa.url)
    })
    // F5c: ‹ Página X de Y › — ‹ (tercio izquierdo) = anterior; texto y › = siguiente; página completa (/Fit)
    fill(C.pink)
    doc.roundedRect(PILL.x, PILL.y, PILL.w, PILL.h, PILL.h / 2, PILL.h / 2, 'F')
    const ay = PILL.y + PILL.h / 2
    const prev = prevPageOf(n, pages)
    const next = nextPageOf(n, pages)
    pageArrow(PILL.x + 4.8, ay, 'prev', prev !== null)
    pageArrow(PILL.x + PILL.w - 4.8, ay, 'next', next !== null)
    const label = fitTextLines(pageLabel(n, pages), PILL.w - 17.5, measure('bold'), { sizes: [8, 7.5, 7, 6.5] })
    text(label.lines[0], PILL.x + PILL.w / 2, ay + 1.1, { size: label.size, style: 'bold', color: C.white, align: 'center' })
    const split = PILL.w / 3
    if (prev !== null) doc.link(PILL.x, PILL.y, split, PILL.h, { pageNumber: prev, magFactor: 'Fit' })
    if (next !== null) doc.link(PILL.x + split, PILL.y, PILL.w - split, PILL.h, { pageNumber: next, magFactor: 'Fit' })
  }

  // ---- Fichas --------------------------------------------------------------
  const cardW = (PAGE.w - PAGE.margin * 2 - GRID.gapX * (GRID.cols - 1)) / GRID.cols
  const cardH = (GRID.bottom - GRID.top - GRID.gapY * (GRID.rows - 1)) / GRID.rows
  const IMG_W = 35

  // Texto con ajuste de línea y límite (líneas y borde inferior de la ficha); recorta con «...».
  const lines = (txt, x, y, width, { size = 7, style = 'normal', color = C.ink, max = 2, leading = 1.22, maxY = Infinity, preSplit = null } = {}) => {
    if (!txt && !preSplit) return y
    const lh = size * PT * leading
    const fit = Math.max(0, Math.min(max, Math.floor((maxY - y) / lh + 1e-6)))
    if (!fit) return y
    let ls = preSplit || wrapText(pdfSafe(txt), width, (t) => measure(style)(t, size))
    if (ls.length > fit) {
      ls = ls.slice(0, fit)
      let last = ls[fit - 1]
      while (last && measure(style)(`${last}...`, size) > width) last = last.slice(0, -1).trimEnd()
      ls[fit - 1] = `${last}...`
    }
    doc.setFont(FONT, style).setFontSize(size).setTextColor(...color)
    ls.forEach((l, i) => doc.text(l, x, y + lh * (i + 1) - lh * 0.25))
    return y + lh * ls.length
  }

  const card = (e, img, x, y) => {
    fill(C.white)
    stroke(C.border, 0.6)
    doc.roundedRect(x, y, cardW, cardH, 4, 4, 'FD')

    // Foto principal a la izquierda (proporción conservada) o alternativa «Sin imagen»
    const ix = x + 2.5
    const iy = y + 2.5
    const ih = cardH - 5
    fill(C.imgBg)
    doc.roundedRect(ix, iy, IMG_W, ih, 3, 3, 'F')
    if (img) {
      const k = Math.min((IMG_W - 1) / img.w, (ih - 1) / img.h)
      doc.addImage(img.data, img.format || 'JPEG', ix + (IMG_W - img.w * k) / 2, iy + (ih - img.h * k) / 2, img.w * k, img.h * k, undefined, 'FAST')
    } else {
      icon.gift(ix + IMG_W / 2, iy + ih / 2 - 2.5, 1.15)
      text('Sin imagen', ix + IMG_W / 2, iy + ih / 2 + 7, { size: 6.5, color: C.soft, align: 'center' })
    }

    // Insignia real de condición u oferta (la misma de V6) sobre la esquina de la foto
    if (e.condition) {
      const b = fitTextLines(pdfSafe(e.condition), IMG_W - 5, measure('bold'), { sizes: [6] })
      const bw = measure('bold')(b.lines[0], 6) + 3.6
      fill(C.navy)
      doc.roundedRect(ix + 1.2, iy + 1.2, bw, 4.4, 2.2, 2.2, 'F')
      text(b.lines[0], ix + 1.2 + 1.8, iy + 1.2 + 3.05, { size: 6, style: 'bold', color: C.white })
    }

    // Texto de la ficha
    const tx = ix + IMG_W + 3.5
    const tw = x + cardW - 3 - tx
    const maxY = y + cardH - 2
    // F5c: con enlace, la última línea del nombre deja lugar para el ↗
    const nameIcon = (size) => (e.url ? 1.3 + size * PT * 0.72 : 0)
    const name = fitTextWithTrailing(pdfSafe(e.name), tw, measure('bold'), { maxLines: 2, sizes: [9.5, 9, 8.5] }, nameIcon(9.5))
    let ty = y + 3
    const nameTop = ty
    ty = lines(null, tx, ty, tw, { size: name.size, style: 'bold', color: C.navy, max: 2, maxY, preSplit: name.lines })
    // V7 · FASE 5: todo el nombre (y su ↗) enlaza a la ficha pública del producto
    if (e.url && ty > nameTop) {
      const nlh = name.size * PT * 1.22
      const lastW = measure('bold')(name.lines[name.lines.length - 1], name.size)
      const base = nameTop + nlh * name.lines.length - nlh * 0.25
      icon.extLink(tx + lastW + 1.3, base - 0.15, name.size * PT * 0.72)
      const widest = Math.max(...name.lines.map((l) => measure('bold')(l, name.size)), lastW + nameIcon(name.size))
      link(tx, nameTop, widest, ty - nameTop, e.url)
    }
    // Precio vigente en rojo (+ precio anterior tachado si hay oferta o promoción vigente)
    const py = ty + 5.4
    text(e.price, tx, py, { size: 13, style: 'bold', color: C.red })
    if (e.strikePrice) {
      const pw = measure('bold')(e.price, 13)
      const sw = measure('normal')(e.strikePrice, 8)
      const sameLine = pw + 2.5 + sw <= tw
      const sx = sameLine ? tx + pw + 2.5 : tx
      const sy = sameLine ? py : py + 3.4
      text(e.strikePrice, sx, sy, { size: 8, color: C.soft })
      stroke(C.soft, 0.25)
      doc.line(sx, sy - 1, sx + sw, sy - 1)
      ty = sameLine ? py + 1 : sy + 0.8
    } else ty = py + 1
    if (e.offer) ty = lines(e.offer, tx, ty, tw, { size: 6.8, style: 'bold', color: C.coral, max: 2, maxY })
    // V7 · FASE 5: «Desc. Catálogo PDF» (máx. 4 líneas). Se acorta para que Edad, Variante y Dimensión quepan.
    if (e.catalogDesc) {
      const after = cardTailHeight(e, tw, measure('normal'))
      ty = lines(e.catalogDesc, tx, ty + 0.3, tw, { size: 6.8, color: C.ink, max: 4, maxY: maxY - after })
    }
    if (e.age) ty = lines(`Edad: ${e.age}`, tx, ty + 0.3, tw, { size: 7, color: C.ink, max: 2, maxY })
    if (e.variant) ty = lines(`Variante: ${e.variant}`, tx, ty + 0.3, tw, { size: 7, color: C.ink, max: 2, maxY })
    if (e.dimensions) lines(`Dimensión: ${e.dimensions}`, tx, ty + 0.3, tw, { size: 7, color: C.soft, max: 1, maxY })
  }

  for (let page = 0; page < pages; page++) {
    if (page > 0) doc.addPage()
    background()
    header()
    entries.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE).forEach((e, k) => {
      const col = k % GRID.cols
      const row = Math.floor(k / GRID.cols)
      card(e, images[page * PER_PAGE + k], PAGE.margin + col * (cardW + GRID.gapX), GRID.top + row * (cardH + GRID.gapY))
    })
    footer(page + 1)
  }
  onProgress?.({ step: 'done' })
  return doc
}
