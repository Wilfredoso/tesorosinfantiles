// V7-M3 — Detección de productos en el texto de una publicación (funciones puras, sin red).
// Propone 0, 1 o N candidatos. NUNCA inventa: lo que no está en el texto queda vacío y se marca
// para revisión (p. ej. «sin_precio»). Todo candidato pasa por revisión humana (M4) antes de importarse (M5).
//
// Patrones reales de la página (ver tests/metaDetect.test.mjs):
//   · Lista de títulos con emoji o viñeta al inicio («🩷🦛Te Amo, Mamá» …), a veces tras «Títulos:».
//   · Lista en la misma línea: «Pequeñas Aventuras: La granja, Unicornios, Números y Letras. (4 libros)».
//   · Colección que no se vende por separado («No se vende separado») → 1 solo producto.
//   · Bloques de características compartidas (Tamaño, Tapa, Páginas, Edad…) y líneas de entrega.
import { createHash } from 'node:crypto'

// v2 (M4): distingue «lista de productos» de «lista del contenido de UN producto» (estuche, biblioteca, libro
// con N cuentos…), las líneas en blanco separan listas y se respeta la estructura confirmada a mano.
// v3 (M5): «🩷 Colección Animales: tiene 6 mini libros (bosque, granja…)» es UN producto con su contenido;
// productos con la misma viñeta separados por líneas en blanco siguen siendo la misma lista.
export const DETECTOR_VERSION = 5
export const AGE_GROUPS = ['0-12 meses', '1-2 años', '2-3 años', '3-4 años', '4-5 años', '5-6 años']
const AGE_RANGES = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]]
const MAX_NAME = 120

// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------
export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Quita emojis, viñetas y guiones del inicio y del final; normaliza espacios y « ,».
export function cleanLine(s) {
  return String(s ?? '')
    .replace(/^[^\p{L}\p{N}¿¡"«(]+/u, '')
    .replace(/[\s\p{Extended_Pictographic}\p{Emoji_Modifier}️‍⁠⃣•·*]+$/u, '')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}️‍⁠⃣]/gu, ' ')
    .replace(/\s+([.,;:!?)])/g, '$1')
    .replace(/\(\s+/g, '(')
    .replace(/\s+,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

const hasLeadingMarker = (raw) => /^\s*[^\p{L}\p{N}¿¡"«(\s]/u.test(raw)
const words = (s) => s.split(/\s+/).filter(Boolean).length

const RE = {
  delivery: /^(entregas?|env[ií]os?|se deja|se env[ií]a|hacemos env[ií]os|retiro|delivery|consultas?|pedidos?|whatsapp|inbox|escr[ií]benos|m[aá]s informaci[oó]n|info\b)/i,
  deliveryAnywhere: /(plaza col[oó]n|paqueter[ií]a|a nivel nacional|env[ií]os nacionales|coordinando)/i,
  attribute:
    /^(?:(?:un|una|el|la|los|las)\s+)?(tomo|troquelad[oa]s?|\d+\s*(?:melod[ií]as|canciones|cuentos|relatos)\b|tama[ñn]o|medidas?|dimensi[oó]n(es)?|volumen|tapa|interiores?|hojas|p[aá]ginas?|n[uú]mero de p[aá]ginas|\d+\s*(p[aá]ginas?|l[aá]minas?|piezas|stickers|botones|sonidos|hojas)|edad|a partir de|desde los|recomendad[oa]|formato|interacci[oó]n|incluye|material(es)?|con estampado|estampado|bellas ilustraciones|ilustraciones|encuadernaci[oó]n|idioma|autor|editorial|marca|peso|bater[ií]as|funciona con|colores?\s*:|tallas?\b)/i,
  header: /^(t[ií]tulos|colecci[oó]n|modelos|opciones|disponibles|variedades|incluye)\b|:\s*$/i,
  price: /(?:bs\.?|bob|\$us?)\s*\d|\d+(?:[.,]\d{1,2})?\s*(?:bs\b|bolivianos)|\bprecio\b/i,
  setSignal: /no se vende(?:n)? (?:por )?separad|s[oó]lo (?:en|como) (?:set|paquete|combo|colecci[oó]n)|se vende(?:n)? (?:juntos|en (?:set|paquete|combo))|precio por (?:el )?(?:set|paquete|combo|colecci[oó]n)/i,
  each: /c\/u|cada uno|cada una|c\/una|cada libro|cada juguete/i,
  count: /\b(\d{1,2})\s+(?:\p{L}+\s+)?(libros|juguetes|modelos|t[ií]tulos|unidades|peluches|cuentos|piezas distintas)\b/iu,
  used: /\b(usad[oa]s?|seminuev[oa]s?|de segunda)\b/i,
}

// ¿La lista es de varios productos o es el CONTENIDO de un solo producto? Se cuentan señales de cada lado.
// [expresión, peso]: una frase explícita de contenedor («este set incluye…», «títulos que incluye el estuche») pesa doble.
const SINGLE_SIGNALS = [
  [/\b(estuche|biblioteca|caja contenedora|caja|libritos|cuentitos|alberga|todo en uno)\b/i, 1],
  [/\b(este|el) (set|pack|kit|estuche|combo) (incluye|contiene|trae)\b|\bincluye el (estuche|set|pack|kit)\b|\bt[ií]tulos que incluye\b/i, 2],
  [/\b(este|el|un) (libro|volumen|tomo|juguete|xil[oó]fono)\b/i, 1],
  [/\b\d{1,2}\s+(?:\p{L}+\s+)?(cuentos|relatos|historias|canciones|melod[ií]as|colores|personajes|libritos|cuentitos)\b/iu, 1],
]
const MULTI_SIGNALS = [
  [/\bcada (uno|una|libro|juguete|t[ií]tulo)\b|\bc\/u\b/i, 1],
  [/\bt[ií]tulos disponibles\b|\bdisponibles en (esta|la) serie\b|\bse venden? por separado\b|\ba elecci[oó]n\b|\belige (el|tu)\b/i, 2],
  [/\b(estos|los) (libros|juguetes|t[ií]tulos)\b/i, 1],
  [/\b\d{1,2}\s+(?:\p{L}+\s+)?(libros|juguetes|modelos|peluches)\b/iu, 1],
]
const score = (signals, t) => signals.reduce((n, [re, w]) => n + (re.test(t) ? w : 0), 0)
export function structureEvidence(text) {
  const t = String(text ?? '')
  return { single: score(SINGLE_SIGNALS, t), multi: score(MULTI_SIGNALS, t) }
}

const PRODUCT_NOUN = /\b(libros?|cuentos?|juguetes?|peluches?|rompecabezas|puzzle|set|colecci[oó]n|kit|pack|combo|mu[ñn]ec[oa]s?|carros?|autos?|pelotas?|cubos?|bloques|lego|tablet|crayon(?:es|as)?|plastilina|mochilas?|cartucheras?|cuadernos?|marcadores|l[aá]pices|stickers|did[aá]ctic[oa]s?|montessori|sonajer[oa]s?|mordedor(?:es)?|biblias?|disfraz|pizarra)\b/i

// ---------------------------------------------------------------------------
// Datos (precio, edad, medidas, categoría, variante)
// ---------------------------------------------------------------------------
export function parsePrices(text) {
  const out = []
  const re = /(?:bs\.?|bob|\$us?)\s*(\d{1,5}(?:[.,]\d{1,2})?)|(\d{1,5}(?:[.,]\d{1,2})?)\s*(?:bs\b|bolivianos)|precio\s*:?\s*(\d{1,5}(?:[.,]\d{1,2})?)/gi
  let m
  while ((m = re.exec(String(text ?? '')))) {
    const v = Number((m[1] || m[2] || m[3]).replace(',', '.'))
    if (Number.isFinite(v) && v > 0) out.push(v)
  }
  return out
}

// V7 · FASE 1: edad mínima y máxima en meses. «desde 18 meses» → { min: 18, max: null } · «3-4 años» → { min: 36, max: 48 }
// «0 a 12 meses» → { min: 0, max: 12 }. Sin edad → null.
export function parseAgeRange(text) {
  const t = fold(text)
  const num = (s) => Number(String(s).replace(',', '.'))
  const months = (v, u) => Math.round(/mes/.test(u) ? v : v * 12)
  const range = /(\d+(?:[.,]\d+)?)\s*(?:-|a|hasta)\s*(\d+(?:[.,]\d+)?)\s*(meses|anos)/.exec(t)
  if (range) {
    const min = months(num(range[1]), range[3])
    const max = months(num(range[2]), range[3])
    return min >= 0 && max > min && max <= 216 ? { min, max } : null
  }
  const single = /(\d+(?:[.,]\d+)?)\s*(meses|anos|mes|ano)/.exec(t)
  if (!single) return null
  const min = months(num(single[1]), single[2])
  return min >= 0 && min <= 216 ? { min, max: null } : null // «desde X», «X en adelante», «mínima X»: sin límite
}

// Edad mínima o rango → grupos de la tienda (V3; se conserva como respaldo en age_groups). «desde 18 meses», «2 años en adelante», «3-4 años», «edad mínima: 2 años»
export function parseAge(text) {
  const t = fold(text)
  const num = (s) => Number(String(s).replace(',', '.'))
  const unit = (v, u) => (/mes/.test(u) ? v / 12 : v)
  let lo = null
  let hi = null
  const range = /(\d+(?:[.,]\d+)?)\s*(?:-|a|hasta)\s*(\d+(?:[.,]\d+)?)\s*(meses|anos)/.exec(t)
  if (range) {
    lo = unit(num(range[1]), range[3])
    hi = unit(num(range[2]), range[3])
  } else {
    const single = /(\d+(?:[.,]\d+)?)\s*(meses|anos|mes|ano)/.exec(t)
    if (!single) return null
    lo = unit(num(single[1]), single[2])
    hi = 6 // «desde X», «X en adelante», «mínima X» y la cifra sola se toman como edad mínima
  }
  if (!(lo >= 0) || hi <= lo) return null
  const groups = AGE_GROUPS.filter((_, i) => AGE_RANGES[i][0] < hi && AGE_RANGES[i][1] > lo)
  return groups.length ? groups : null
}

// «Tamaño: 22.5 x 21.5 cm» → { width: 22.5, length: 21.5 } (en cm; mm se convierten)
export function parseDimensions(text) {
  const m = /(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:cm|mm)?\s*[x×]\s*(\d{1,3}(?:[.,]\d{1,2})?)\s*(cm|mm)?/i.exec(String(text ?? ''))
  if (!m) return null
  const k = /mm/i.test(m[3] || '') ? 0.1 : 1
  const a = Math.round(Number(m[1].replace(',', '.')) * k * 100) / 100
  const b = Math.round(Number(m[2].replace(',', '.')) * k * 100) / 100
  return a > 0 && b > 0 ? { width: a, length: b } : null
}

const CATEGORY_HINTS = [
  ['Libros', /\b(libros?|cuentos?|p[aá]ginas|tapa dura|lectura|biblia|troquelad[oa]s?)\b/gi],
  ['Juguetes', /\b(juguetes?|peluches?|mu[ñn]ec[oa]s?|carros?|autos?|pelotas?|bloques|lego|pistas?)\b/gi],
  ['Material Escolar', /\b(crayon(?:es|as)?|colores|cuadernos?|mochilas?|cartucheras?|plastilina|marcadores|l[aá]pices|tijeras)\b/gi],
  ['Aprendizaje y Desarrollo', /\b(did[aá]ctic[oa]s?|montessori|educativ[oa]s?|aprendizaje|motricidad|rompecabezas|encaje|sensorial)\b/gi],
]
export function categoryHint(text) {
  const scores = CATEGORY_HINTS.map(([name, re]) => [name, (String(text ?? '').match(re) || []).length])
  scores.sort((a, b) => b[1] - a[1])
  return scores[0][1] > 0 && scores[0][1] > scores[1][1] ? scores[0][0] : null
}

export function parseVariant(text) {
  const talla = /\btallas?\s*:?\s*([\p{L}\p{N} ,/.-]{1,40})/iu.exec(text)
  if (talla) return `Talla ${talla[1].trim().replace(/[.,]$/, '')}`
  const colores = /\bcolores?(?: disponibles)?\s*:\s*([^\n]{1,80})/i.exec(text)
  if (colores) return colores[1].replace(/[\p{Extended_Pictographic}️]/gu, '').replace(/\s+y\s+/g, ', ').trim()
  return null
}

// ---------------------------------------------------------------------------
// Clasificación de líneas
// ---------------------------------------------------------------------------
export function classifyLine(raw) {
  const text = cleanLine(raw)
  if (!text) return { type: 'blank', raw, text }
  if (RE.setSignal.test(text)) return { type: 'set_signal', raw, text }
  if (RE.delivery.test(text) || (RE.deliveryAnywhere.test(text) && words(text) <= 8)) return { type: 'delivery', raw, text }
  if (RE.attribute.test(text)) return { type: 'attribute', raw, text }
  const marker = hasLeadingMarker(raw)
  // «🩷 Colección Animales: tiene 6 mini libros (bosque, granja, …)» → producto con descripción propia
  const described = marker && /^([^:()]{3,60}?)\s*:\s*((?:tiene|incluye|trae|contiene|con)\b.*)$/i.exec(text)
  if (described && !RE.attribute.test(described[1])) return { type: 'item', raw, text, name: described[1].trim(), detail: described[2].trim(), marker: markerOf(raw) }
  const sentence = text.length > 75 || (/[.!?]$/.test(text) && words(text) > 7)
  if (sentence) return { type: 'sentence', raw, text }
  if (RE.header.test(text) && words(text) <= 8) return { type: 'header', raw, text }
  if (RE.price.test(text) && !/\p{L}{3,}/u.test(text.replace(/precio|bs|bolivianos/gi, ''))) return { type: 'price', raw, text }
  return marker ? { type: 'item', raw, text, marker: markerOf(raw) } : { type: 'title', raw, text }
}

// Viñeta de una línea (emojis o signos antes de la primera letra), para unir listas cortadas por líneas en blanco
export const markerOf = (raw) => (/^\s*([^\p{L}\p{N}¿¡"«(]*)/u.exec(String(raw ?? ''))?.[1] || '').replace(/[\s\uFE0F\u200D\u2060]/g, '')

// «tiene 6 mini libros (bosque, granja y bebés)» → «Incluye: bosque, granja, bebés.»
function detailText(detail) {
  const inParens = /\(([^)]{3,})\)/.exec(detail || '')
  if (inParens) {
    const parts = inParens[1].split(/\s*,\s*|\s+y\s+/).map((x) => x.trim()).filter(Boolean)
    const head = cleanLine(detail.slice(0, inParens.index)).replace(/[:.]$/, '')
    return [head && `${head[0].toUpperCase()}${head.slice(1)}.`, `Incluye: ${parts.join(', ')}.`].filter(Boolean).join(' ')
  }
  const d = cleanLine(detail || '')
  return d ? `${d[0].toUpperCase()}${d.slice(1)}` : null
}

// «Pequeñas Aventuras: La granja, Unicornios, Números y Letras. (4 libros)» → prefijo + ítems
export function inlineList(text) {
  const m = /^(.{3,60}?):\s*(.+?)[.\s]*(?:\((\d{1,2})\s*\p{L}*\))?\s*$/u.exec(cleanLine(text).replace(/[.]\s*(?=\()/, ' '))
  if (!m) return null
  const items = m[2]
    .replace(/[.]+$/, '')
    .split(/\s*,\s*|\s+y\s+|\s+e\s+(?=[iIhH])/)
    .map((s) => s.trim())
    .filter((s) => s && /\p{L}/u.test(s) && words(s) <= 6)
  if (items.length < 2) return null
  const count = m[3] ? Number(m[3]) : null
  if (count && count !== items.length) return null
  if (!count && items.length < 3) return null // sin «(N libros)», exige al menos 3 para no confundir con un subtítulo
  return { prefix: m[1].trim(), items, count }
}

const fingerprintOf = (name, ordinal) => createHash('sha256').update(`${fold(name).replace(/[^a-z0-9]+/g, ' ').trim()}|${ordinal}`).digest('hex').slice(0, 32)
const tokens = (s) => fold(s).split(/[^a-z0-9]+/).filter((t) => t.length >= 3)
const trimName = (s) => (s.length > MAX_NAME ? s.slice(0, MAX_NAME).replace(/\s+\S*$/, '') : s)
const stripPrice = (s) =>
  cleanLine(String(s).replace(/(?:precio\s*:?\s*)?(?:bs\.?|bob|\$us?)\s*\d{1,5}(?:[.,]\d{1,2})?|\d{1,5}(?:[.,]\d{1,2})?\s*(?:bs\b|bolivianos)/gi, '').replace(/[-–—:|]\s*$/, ''))

// ---------------------------------------------------------------------------
// Detección principal
// ---------------------------------------------------------------------------
// item: { id, message, media: [{ id, type, description }] } → { kind, reason, candidates[], unassignedPhotoIds[] }
// «A y B: …», «A, B y C: …» al inicio de la publicación → nombres de varios productos (solo si se confirmó «Varios»)
export function titleList(text) {
  const m = /^(.{3,160}?)\s*:\s*\S/.exec(String(text ?? '').trim())
  if (!m) return null
  const parts = m[1]
    .split(/\s*,\s*|\s+y\s+|\s+e\s+(?=[iíIÍ])/)
    .map((x) => x.trim())
    .filter((x) => x.length >= 3)
  return parts.length >= 2 && parts.length <= 6 ? parts : null
}

// Líneas elegidas tal como se escribieron (con emojis), separadas por una línea en blanco donde el texto tenía párrafos
export function buildDescription(lines, include) {
  const out = []
  let gap = false
  for (const l of lines) {
    if (l.type === 'blank') {
      gap = out.length > 0
      continue
    }
    if (!include(l)) continue
    if (gap) out.push('')
    out.push(String(l.raw).replace(/[ \t]{2,}/g, ' ').trim())
    gap = false
  }
  return out.join('\n')
}

export function detectProducts(item, opts = {}) {
  const message = String(item?.message ?? '')
  const photos = (item?.media || []).filter((m) => m.type === 'photo' && m.id)
  const photoIds = photos.map((p) => p.id)
  if (!message.trim()) return { kind: 'none', reason: 'Publicación sin texto', candidates: [], unassignedPhotoIds: photoIds }

  const lines = message.split(/\r?\n/).map(classifyLine)
  const content = lines.filter((l) => l.type !== 'blank')
  const prices = parsePrices(content.filter((l) => l.type !== 'delivery').map((l) => l.text).join('\n'))
  const isSet = content.some((l) => l.type === 'set_signal')
  const attrs = content.filter((l) => l.type === 'attribute')
  const attrText = attrs.map((l) => l.text).join('\n')
  const allText = content.map((l) => l.text).join('\n')

  // ¿Es una publicación de producto?
  const hasSignals = prices.length || attrs.length || PRODUCT_NOUN.test(allText) || content.some((l) => l.type === 'item')
  if (!hasSignals) return { kind: 'none', reason: 'No parece una publicación de producto', candidates: [], unassignedPhotoIds: photoIds }

  // Bloques de ítems consecutivos (≥ 2); se prefiere el que sigue a un encabezado
  // (las líneas en blanco cortan la lista; el encabezado puede estar justo antes)
  // (las líneas en blanco cortan la lista, salvo que el siguiente ítem tenga la misma viñeta que el anterior)
  const blocks = []
  let cur = null
  let prev = null
  let gap = false
  for (const l of lines) {
    if (l.type === 'item') {
      const last = cur?.lines[cur.lines.length - 1]
      if (cur && gap && !(last?.marker && last.marker === l.marker && (last.detail != null) === (l.detail != null))) {
        blocks.push(cur)
        cur = null
      }
      if (!cur) cur = { lines: [], afterHeader: prev?.type === 'header' }
      cur.lines.push(l)
      gap = false
    } else if (l.type === 'blank') {
      if (cur) gap = true
    } else if (cur) {
      blocks.push(cur)
      cur = null
      gap = false
    }
    if (l.type !== 'blank') prev = l
  }
  if (cur) blocks.push(cur)
  const listBlocks = blocks.filter((b) => b.lines.length >= 2)
  listBlocks.sort((a, b) => Number(b.afterHeader) - Number(a.afterHeader) || b.lines.length - a.lines.length)

  // Lista en una sola línea (solo si no hay bloque de ítems)
  let inline = null
  if (!listBlocks.length) for (const l of content.slice(0, 3)) if ((inline = inlineList(l.raw))) break

  const countMatch = RE.count.exec(allText)
  const expected = countMatch ? Number(countMatch[1]) : null

  // Descripción compartida: frases y características (sin entregas ni ítems)
  const usedItems = new Set(listBlocks[0]?.lines || [])
  // V7-M5d: la descripción conserva los emojis y los párrafos (líneas en blanco) del texto original
  const description = buildDescription(lines, (l) => ['title', 'sentence', 'attribute', 'header'].includes(l.type) && !usedItems.has(l))
  const shared = {
    description: description.slice(0, 2000) || null,
    age_groups: parseAge(attrs.filter((l) => /edad|meses|a[ñn]os|desde|partir/i.test(l.text)).map((l) => l.text).join(' ')) || [],
    age: parseAgeRange(attrs.filter((l) => /edad|meses|a[ñn]os|desde|partir/i.test(l.text)).map((l) => l.text).join(' ')),
    // La caja o el estuche manda (un set de libritos de 7 × 7 cm se guarda con la medida de la caja)
    dimensions:
      parseDimensions(attrs.filter((l) => /caja|estuche/i.test(l.text)).map((l) => l.text).join(' ')) ||
      parseDimensions(attrs.filter((l) => /tama[ñn]o|medida|volumen|dimensi/i.test(l.text)).map((l) => l.text).join(' ') || attrText),
    category_hint: categoryHint(allText),
    condition: RE.used.test(allText) ? 'Usado' : 'Nuevo',
    variant: parseVariant(attrText),
  }
  const firstTitle = content.find((l) => l.type === 'title' || l.type === 'header' || l.type === 'item' || l.type === 'sentence')
  const issuesFromStructure = []

  // Estructura: confirmada a mano (M4) > «no se vende separado» > balance de señales
  const structure = opts.structure || null
  if (structure === 'none') return { kind: 'none', reason: 'Confirmado a mano: sin productos', candidates: [], unassignedPhotoIds: photoIds, confirmed: true }
  const list = listBlocks[0] || null
  const ev = structureEvidence(allText)
  // Cada ítem trae su propio contenido («Colección Animales: tiene 6 mini libros (…)») → son productos distintos
  if (list && list.lines.filter((l) => l.detail).length >= 2) ev.multi += 3
  const linePrices = list ? list.lines.filter((l) => parsePrices(l.text).length).length : 0
  const contents = !isSet && !!(list || inline) && ev.single > ev.multi + (linePrices >= 2 ? 1 : 0)
  const asSingle = structure === 'single' || (structure !== 'multi' && (isSet || contents))
  const firstName = content.find((l) => ['title', 'header', 'item'].includes(l.type)) || firstTitle
  const nameOf = (l) => trimName(stripPrice(l?.text || '').replace(/[:.]\s*$/, ''))

  let kind
  let names = []
  // V7-M5b (punto 4): marcada «Varios productos» y sin lista, pero el título los nombra
  // («Fábulas de Animales y Fábulas de la Granja: dos hermosos libros…» → 2 productos)
  const titled = structure === 'multi' && !list && !inline ? titleList(content[0]?.text) : null
  if (titled) {
    kind = 'multi'
    names = titled.map((n) => ({ name: trimName(n), segment: content[0].raw, confident: true, price: null }))
  } else if (structure === 'multi' && !list && !inline) {
    kind = 'single'
    names = [{ name: nameOf(firstName), segment: firstName?.raw || '', confident: false, price: null }]
    issuesFromStructure.push('lista_no_encontrada')
  } else if (asSingle && (list || inline)) {
    kind = 'set'
    const name = nameOf(firstName)
    names = [{ name, segment: firstName?.raw || '', confident: name.length >= 3, price: null }]
    const contentsList = list ? list.lines.map((l) => stripPrice(l.text)) : inline.items
    shared.description = [`Incluye: ${contentsList.join(', ')}.`, shared.description].filter(Boolean).join('\n')
    if (!isSet && !structure) issuesFromStructure.push('confirmar_estructura')
  } else if (isSet || (!listBlocks.length && !inline)) {
    kind = isSet ? 'set' : 'single'
    // V7-M5b: si el texto empieza con «Nombre: frase…», el nombre es lo que va antes de los dos puntos
    const lead = content[0]?.type === 'sentence' ? /^(.{3,80}?)\s*:\s*\S/.exec(stripPrice(content[0].text)) : null
    const t = lead ? content[0] : content.find((l) => l.type === 'title' || l.type === 'header') || firstTitle
    const name = lead ? trimName(lead[1]) : trimName(stripPrice(t?.text || '').replace(/:\s*$/, ''))
    names = [{ name, segment: t?.raw || '', confident: !!lead || (!!t && t.type !== 'sentence' && name.length >= 3), price: null }]
    // V7-M5d: en un solo producto, las líneas con viñeta sueltas («💖A los niños les encantan los cuentos.») también son descripción
    const inList = new Set(isSet ? listBlocks[0]?.lines || [] : [])
    shared.description = buildDescription(lines, (l) => ['title', 'sentence', 'attribute', 'header', 'item'].includes(l.type) && !inList.has(l)).slice(0, 2000) || null
    if (isSet && listBlocks[0] && !shared.description?.startsWith('Incluye:')) shared.description = [`Incluye: ${listBlocks[0].lines.map((l) => stripPrice(l.text)).join(', ')}.`, shared.description].filter(Boolean).join('\n')
  } else if (listBlocks.length) {
    kind = 'multi'
    if (!structure && ev.single > 0 && ev.single >= ev.multi) issuesFromStructure.push('confirmar_estructura')
    names = listBlocks[0].lines.map((l) => {
      const p = parsePrices(l.text)
      return { name: trimName(stripPrice(l.name || l.text)), segment: l.raw, confident: true, price: p[0] ?? null, detail: l.detail ? detailText(l.detail) : null }
    })
  } else {
    kind = 'multi'
    names = inline.items.map((it) => ({ name: trimName(`${inline.prefix}: ${it}`), segment: content[0].raw, confident: true, price: null }))
  }

  // Precio por candidato
  const issuesCommon = [...issuesFromStructure]
  const globalPrices = prices.filter((p) => !names.some((n) => n.price === p))
  if (kind === 'multi') {
    for (const n of names) {
      if (n.price == null && globalPrices.length === 1 && RE.each.test(allText)) n.price = globalPrices[0]
    }
    if (names.some((n) => n.price == null) && globalPrices.length === 1 && !RE.each.test(allText)) issuesCommon.push('precio_compartido')
    const ownContents = names.filter((n) => n.detail).length >= 2 // «tiene 6 mini libros» es de cada producto, no la cantidad de productos
    if (expected && expected !== names.length && !ownContents) issuesCommon.push('conteo_no_coincide')
    if (expected && expected === names.length && /colecci[oó]n|pack|set|combo/i.test(allText)) issuesCommon.push('puede_ser_coleccion')
  } else if (names[0]) {
    names[0].price = prices.length ? prices[0] : null
    if (new Set(prices).size > 1) issuesCommon.push('varios_precios')
  }

  // Fotos: por la descripción de cada foto (si coincide con un nombre); con 1 candidato, todas; si no, sin asignar
  const assigned = names.map(() => [])
  const remaining = []
  for (const p of photos) {
    const pt = tokens(p.description || '')
    let best = -1
    let bestScore = 0
    if (pt.length && names.length > 1) {
      names.forEach((n, i) => {
        const nt = tokens(n.name)
        const score = nt.length ? nt.filter((t) => pt.includes(t)).length / nt.length : 0
        if (score > bestScore) [best, bestScore] = [i, score]
      })
    }
    if (best >= 0 && bestScore >= 0.6) assigned[best].push(p.id)
    else remaining.push(p.id)
  }
  if (names.length === 1) assigned[0].push(...remaining.splice(0))
  const withoutPhotos = assigned.map((a, i) => (a.length ? null : i)).filter((i) => i != null)
  const suggestions = names.map(() => [])
  if (names.length > 1 && remaining.length && remaining.length === withoutPhotos.length) withoutPhotos.forEach((ci, k) => suggestions[ci].push(remaining[k]))

  const seen = new Map()
  const candidates = names.map((n, i) => {
    const issues = [...issuesCommon]
    if (n.price == null) issues.push('sin_precio')
    if (!photoIds.length) issues.push('sin_fotos')
    else if (!assigned[i].length) issues.push('fotos_por_asignar')
    if (!n.confident) issues.push('nombre_incierto')
    const status = issues.some((x) => ['conteo_no_coincide', 'precio_compartido', 'varios_precios', 'lista_no_encontrada'].includes(x))
      ? 'ambiguous'
      : issues.some((x) => ['sin_precio', 'sin_fotos', 'fotos_por_asignar', 'nombre_incierto'].includes(x))
        ? 'incomplete'
        : 'ready'
    const dupe = seen.get(fold(n.name)) || 0
    seen.set(fold(n.name), dupe + 1)
    return {
      ordinal: i + 1,
      fingerprint: fingerprintOf(n.name, dupe),
      kind,
      name: n.name || null,
      description: n.detail ? [n.detail, shared.description].filter(Boolean).join('\n').slice(0, 2000) : shared.description,
      price: n.price,
      age_groups: shared.age_groups,
      min_age_months: shared.age?.min ?? null,
      max_age_months: shared.age?.max ?? null,
      width_cm: shared.dimensions?.width ?? null,
      length_cm: shared.dimensions?.length ?? null,
      category_hint: shared.category_hint,
      condition: shared.condition,
      variant: shared.variant,
      photo_ids: assigned[i],
      suggested_photo_ids: suggestions[i],
      segment: n.segment.slice(0, 500),
      confidence: { name: n.confident ? 'alta' : 'baja', price: n.price != null ? 'alta' : 'ninguna', photos: assigned[i].length ? (names.length === 1 ? 'alta' : 'media') : 'ninguna' },
      issues,
      status,
    }
  })
  return { kind, reason: null, candidates, unassignedPhotoIds: remaining, confirmed: !!structure }
}

// Producto del catálogo de Meta: ya es 1 producto. Precio «Bs120.00», «BOB 120», «120.00 BOB».
export function detectCatalogProduct(item) {
  const name = trimName(cleanLine(item?.message || ''))
  const raw = String(item?.extra?.price ?? '')
  const m = /(\d{1,6}(?:[.,]\d{3})*(?:[.,]\d{1,2})?)/.exec(raw.replace(/\s/g, ''))
  let price = null
  if (m) {
    let s = m[1]
    if (/[.,]\d{3}[.,]/.test(s) || /^\d{1,3}[.,]\d{3}$/.test(s)) s = s.replace(/[.,](?=\d{3})/g, '')
    price = Number(s.replace(',', '.'))
    if (!(price > 0)) price = null
  }
  const photoIds = (item?.media || []).filter((x) => x.id).map((x) => x.id)
  const text = `${name}\n${item?.extra?.description || ''}`
  const issues = []
  if (price == null) issues.push('sin_precio')
  if (!photoIds.length) issues.push('sin_fotos')
  if (!name) issues.push('nombre_incierto')
  return {
    kind: 'catalog',
    reason: null,
    unassignedPhotoIds: [],
    candidates: [
      {
        ordinal: 1,
        fingerprint: fingerprintOf(name || item?.external_id || '', 0),
        kind: 'catalog',
        name: name || null,
        description: item?.extra?.description || null,
        price,
        age_groups: parseAge(text) || [],
        min_age_months: parseAgeRange(text)?.min ?? null,
        max_age_months: parseAgeRange(text)?.max ?? null,
        width_cm: null,
        length_cm: null,
        category_hint: categoryHint(text),
        condition: /used|usad/i.test(String(item?.extra?.condition || '')) ? 'Usado' : 'Nuevo',
        variant: parseVariant(text),
        photo_ids: photoIds,
        suggested_photo_ids: [],
        segment: name.slice(0, 500),
        confidence: { name: name ? 'alta' : 'baja', price: price != null ? 'alta' : 'ninguna', photos: photoIds.length ? 'alta' : 'ninguna' },
        issues,
        status: issues.length ? 'incomplete' : 'ready',
      },
    ],
  }
}
