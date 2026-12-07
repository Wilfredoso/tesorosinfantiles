// Posiciones y distribución de los textos/botones de un slide (Banner V3 -> Editor Hero).
// Las 9 posiciones coinciden con las restricciones de la migración 010.

export const POSITIONS = [
  'top-left', 'top-center', 'top-right',
  'middle-left', 'middle-center', 'middle-right',
  'bottom-left', 'bottom-center', 'bottom-right',
]

export const POSITION_LABELS = {
  'top-left': 'Superior izquierda',
  'top-center': 'Superior centro',
  'top-right': 'Superior derecha',
  'middle-left': 'Medio izquierda',
  'middle-center': 'Medio centro',
  'middle-right': 'Medio derecha',
  'bottom-left': 'Inferior izquierda',
  'bottom-center': 'Inferior centro',
  'bottom-right': 'Inferior derecha',
}

export const TEXT_MODES = { GROUP: 'group', INDEPENDENT: 'independent' }
export const DEFAULT_POSITION = 'bottom-left' // el diseño de V3

export const isPosition = (p) => POSITIONS.includes(p)
const safe = (p) => (isPosition(p) ? p : DEFAULT_POSITION)

export function splitPosition(position) {
  const [v, h] = safe(position).split('-')
  return { v, h }
}

// Dónde va cada bloque. En modo grupal todos los textos comparten text_position; en modo
// independiente cada uno usa la suya (etiqueta y descripción en design.positions; si no la tienen,
// siguen al título y al subtítulo, como en la Fase 4). Los botones siempre tienen su propia posición.
export function resolvePlacements(slide) {
  const independent = slide?.text_position_mode === TEXT_MODES.INDEPENDENT
  const group = safe(slide?.text_position)
  const title = independent ? safe(slide?.title_position) : group
  const subtitle = independent ? safe(slide?.subtitle_position) : group
  // Etiqueta y descripción: posición propia (design.positions) si existe; si no, siguen al título y al subtítulo
  const own = slide?.design?.positions || {}
  return {
    label: independent && isPosition(own.label) ? own.label : title,
    title,
    subtitle,
    description: independent && isPosition(own.description) ? own.description : subtitle,
    buttons: safe(slide?.buttons_position),
  }
}

const ROW_ORDER = ['top', 'middle', 'bottom']
const COL_ORDER = ['left', 'center', 'right']
const BLOCK_ORDER = ['label', 'title', 'subtitle', 'description', 'buttons']

// Agrupa los bloques presentes por fila (arriba/medio/abajo) y, dentro de la fila, por columna.
// Bloques en la MISMA celda se apilan en orden etiqueta -> título -> subtítulo -> descripción -> botones.
// Devuelve: [{ row, cells: [{ h, blocks: ['title', ...] }] }]  (solo filas con contenido)
// V5-4: `order` permite bloques extra (un bloque por botón, 'btn:<id>', en posición independiente).
export function arrangeBlocks(placements, present, order = BLOCK_ORDER) {
  const rows = {}
  for (const block of order) {
    if (!present[block]) continue
    const { v, h } = splitPosition(placements[block])
    rows[v] ??= {}
    rows[v][h] ??= []
    rows[v][h].push(block)
  }
  return ROW_ORDER.filter((r) => rows[r]).map((row) => ({
    row,
    cells: COL_ORDER.filter((h) => rows[row][h]).map((h) => ({ h, blocks: rows[row][h] })),
  }))
}

export const H_ALIGN = {
  left: { text: 'text-left', self: 'self-start', justify: 'justify-start', item: 'items-start', margin: 'mr-auto' },
  center: { text: 'text-center', self: 'self-center', justify: 'justify-center', item: 'items-center', margin: 'mx-auto' },
  right: { text: 'text-right', self: 'self-end', justify: 'justify-end', item: 'items-end', margin: 'ml-auto' },
}

