// Diseño visual de un slide/Hero (columna banner_slides.design, migración 012; ampliada en V5 por la 015).
// Con design = {} el resultado es IDÉNTICO al de las fases anteriores: todos los valores por defecto
// reproducen los tamaños, pesos, overlay y proporción de V3/Fase 4.
// V5: mayúsculas en los 4 textos, animaciones (design.animations) y posiciones libres/por dispositivo
// (design.placements, ver heroLayout.js). Todo es OPCIONAL: los Heroes V4 no lo tienen y se ven igual.
import { isPosition, normalizePlacements, compactPlacements } from './heroLayout.js'

export const ELEMENTS = ['label', 'title', 'subtitle', 'description']
export const DEVICE_IDS = ['desktop', 'tablet', 'mobile']
export const ELEMENT_LABEL = { label: 'Etiqueta', title: 'Texto principal', subtitle: 'Texto secundario', description: 'Descripción' }

// Tamaños por defecto (rem) = los de las fases anteriores. «Vacío» en el editor = automático.
export const DEFAULT_SIZES = {
  label: { desktop: 0.75, tablet: 0.75, mobile: 0.6875 },
  title: { desktop: 1.875, tablet: 1.5, mobile: 1.25 },
  subtitle: { desktop: 1, tablet: 1, mobile: 0.875 },
  description: { desktop: 0.875, tablet: 0.875, mobile: 0.75 },
}
export const DEFAULT_TYPO = {
  label: { font: 'display', weight: 600, uppercase: true },
  title: { font: 'display', weight: 700, uppercase: false },
  subtitle: { font: 'body', weight: 400, uppercase: false },
  description: { font: 'body', weight: 400, uppercase: false },
}
export const SIZE_MIN = 0.5
export const SIZE_MAX = 10

// Tipos de letra del proyecto (ya cargados en index.html). Los pesos son los realmente descargados.
export const BUILTIN_FONTS = {
  display: { key: 'display', label: 'Redondeada (títulos)', weights: [500, 600, 700], className: 'font-display' },
  body: { key: 'body', label: 'Texto normal', weights: [400, 600, 700, 800], className: 'font-body' },
}
export const WEIGHT_LABEL = { 100: 'Fina', 200: 'Extra ligera', 300: 'Ligera', 400: 'Normal', 500: 'Media', 600: 'Seminegrita', 700: 'Negrita', 800: 'Extra negrita', 900: 'Negra' }

const HEX = /^#[0-9A-Fa-f]{6}$/
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi

// ---------------------------------------------------------------------------
// Normalización tolerante: ignora lo inválido y completa con valores por defecto
// ---------------------------------------------------------------------------
export const DEFAULT_OVERLAY = { mode: 'gradient', color: '#000000', opacity: 50 }

