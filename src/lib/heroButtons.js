// Sistema ÚNICO de botones para slides del Banner y (Fase 4+) para el Hero V4.
// Esquema validado también en la base de datos: public.v4_valid_hero_buttons() (migración 010),
// ampliado en V5 por public.v5_valid_hero_buttons() (migración 015) con dos claves OPCIONALES:
//   sizes:     { desktop?, tablet?, mobile? }  -> 'sm' | 'md' | 'lg' (si falta, se usa `size`, como en V4)
//   placement: { shared?, desktop?, tablet?, mobile? } -> posición propia del botón (ver heroLayout.js)
import { normalizeButtonPlacement, PLACEMENT_DEVICES } from './heroLayout.js'

export const MAX_BUTTONS = 4
export const LABEL_MAX = 60
export const LABEL_MAX_LINES = 2

export const BUTTON_STYLES = [
  { value: 'square', label: 'Cuadrado' },
  { value: 'square-rounded', label: 'Cuadrado con esquinas redondeadas' },
  { value: 'rectangle', label: 'Rectángulo' },
  { value: 'rectangle-rounded', label: 'Rectángulo con esquinas redondeadas' },
  { value: 'circle', label: 'Círculo' },
  { value: 'oval', label: 'Óvalo' },
  { value: 'link', label: 'Link subrayado' },
]
export const BUTTON_SIZES = [
  { value: 'sm', label: 'Pequeño' },
  { value: 'md', label: 'Mediano' },
  { value: 'lg', label: 'Grande' },
]
export const BUTTON_WEIGHTS = [
  { value: 'normal', label: 'Normal' },
  { value: 'semibold', label: 'Seminegrita' },
  { value: 'bold', label: 'Negrita' },
]
export const BUTTON_FONTS = [
  { value: 'display', label: 'Redondeada (títulos)' },
  { value: 'body', label: 'Texto normal' },
]

const HEX = /^#[0-9A-Fa-f]{6}$/
const has = (list, v) => list.some((o) => o.value === v)

// Misma regla que el SQL: ruta interna "/algo" (nunca "//host") o https://. Nada de javascript:, data:, http:.
export function isSafeButtonUrl(url) {
  if (typeof url !== 'string' || url.length === 0 || url.length > 500) return false
  if (url === '/') return true
  if (/^\/[^/\s]\S*$/.test(url)) return true
  return /^https:\/\/[^\s/]\S*$/i.test(url)
}

export const isInternalUrl = (url) => typeof url === 'string' && url.startsWith('/')

export function newButtonId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `b-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function newButton(overrides = {}) {
  return {
    id: newButtonId(),
    label: 'Ver tienda',
    url: '/tienda',
    bg_color: '#F4884A',
    text_color: '#FFFFFF',
    style: 'rectangle-rounded',
    size: 'md',
    weight: 'bold',
    font: 'display',
    visible: true,
    ...overrides,
  }
}

const isSize = (v) => has(BUTTON_SIZES, v)

// V5: tamaños por dispositivo válidos (solo los que existen; {} = todos usan `size`)
export function normalizeButtonSizes(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const dev of PLACEMENT_DEVICES) if (isSize(raw[dev])) out[dev] = raw[dev]
  return out
}

// Tamaño efectivo de un botón en un dispositivo. Botones V4 (sin `sizes`): su `size` de siempre.
export function buttonSizeFor(button, device = 'desktop') {
  const sizes = normalizeButtonSizes(button?.sizes)
  return sizes[device] || (isSize(button?.size) ? button.size : 'md')
}

// Lectura tolerante para pintar: completa lo que falte con valores por defecto.
export function normalizeButtons(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((b) => b && typeof b === 'object')
    .slice(0, MAX_BUTTONS)
    .map((b) => ({
      ...newButton({ id: typeof b.id === 'string' && b.id ? b.id : newButtonId() }),
      ...b,
      style: has(BUTTON_STYLES, b.style) ? b.style : 'rectangle-rounded',
      size: has(BUTTON_SIZES, b.size) ? b.size : 'md',
      weight: has(BUTTON_WEIGHTS, b.weight) ? b.weight : 'bold',
      font: has(BUTTON_FONTS, b.font) || /^f:[a-z0-9]+(-[a-z0-9]+)*$/.test(b.font || '') ? b.font : 'display',
      visible: b.visible !== false,
      sizes: normalizeButtonSizes(b.sizes), // V5
      placement: normalizeButtonPlacement(b.placement), // V5
    }))
}

// Botones que se muestran en público: visibles y con destino seguro y texto.
export const publicButtons = (slide) =>
  normalizeButtons(slide?.buttons).filter((b) => b.visible && b.label?.trim() && isSafeButtonUrl(b.url))

export const countLines = (text) => (text ? String(text).split('\n').length : 0)

// Devuelve { errors: [{ label?, url?, bg_color?, text_color? } por botón], valid }
export function validateButtons(buttons) {
  const errors = (buttons || []).map((b) => {
    const e = {}
    const label = b.label || ''
    if (!label.trim()) e.label = 'El texto del botón es obligatorio'
    else if (label.length > LABEL_MAX) e.label = `Máximo ${LABEL_MAX} caracteres`
    else if (countLines(label) > LABEL_MAX_LINES) e.label = `Máximo ${LABEL_MAX_LINES} líneas`
    if (!b.url?.trim()) e.url = 'El destino es obligatorio'
    else if (!isSafeButtonUrl(b.url.trim())) e.url = 'Usa una ruta interna (/tienda) o un enlace https://'
    if (!HEX.test(b.bg_color || '')) e.bg_color = 'Usa el formato #RRGGBB'
    if (!HEX.test(b.text_color || '')) e.text_color = 'Usa el formato #RRGGBB'
    return e
  })
  const tooMany = (buttons || []).length > MAX_BUTTONS
  return { errors, tooMany, valid: !tooMany && errors.every((e) => Object.keys(e).length === 0) }
}

// Lo que se guarda en la base: limpio, sin claves de más. Las claves V5 solo se escriben si tienen
// contenido, así un botón V4 se guarda exactamente igual que antes.
export function serializeButtons(buttons) {
  return (buttons || []).map((b) => {
    const out = serializeV4Button(b)
    const sizes = normalizeButtonSizes(b.sizes)
    if (Object.keys(sizes).length) out.sizes = sizes
    const placement = normalizeButtonPlacement(b.placement)
    if (Object.keys(placement).length) out.placement = placement
    return out
  })
}

function serializeV4Button(b) {
  return {
    id: b.id,
    label: b.label.replace(/\r\n?/g, '\n').trim(),
    url: b.url.trim(),
    bg_color: b.bg_color.toUpperCase(),
    text_color: b.text_color.toUpperCase(),
    style: b.style,
    size: b.size,
    weight: b.weight,
    font: b.font,
    visible: Boolean(b.visible),
  }
}

// Destinos predefinidos (V4 §13). Los slugs son los estables de categories.slug (migración 008).
export const PROMO_URL = '/tienda?filtro=promociones-ofertas'
export function buildDestinations(categories = []) {
  return [
    { value: '/tienda', label: 'Toda la tienda' },
    ...categories.map((c) => ({ value: `/tienda?categoria=${c.slug}`, label: `Categoría: ${c.name}`, inactive: c.is_active === false })),
    { value: PROMO_URL, label: 'Promociones y Ofertas' },
  ]
}