// ---------------------------------------------------------------------------
// V5 — Posiciones personalizadas y por dispositivo (design.placements; botones: button.placement)
//
//   design.placements = {
//     device_mode: 'shared' | 'per-device',   // shared = una configuración para los 3 dispositivos
//     buttons_mode: 'group' | 'independent',  // independent = cada botón con su posición (button.placement)
//     shared:  { text?, label?, title?, subtitle?, description?, buttons? },
//     desktop: { ... }, tablet: { ... }, mobile: { ... },   // solo se usan con device_mode = 'per-device'
//   }
//   Cada valor es una de las 9 posiciones ('top-left'…) o un punto libre { x, y } en % (0–100, 2 decimales)
//   relativo al área del Hero: nunca píxeles. «text» es la posición del grupo (text_position_mode = group).
//
// Sin placements (todos los Heroes V4) la resolución es IDÉNTICA a resolvePlacements().
// Validado también en SQL: v5_valid_hero_design / v5_valid_hero_buttons (migración 015).
// ---------------------------------------------------------------------------
export const DEVICE_MODES = { SHARED: 'shared', PER_DEVICE: 'per-device' }
export const BUTTONS_MODES = { GROUP: 'group', INDEPENDENT: 'independent' }
export const PLACEMENT_DEVICES = ['desktop', 'tablet', 'mobile']
export const PLACEMENT_KEYS = ['text', 'label', 'title', 'subtitle', 'description', 'buttons']

// Margen mínimo (%) para que un elemento no quede completamente fuera del área válida
export const POINT_MIN = 0
export const POINT_MAX = 100

const round2 = (n) => Math.round(n * 100) / 100
const clampPct = (n) => Math.min(POINT_MAX, Math.max(POINT_MIN, n))

export const isPoint = (v) =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v) &&
  typeof v.x === 'number' && Number.isFinite(v.x) && typeof v.y === 'number' && Number.isFinite(v.y)

// Punto normalizado (siempre dentro del área y con 2 decimales). Devuelve null si no es un punto.
export function normalizePoint(v) {
  if (!isPoint(v)) return null
  return { x: round2(clampPct(v.x)), y: round2(clampPct(v.y)) }
}

// Valor de posición: posición predefinida o punto libre. Cualquier otra cosa = sin valor (null).
export function normalizePlacementValue(v) {
  if (isPosition(v)) return v
  return normalizePoint(v)
}

function normalizePlacementSet(raw, keys = PLACEMENT_KEYS) {
  const out = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const k of keys) {
    const v = normalizePlacementValue(raw[k])
    if (v) out[k] = v
  }
  return out
}

export function normalizePlacements(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  return {
    deviceMode: r.device_mode === DEVICE_MODES.PER_DEVICE ? DEVICE_MODES.PER_DEVICE : DEVICE_MODES.SHARED,
    buttonsMode: r.buttons_mode === BUTTONS_MODES.INDEPENDENT ? BUTTONS_MODES.INDEPENDENT : BUTTONS_MODES.GROUP,
    shared: normalizePlacementSet(r.shared),
    desktop: normalizePlacementSet(r.desktop),
    tablet: normalizePlacementSet(r.tablet),
    mobile: normalizePlacementSet(r.mobile),
  }
}

// Forma para guardar (claves en snake_case como en la base; null si no hay nada = design sin la clave)
export function compactPlacements(raw) {
  const n = normalizePlacements(raw)
  const out = {}
  if (n.deviceMode !== DEVICE_MODES.SHARED) out.device_mode = n.deviceMode
  if (n.buttonsMode !== BUTTONS_MODES.GROUP) out.buttons_mode = n.buttonsMode
  for (const k of ['shared', ...PLACEMENT_DEVICES]) if (Object.keys(n[k]).length) out[k] = n[k]
  return Object.keys(out).length ? out : null
}