export function normalizeDesign(raw) {
  const d = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const out = {
    positions: {}, typography: {}, overlay: { ...DEFAULT_OVERLAY }, focal: { x: 50, y: 50 }, titleImage: null, spans: {}, size: null,
    animations: {}, placements: normalizePlacements(null), // V5
  }

  for (const k of ['label', 'description']) if (isPosition(d.positions?.[k])) out.positions[k] = d.positions[k]

  for (const el of ELEMENTS) {
    const t = d.typography?.[el]
    if (!t || typeof t !== 'object') continue
    const o = {}
    if (t.size && typeof t.size === 'object' && ['rem', 'em'].includes(t.size.unit)) {
      const size = { unit: t.size.unit }
      for (const dev of DEVICE_IDS) if (isNum(t.size[dev], SIZE_MIN, SIZE_MAX)) size[dev] = t.size[dev]
      if (Object.keys(size).length > 1) o.size = size
    }
    if (typeof t.font === 'string' && /^(display|body|f:[a-z0-9]+(-[a-z0-9]+)*)$/.test(t.font)) o.font = t.font
    if (Number.isInteger(t.weight) && t.weight >= 100 && t.weight <= 900 && t.weight % 100 === 0) o.weight = t.weight
    if (['label', 'description'].includes(el) && HEX.test(t.color || '')) o.color = t.color
    if (typeof t.uppercase === 'boolean') o.uppercase = t.uppercase // V4: solo etiqueta; V5: los 4 textos
    if (Object.keys(o).length) out.typography[el] = o
  }

  const ov = d.overlay
  if (ov && ['gradient', 'solid', 'none'].includes(ov.mode)) {
    out.overlay = {
      mode: ov.mode,
      color: HEX.test(ov.color || '') ? ov.color : DEFAULT_OVERLAY.color,
      opacity: Number.isInteger(ov.opacity) && ov.opacity >= 0 && ov.opacity <= 90 ? ov.opacity : DEFAULT_OVERLAY.opacity,
    }
  }

  if (d.focal && Number.isInteger(d.focal.x) && Number.isInteger(d.focal.y) && isNum(d.focal.x, 0, 100) && isNum(d.focal.y, 0, 100)) {
    out.focal = { x: d.focal.x, y: d.focal.y }
  }

  const ti = d.title_image
  if (ti && typeof ti.url === 'string' && /^https:\/\/\S+$/.test(ti.url) && ['replace', 'reference'].includes(ti.mode)) {
    out.titleImage = {
      url: ti.url,
      mode: ti.mode,
      widthPct: Number.isInteger(ti.width_pct) && ti.width_pct >= 10 && ti.width_pct <= 100 ? ti.width_pct : 60,
      opacity: Number.isInteger(ti.opacity) && ti.opacity >= 10 && ti.opacity <= 100 ? ti.opacity : 50,
    }
  }

  for (const el of ['title', 'subtitle', 'description']) {
    const list = d.spans?.[el]
    if (Array.isArray(list)) out.spans[el] = list.filter((s) => s && Number.isInteger(s.start) && Number.isInteger(s.end) && s.start < s.end && HEX.test(s.color || ''))
  }

  out.size = normalizeSize(d.size)
  out.animations = normalizeAnimations(d.animations)
  out.placements = normalizePlacements(d.placements)
  return out
}

export const hasDesign = (design) => design && typeof design === 'object' && Object.keys(design).length > 0

// ---------------------------------------------------------------------------
// Tipografía de un elemento en un dispositivo
// ---------------------------------------------------------------------------
export function typographyFor(design, element, device) {
  const t = normalizeDesign(design).typography[element] || {}
  const def = DEFAULT_TYPO[element]
  const explicit = t.size?.[device]
  const fontSize = explicit != null ? `${explicit}${t.size.unit}` : `${DEFAULT_SIZES[element][device]}rem`
  return {
    fontSize,
    fontKey: t.font || def.font,
    fontWeight: t.weight || def.weight,
    // Solo cambia la presentación (CSS text-transform): el texto guardado no se modifica
    uppercase: t.uppercase ?? def.uppercase ?? false,
    color: t.color || null, // solo etiqueta y descripción; título y subtítulo usan title_color / subtitle_color
  }
}