// Botón: { shared?, desktop?, tablet?, mobile? } con valores de posición (V5-4)
export function normalizeButtonPlacement(raw) {
  return normalizePlacementSet(raw, ['shared', ...PLACEMENT_DEVICES])
}

// Al activar por PRIMERA vez el modo por dispositivo: cada dispositivo sin datos parte de la
// configuración compartida actual (los que ya tienen datos se conservan).
export function initPerDevice(raw) {
  const n = normalizePlacements(raw)
  const next = { ...(compactPlacements(raw) || {}), device_mode: DEVICE_MODES.PER_DEVICE }
  for (const dev of PLACEMENT_DEVICES) {
    if (!Object.keys(n[dev]).length && Object.keys(n.shared).length) next[dev] = { ...n.shared }
  }
  return next
}

// Igual para un botón: copia su posición compartida a los dispositivos que aún no tienen una
export function initButtonPerDevice(raw) {
  const n = normalizeButtonPlacement(raw)
  const next = { ...n }
  if (n.shared) for (const dev of PLACEMENT_DEVICES) if (!next[dev]) next[dev] = n.shared
  return next
}

const asResolved = (v, fallback) => (isPoint(v) ? { preset: fallback, point: v } : { preset: isPosition(v) ? v : fallback, point: null })

// Resolución V5 de un dispositivo. Devuelve, por bloque, { preset, point }:
//   - preset: una de las 9 posiciones (la que usaría V4 si no hay datos V5)
//   - point:  { x, y } en % si el bloque usa posición libre; null en caso contrario
// y `button[id]` para cada botón (solo con buttons_mode = independent).
export function resolveDevicePlacements(slide, device = 'desktop', buttons = []) {
  const base = resolvePlacements(slide) // V4: punto de partida y respaldo
  const p = normalizePlacements(slide?.design?.placements)
  const dev = PLACEMENT_DEVICES.includes(device) ? device : 'desktop'
  const pick = (key) => (p.deviceMode === DEVICE_MODES.PER_DEVICE ? p[dev][key] ?? p.shared[key] : p.shared[key])
  const independent = slide?.text_position_mode === TEXT_MODES.INDEPENDENT

  const out = {}
  if (independent) {
    // Etiqueta y descripción siguen al título y al subtítulo cuando no tienen nada propio (como en V4)
    out.title = asResolved(pick('title'), base.title)
    out.subtitle = asResolved(pick('subtitle'), base.subtitle)
    const ownLabel = pick('label')
    const ownDesc = pick('description')
    out.label = ownLabel ? asResolved(ownLabel, base.label) : isPosition(slide?.design?.positions?.label) ? asResolved(null, base.label) : { ...out.title }
    out.description = ownDesc ? asResolved(ownDesc, base.description) : isPosition(slide?.design?.positions?.description) ? asResolved(null, base.description) : { ...out.subtitle }
  } else {
    const group = asResolved(pick('text'), base.title)
    for (const k of ['label', 'title', 'subtitle', 'description']) out[k] = { ...group }
  }
  out.buttons = asResolved(pick('buttons'), base.buttons)

  out.button = {}
  if (p.buttonsMode === BUTTONS_MODES.INDEPENDENT) {
    for (const b of buttons || []) {
      if (!b?.id) continue
      const bp = normalizeButtonPlacement(b.placement)
      const v = p.deviceMode === DEVICE_MODES.PER_DEVICE ? bp[dev] ?? bp.shared : bp.shared
      out.button[b.id] = v ? asResolved(v, out.buttons.preset) : { ...out.buttons }
    }
  }
  return out
}

// Solo las posiciones predefinidas (forma de resolvePlacements) para un dispositivo: lo que usa
// arrangeBlocks() con los bloques que no tienen punto libre.
export const presetsOf = (resolved) =>
  Object.fromEntries(['label', 'title', 'subtitle', 'description', 'buttons'].map((k) => [k, resolved[k].preset]))