// ---------------------------------------------------------------------------
// Overlay y enfoque
// ---------------------------------------------------------------------------
function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.round(alpha * 1000) / 1000})`
}

// Devuelve el estilo de la capa de overlay o null (sin overlay). Por defecto: el degradado de siempre.
export function overlayStyle(design) {
  const { mode, color, opacity } = normalizeDesign(design).overlay
  if (mode === 'none' || opacity === 0) return null
  const a = opacity / 100
  if (mode === 'solid') return { backgroundColor: rgba(color, a) }
  return { backgroundImage: `linear-gradient(to top, ${rgba(color, a)} 0%, ${rgba(color, a * 0.2)} 50%, ${rgba(color, 0)} 100%)` }
}

export const focalPosition = (design) => {
  const { x, y } = normalizeDesign(design).focal
  return `${x}% ${y}%`
}

// ---------------------------------------------------------------------------
// Tamaño del Hero (solo kind = 'hero'; el banner conserva su proporción 8:3)
// ---------------------------------------------------------------------------
export const WIDTHS = [
  { value: 'container', label: 'Ancho del sitio (como ahora)' },
  { value: 'full', label: 'Ancho completo del navegador' },
  { value: 'wide1600', label: 'Hasta 1600 px, centrado' },
  { value: 'wide1920', label: 'Hasta 1920 px, centrado' },
]
export const ASPECTS = [
  { value: '8:3', label: '8:3 (como el banner)' },
  { value: '16:5', label: '16:5 (panorámico, 1600 × 500)' },
  { value: '16:9', label: '16:9 (Full HD, 1920 × 1080)' },
  { value: '3:1', label: '3:1 (muy panorámico)' },
  { value: '4:3', label: '4:3 (más alto)' },
]
export const HEIGHT_MODES = [
  { value: 'aspect', label: 'Proporcional al ancho' },
  { value: 'screen', label: 'Pantalla completa (alto del navegador)' },
  { value: 'vh', label: 'Parcial, % de la pantalla (Half hero)' },
  { value: 'px', label: 'Fija en píxeles' },
]
export const PX_LIMITS = { min: 200, max: 1200 }
export const VH_LIMITS = { min: 30, max: 100 }

// Tamaños recomendados (botón rápido en el editor)
export const HERO_PRESETS = [
  { id: 'standard', label: 'Estándar (como el banner, 8:3)', size: null, hint: 'Ancho del sitio, proporción 8:3.' },
  { id: 'screen', label: 'Pantalla completa', size: { width: 'full', height: { mode: 'screen' } }, hint: '100% del ancho y del alto visible del navegador.' },
  { id: 'half', label: 'Media pantalla (Half hero)', size: { width: 'full', height: { mode: 'vh', vh: 60 } }, hint: '60% del alto de la pantalla: deja ver parte del contenido siguiente.' },
  { id: 'wide1600', label: 'Panorámico 1600 × 500', size: { width: 'wide1600', height: { mode: 'aspect', aspect: '16:5' } }, hint: 'Hasta 1600 px de ancho, proporción 16:5.' },
  { id: 'fullhd', label: 'Full HD 1920 × 1080', size: { width: 'wide1920', height: { mode: 'aspect', aspect: '16:9' } }, hint: 'Hasta 1920 px de ancho, proporción 16:9.' },
  { id: 'fixed500', label: 'Altura fija 500 px', size: { width: 'full', height: { mode: 'px', px: { desktop: 500, tablet: 420, mobile: 360 } } }, hint: '500 px en escritorio, 420 en tablet y 360 en móvil.' },
]

export function normalizeSize(raw) {
  if (!raw || typeof raw !== 'object') return null
  if (!WIDTHS.some((w) => w.value === raw.width)) return null
  const h = raw.height
  if (!h || typeof h !== 'object') return null
  if (h.mode === 'screen') return { width: raw.width, height: { mode: 'screen' } }
  if (h.mode === 'aspect' && ASPECTS.some((a) => a.value === h.aspect)) return { width: raw.width, height: { mode: 'aspect', aspect: h.aspect } }
  if (h.mode === 'vh' && Number.isInteger(h.vh) && h.vh >= VH_LIMITS.min && h.vh <= VH_LIMITS.max) return { width: raw.width, height: { mode: 'vh', vh: h.vh } }
  if (h.mode === 'px' && h.px && typeof h.px === 'object') {
    const px = {}
    for (const dev of DEVICE_IDS) if (Number.isInteger(h.px[dev]) && h.px[dev] >= PX_LIMITS.min && h.px[dev] <= PX_LIMITS.max) px[dev] = h.px[dev]
    if (Object.keys(px).length) return { width: raw.width, height: { mode: 'px', px } }
  }
  return null
}

export function matchPreset(size) {
  const s = normalizeSize(size)
  if (!s) return HERO_PRESETS[0]
  return HERO_PRESETS.find((p) => p.size && JSON.stringify(normalizeSize(p.size)) === JSON.stringify(s)) || null // null = personalizado
}

// px de una altura fija en un dispositivo. Si falta tablet o móvil se usa un valor proporcionado.
export function fixedHeight(px, device) {
  if (px[device] != null) return px[device]
  const base = px.desktop ?? px.tablet ?? px.mobile
  if (device === 'tablet') return Math.min(px.desktop ?? base, 720)
  if (device === 'mobile') return Math.min(px.tablet ?? px.desktop ?? base, 520)
  return base
}

// Estilo/clase del cuadro del slide. `viewport` ({ h, above }) solo se usa en la vista previa del editor,
// donde las unidades de pantalla deben referirse al dispositivo simulado y no a tu monitor.
export function heroBox(size, device, viewport = null) {
  const s = normalizeSize(size)
  if (!s) return null
  const h = s.height
  if (h.mode === 'aspect') {
    const [a, b] = h.aspect.split(':')
    return { className: '', style: { aspectRatio: `${a} / ${b}`, ...(device === 'mobile' ? { minHeight: '12rem' } : {}) } }
  }
  if (h.mode === 'screen') {
    if (viewport) return { className: '', style: { minHeight: Math.max(320, viewport.h - (viewport.above ?? 64)) } }
    return { className: 'hero-h-screen', style: {} }
  }
  if (h.mode === 'vh') {
    if (viewport) return { className: '', style: { minHeight: Math.max(320, Math.round((viewport.h * h.vh) / 100)) } }
    return { className: 'hero-h-vh', style: { '--hero-vh': h.vh } }
  }
  return { className: '', style: { minHeight: fixedHeight(h.px, device) } }
}

const PAD = (w) => (w >= 640 ? 24 : 16)
// Ancho real que ocupará el cuadro en un dispositivo de `deviceWidth` px (para la vista previa)
export function boxWidthFor(size, deviceWidth) {
  const s = normalizeSize(size)
  const width = s?.width || 'container'
  if (width === 'full') return deviceWidth
  if (width === 'wide1600') return Math.min(deviceWidth, 1600)
  if (width === 'wide1920') return Math.min(deviceWidth, 1920)
  return Math.min(deviceWidth, 1152) - 2 * PAD(deviceWidth)
}

export const isFullBleed = (size) => (normalizeSize(size)?.width || 'container') !== 'container'

// ---------------------------------------------------------------------------
// Partes de texto coloreadas: rangos en CARACTERES (puntos de código, igual que la base de datos)
// ---------------------------------------------------------------------------
export const MAX_SPANS = 6
const cps = (text) => Array.from(text || '')
export const cpLength = (text) => cps(text).length
// índice UTF-16 (el de textarea.selectionStart) -> índice en caracteres
export const toCodePointIndex = (text, utf16Index) => cps(String(text).slice(0, utf16Index)).length

// Divide el texto en tramos [{ text, color|null }]. Siempre texto plano: nunca se interpreta HTML.
export function segmentText(text, spans = []) {
  const chars = cps(text)
  const valid = (spans || []).filter((s) => s.start >= 0 && s.end <= chars.length && s.start < s.end).sort((a, b) => a.start - b.start)
  const out = []
  let pos = 0
  for (const s of valid) {
    if (s.start < pos) continue
    if (s.start > pos) out.push({ text: chars.slice(pos, s.start).join(''), color: null })
    out.push({ text: chars.slice(s.start, s.end).join(''), color: s.color })
    pos = s.end
  }
  if (pos < chars.length) out.push({ text: chars.slice(pos).join(''), color: null })
  return out
}

// Al editar el texto, los rangos posteriores se desplazan y los que quedan tocados por la edición se descartan.
export function adjustSpans(oldText, newText, spans = []) {
  if (!spans.length || oldText === newText) return spans
  const a = cps(oldText)
  const b = cps(newText)
  let prefix = 0
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++
  let suffix = 0
  while (suffix < a.length - prefix && suffix < b.length - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++
  const removedEnd = a.length - suffix // fin (exclusivo) de lo reemplazado en el texto viejo
  const delta = b.length - a.length
  const out = []
  for (const s of spans) {
    if (s.end <= prefix) out.push(s) // antes de la edición
    else if (s.start >= removedEnd) out.push({ ...s, start: s.start + delta, end: s.end + delta }) // después
    // toca la zona editada: se descarta
  }
  return out
}

// Colorea [start, end): lo ya coloreado que se solapa se recorta; devuelve null si supera el máximo
export function applySpan(spans, start, end, color) {
  if (!(start < end)) return spans
  const out = []
  for (const s of spans) {
    if (s.end <= start || s.start >= end) out.push(s)
    else {
      if (s.start < start) out.push({ ...s, end: start })
      if (s.end > end) out.push({ ...s, start: end })
    }
  }
  out.push({ start, end, color })
  out.sort((x, y) => x.start - y.start)
  return out.length > MAX_SPANS ? null : out
}

export function clearSpans(spans, start, end) {
  const out = []
  for (const s of spans) {
    if (s.end <= start || s.start >= end) out.push(s)
    else {
      if (s.start < start) out.push({ ...s, end: start })
      if (s.end > end) out.push({ ...s, start: end })
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Limpieza para guardar (sin claves vacías: design = {} es el diseño por defecto)
// ---------------------------------------------------------------------------
export function compactDesign(design, { kind = 'hero', label = '', title = '', subtitle = '', description = '' } = {}) {
  const d = design && typeof design === 'object' ? design : {}
  const out = {}

  const pos = {}
  for (const k of ['label', 'description']) if (isPosition(d.positions?.[k])) pos[k] = d.positions[k]
  if (Object.keys(pos).length) out.positions = pos

  const typo = {}
  for (const el of ELEMENTS) {
    const t = d.typography?.[el]
    if (!t) continue
    const o = {}
    if (t.size?.unit) {
      const size = { unit: t.size.unit }
      for (const dev of DEVICE_IDS) if (t.size[dev] != null && t.size[dev] !== '') size[dev] = Number(t.size[dev])
      if (Object.keys(size).length > 1) o.size = size
    }
    if (t.font && t.font !== DEFAULT_TYPO[el].font) o.font = t.font
    if (t.weight && t.weight !== DEFAULT_TYPO[el].weight) o.weight = t.weight
    if (t.color && ['label', 'description'].includes(el)) o.color = t.color
    if (typeof t.uppercase === 'boolean' && t.uppercase !== DEFAULT_TYPO[el].uppercase) o.uppercase = t.uppercase
    if (Object.keys(o).length) typo[el] = o
  }
  if (Object.keys(typo).length) out.typography = typo

  const ov = d.overlay
  if (ov && (ov.mode !== DEFAULT_OVERLAY.mode || (ov.color && ov.color !== DEFAULT_OVERLAY.color) || (ov.opacity != null && ov.opacity !== DEFAULT_OVERLAY.opacity))) {
    out.overlay = { mode: ov.mode || 'gradient', color: (ov.color || DEFAULT_OVERLAY.color).toUpperCase(), opacity: ov.opacity ?? DEFAULT_OVERLAY.opacity }
  }
  if (d.focal && (d.focal.x !== 50 || d.focal.y !== 50)) out.focal = { x: d.focal.x, y: d.focal.y }
  if (d.title_image?.url) {
    out.title_image = { url: d.title_image.url, mode: d.title_image.mode, width_pct: d.title_image.width_pct ?? 60 }
    if (d.title_image.mode === 'reference') out.title_image.opacity = d.title_image.opacity ?? 50
  }

  const texts = { title, subtitle, description }
  const spans = {}
  for (const el of ['title', 'subtitle', 'description']) {
    const list = (d.spans?.[el] || []).filter((s) => texts[el] && s.end <= cpLength(texts[el]) && s.start < s.end)
    if (list.length) spans[el] = list.map((s) => ({ start: s.start, end: s.end, color: s.color.toUpperCase() }))
  }
  if (Object.keys(spans).length) out.spans = spans

  if (kind === 'hero') {
    // Los campos del editor entregan texto: se convierten a número antes de validar (si no, se perdería la altura)
    let raw = d.size
    if (raw?.height?.mode === 'px' && raw.height.px) {
      const px = {}
      for (const [k, v] of Object.entries(raw.height.px)) if (v !== '' && v != null) px[k] = Number(v)
      raw = { ...raw, height: { ...raw.height, px } }
    }
    const size = normalizeSize(raw)
    if (size) out.size = size
  }

  // V5: se conservan al guardar (sin esto, abrir y guardar un Hero borraría lo configurado en V5)
  const animations = compactAnimations(d.animations, { label, title, subtitle, description })
  if (animations) out.animations = animations
  const placements = compactPlacements(d.placements)
  if (placements) out.placements = placements
  return out
}

// Validación de formulario (espejo de v4_valid_hero_design). Devuelve { campo: mensaje }.
export function validateDesign(design, { kind = 'hero' } = {}) {
  const errors = {}
  const d = design || {}
  for (const el of ELEMENTS) {
    const size = d.typography?.[el]?.size
    if (!size) continue
    for (const dev of DEVICE_IDS) {
      const v = size[dev]
      if (v === undefined || v === '' || v === null) continue
      const n = Number(v)
      if (!Number.isFinite(n) || n < SIZE_MIN || n > SIZE_MAX || Math.round(n * 100) !== Math.round(n * 100 + 0) || Math.abs(n * 100 - Math.round(n * 100)) > 1e-9) {
        errors[`size-${el}-${dev}`] = `Usa un valor entre ${SIZE_MIN} y ${SIZE_MAX} (máx. 2 decimales)`
      }
    }
  }
  const s = d.size
  if (kind === 'hero' && s?.height?.mode === 'px') {
    for (const dev of DEVICE_IDS) {
      const v = s.height.px?.[dev]
      if (v === undefined || v === '' || v === null) continue
      if (!Number.isInteger(Number(v)) || Number(v) < PX_LIMITS.min || Number(v) > PX_LIMITS.max) errors[`px-${dev}`] = `Entre ${PX_LIMITS.min} y ${PX_LIMITS.max} px`
    }
    if (!DEVICE_IDS.some((dev) => s.height.px?.[dev] != null && s.height.px[dev] !== '')) errors['px-desktop'] = 'Indica al menos una altura (escritorio, tablet o móvil)'
  }
  return errors
}

// Tipos de letra personalizados que usa un slide (títulos y botones)
export function customFontKeys(slide) {
  const keys = new Set()
  const d = slide?.design
  for (const el of ELEMENTS) {
    const f = d?.typography?.[el]?.font
    if (typeof f === 'string' && f.startsWith('f:')) keys.add(f)
  }
  for (const b of slide?.buttons || []) if (typeof b?.font === 'string' && b.font.startsWith('f:')) keys.add(b.font)
  return [...keys]
}

// ---------------------------------------------------------------------------
// V5 — Animaciones de texto (design.animations). Validado también en SQL: v5_valid_hero_design (015).
//   { title: { initial: { type, duration, delay }, loop: { type, duration },
//              parts: [{ start, end, animation, mode: 'initial' | 'loop' }] } }
//   - initial: al aparecer el Hero; loop: continua mientras se ve.
//   - parts: palabras o fragmentos (rangos en CARACTERES, igual que spans; nunca HTML). Máx. 6 por campo.
// Con prefers-reduced-motion el renderizador las reduce o desactiva (V5-3).
// ---------------------------------------------------------------------------
export const ANIMATION_ELEMENTS = ELEMENTS // etiqueta, texto principal, texto secundario, descripción
export const MAX_ANIMATED_PARTS = 6
export const ANIMATION_MODES = { INITIAL: 'initial', LOOP: 'loop' }

export const INITIAL_ANIMATIONS = [
  { value: 'fade-in', label: 'Aparecer suavemente' },
  { value: 'slide-up', label: 'Entrar desde abajo' },
  { value: 'slide-down', label: 'Entrar desde arriba' },
  { value: 'slide-left', label: 'Entrar desde la derecha' },
  { value: 'slide-right', label: 'Entrar desde la izquierda' },
  { value: 'zoom-in', label: 'Acercar' },
  { value: 'pop', label: 'Rebote al aparecer' },
]
export const LOOP_ANIMATIONS = [
  { value: 'pulse', label: 'Latido' },
  { value: 'float', label: 'Flotar' },
  { value: 'bounce', label: 'Saltar' },
  { value: 'wiggle', label: 'Balanceo' },
  { value: 'glow', label: 'Brillo' },
]
// Duraciones en milisegundos (enteros). Los mismos límites están en la migración 015.
export const ANIMATION_LIMITS = {
  initialDuration: { min: 200, max: 5000, def: 700 },
  delay: { min: 0, max: 10000, def: 0 },
  loopDuration: { min: 500, max: 10000, def: 2000 },
}

const isInitialAnim = (v) => INITIAL_ANIMATIONS.some((a) => a.value === v)
const isLoopAnim = (v) => LOOP_ANIMATIONS.some((a) => a.value === v)
const intIn = (v, { min, max }) => Number.isInteger(v) && v >= min && v <= max

const EMPTY_ANIMATION = Object.freeze({ initial: null, loop: null, parts: [] })

function normalizeOneAnimation(a) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null
  const L = ANIMATION_LIMITS
  const initial = a.initial && isInitialAnim(a.initial.type)
    ? {
        type: a.initial.type,
        duration: intIn(a.initial.duration, L.initialDuration) ? a.initial.duration : L.initialDuration.def,
        delay: intIn(a.initial.delay, L.delay) ? a.initial.delay : L.delay.def,
      }
    : null
  const loop = a.loop && isLoopAnim(a.loop.type)
    ? { type: a.loop.type, duration: intIn(a.loop.duration, L.loopDuration) ? a.loop.duration : L.loopDuration.def }
    : null
  const parts = normalizeAnimatedParts(a.parts)
  if (!initial && !loop && !parts.length) return null
  return { initial, loop, parts }
}

// Partes animadas: válidas, ordenadas y sin solaparse DENTRO de un mismo modo (una palabra puede tener
// animación inicial y continua a la vez). Lo inválido se ignora; nunca se lanza error al leer.
export function normalizeAnimatedParts(list, text = null) {
  if (!Array.isArray(list)) return []
  const max = text == null ? Infinity : cpLength(text)
  const valid = list
    .filter((p) => p && Number.isInteger(p.start) && Number.isInteger(p.end) && p.start >= 0 && p.start < p.end && p.end <= max)
    .filter((p) => (p.mode === 'initial' && isInitialAnim(p.animation)) || (p.mode === 'loop' && isLoopAnim(p.animation)))
    .map((p) => ({ start: p.start, end: p.end, animation: p.animation, mode: p.mode }))
    .sort((a, b) => a.start - b.start || (a.mode < b.mode ? -1 : 1))
  const last = { initial: 0, loop: 0 }
  const out = []
  for (const p of valid) {
    if (p.start < last[p.mode]) continue // se solapa con otra parte del mismo modo
    out.push(p)
    last[p.mode] = p.end
    if (out.length === MAX_ANIMATED_PARTS) break
  }
  return out
}

export function normalizeAnimations(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const el of ANIMATION_ELEMENTS) {
    const a = normalizeOneAnimation(raw[el])
    if (a) out[el] = a
  }
  return out
}

// Animación de un elemento (siempre devuelve la forma completa; sin datos = sin animación, como en V4)
export const animationFor = (design, element) => normalizeDesign(design).animations[element] || EMPTY_ANIMATION

export const hasAnimations = (design) => Object.keys(normalizeDesign(design).animations).length > 0

function compactAnimations(raw, texts) {
  const norm = normalizeAnimations(raw)
  const out = {}
  for (const [el, a] of Object.entries(norm)) {
    const o = {}
    if (a.initial) {
      o.initial = { type: a.initial.type }
      if (a.initial.duration !== ANIMATION_LIMITS.initialDuration.def) o.initial.duration = a.initial.duration
      if (a.initial.delay !== ANIMATION_LIMITS.delay.def) o.initial.delay = a.initial.delay
    }
    if (a.loop) {
      o.loop = { type: a.loop.type }
      if (a.loop.duration !== ANIMATION_LIMITS.loopDuration.def) o.loop.duration = a.loop.duration
    }
    // Las partes deben caber en el texto que se guarda (si se borró texto, las que quedan fuera se descartan)
    // (se filtra desde los datos originales: una parte fuera del texto no debe ocultar a otra válida)
    const parts = texts[el] ? normalizeAnimatedParts(raw[el]?.parts, texts[el]) : []
    if (parts.length) o.parts = parts
    if (Object.keys(o).length) out[el] = o
  }
  return Object.keys(out).length ? out : null
}

// ---------------------------------------------------------------------------
// V5-3 — Edición y pintado de animaciones
// ---------------------------------------------------------------------------
// Anima [start, end) en un modo: las partes del MISMO modo que se solapan se recortan (como applySpan).
// Devuelve null si se superaría el máximo de partes por campo.
export function applyAnimatedPart(parts = [], start, end, animation, mode) {
  if (!(start < end)) return parts
  const out = []
  for (const p of parts) {
    if (p.mode !== mode || p.end <= start || p.start >= end) out.push(p)
    else {
      if (p.start < start) out.push({ ...p, end: start })
      if (p.end > end) out.push({ ...p, start: end })
    }
  }
  out.push({ start, end, animation, mode })
  out.sort((a, b) => a.start - b.start || (a.mode < b.mode ? -1 : 1))
  return out.length > MAX_ANIMATED_PARTS ? null : out
}

// Quita la animación de [start, end) (de cualquier modo, o solo de `mode`)
export function clearAnimatedParts(parts = [], start, end, mode = null) {
  const out = []
  for (const p of parts) {
    if ((mode && p.mode !== mode) || p.end <= start || p.start >= end) out.push(p)
    else {
      if (p.start < start) out.push({ ...p, end: start })
      if (p.end > end) out.push({ ...p, start: end })
    }
  }
  return out
}

// Divide el texto combinando partes coloreadas y animadas: [{ text, color, initial, loop }]
// (initial/loop = nombre de la animación de la parte, o null). Siempre texto plano.
export function segmentStyled(text, spans = [], parts = []) {
  const chars = cps(text)
  const colors = segmentText(text, spans)
  const anim = normalizeAnimatedParts(parts, text)
  if (!anim.length) return colors.map((s) => ({ ...s, initial: null, loop: null }))
  const cuts = new Set([0, chars.length])
  let pos = 0
  for (const s of colors) { cuts.add(pos); pos += cps(s.text).length; cuts.add(pos) }
  for (const p of anim) { cuts.add(p.start); cuts.add(p.end) }
  const points = [...cuts].filter((n) => n >= 0 && n <= chars.length).sort((a, b) => a - b)
  const colorAt = (i) => {
    let at = 0
    for (const s of colors) { const len = cps(s.text).length; if (i < at + len) return s.color; at += len }
    return null
  }
  const out = []
  for (let k = 0; k < points.length - 1; k++) {
    const a = points[k]
    const b = points[k + 1]
    if (a === b) continue
    const pick = (mode) => anim.find((p) => p.mode === mode && p.start <= a && p.end >= b)?.animation || null
    out.push({ text: chars.slice(a, b).join(''), color: colorAt(a), initial: pick('initial'), loop: pick('loop') })
  }
  return out
}

const EASE_IN = 'cubic-bezier(0.2, 0.7, 0.3, 1)'
// Valor CSS `animation` para un elemento o una parte. Sin animaciones: null (nada cambia respecto a V4).
// La continua empieza cuando termina la inicial. Las clases/keyframes viven en src/styles/index.css.
export function animationStyle({ initial = null, loop = null } = {}) {
  const list = []
  let start = 0
  if (initial) {
    list.push(`hero-in-${initial.type} ${initial.duration}ms ${EASE_IN} ${initial.delay}ms both`)
    start = initial.delay + initial.duration
  }
  if (loop) list.push(`hero-loop-${loop.type} ${loop.duration}ms ease-in-out ${start}ms infinite`)
  return list.length ? list.join(', ') : null
}

// Animación de una PARTE (palabra o fragmento): usa la duración/retraso del elemento si tiene,
// y escalona un poco las partes iniciales (index) para que se lean de una en una.
export function partAnimationStyle(segment, elementAnimation, index = 0) {
  const L = ANIMATION_LIMITS
  const ei = elementAnimation?.initial
  const el = elementAnimation?.loop
  return animationStyle({
    initial: segment.initial
      ? { type: segment.initial, duration: ei?.duration ?? L.initialDuration.def, delay: (ei?.delay ?? 0) + index * 150 }
      : null,
    loop: segment.loop ? { type: segment.loop, duration: el?.duration ?? L.loopDuration.def } : null,
  })
}
