// V6-5 — Utilidades del Dashboard (sin React). Todo sale de datos reales:
//   · Ventas: función admin_dashboard_sales (migración 018) — solo pedidos ACCEPTED, por fecha del pedido.
//   · Inventario, condiciones y promociones: productos actuales (precio vigente con pricing.js).
// Inventario actual y ventas históricas son cosas distintas y se calculan por separado.
import { getPricing } from './pricing.js'
import { CONDITION_NEW, CONDITION_USED, CONDITION_SALE, CONDITION_PROMO } from './conditions.js'
import { LOW_STOCK_DEFAULT, normalizeLowStockMax } from './stock.js'

// V7-1: el umbral de «Stock bajo» es configurable (store_settings.low_stock_max, 1–99) y vive en stock.js.
// LOW_STOCK_MAX se conserva por compatibilidad: es el valor por defecto (2), no el umbral vigente.
export const LOW_STOCK_MAX = LOW_STOCK_DEFAULT
const DAY_MS = 86_400_000
const LA_PAZ_OFFSET_MS = 4 * 60 * 60 * 1000 // Bolivia: UTC-4 fijo, sin horario de verano

export const PERIODS = [
  { id: '7d', label: 'Últimos 7 días', days: 7, bucket: 'day', compareLabel: 'vs 7 días anteriores' },
  { id: '30d', label: 'Últimos 30 días', days: 30, bucket: 'day', compareLabel: 'vs 30 días anteriores' },
  { id: '90d', label: 'Últimos 90 días', days: 90, bucket: 'week', compareLabel: 'vs 90 días anteriores' },
  { id: 'all', label: 'Todo el período', days: null, bucket: 'month', compareLabel: null },
]
export const DEFAULT_PERIOD = '30d'
export const periodById = (id) => PERIODS.find((p) => p.id === id) || PERIODS.find((p) => p.id === DEFAULT_PERIOD)

// Inicio del día siguiente en Bolivia (fin exclusivo del período): incluye todo el día de hoy
export function startOfTomorrowLaPaz(now = Date.now()) {
  const local = new Date(now - LA_PAZ_OFFSET_MS)
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1) + LA_PAZ_OFFSET_MS)
}

// Rango [from, to) del período: N días completos (hoy incluido). «Todo el período»: from = null.
export function periodRange(id, now = Date.now()) {
  const p = periodById(id)
  const to = startOfTomorrowLaPaz(now)
  const from = p.days ? new Date(to.getTime() - p.days * DAY_MS) : null
  return { id: p.id, from: from ? from.toISOString() : null, to: to.toISOString(), bucket: p.bucket }
}

// Variación porcentual. Sin período anterior o con 0 en él no hay base válida: null (nunca se divide por 0).
export function percentChange(current, previous) {
  const c = Number(current)
  const p = Number(previous)
  if (previous == null || !Number.isFinite(p) || p <= 0 || !Number.isFinite(c)) return null
  return Math.round(((c - p) / p) * 100)
}

const WEEKDAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

// Etiquetas del eje: «Lun» / «10 nov» · «Sem.» / «9 nov» · «nov» / «2026». bucket = 'YYYY-MM-DD' (fecha local).
export function bucketLabel(value, bucket) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '')
  if (!m) return { top: '', bottom: '', full: '' }
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])]
  const wd = new Date(Date.UTC(y, mo, d)).getUTCDay()
  if (bucket === 'month') return { top: MONTHS[mo], bottom: String(y), full: `${MONTHS[mo]} ${y}` }
  if (bucket === 'week') return { top: 'Sem.', bottom: `${d} ${MONTHS[mo]}`, full: `semana del ${d} ${MONTHS[mo]} ${y}` }
  return { top: WEEKDAYS[wd], bottom: `${d} ${MONTHS[mo]}`, full: `${WEEKDAYS[wd]} ${d} ${MONTHS[mo]} ${y}` }
}

// ---------------------------------------------------------------------------
// Productos actuales
// ---------------------------------------------------------------------------
export const CONDITION_SLICES = [
  { key: CONDITION_NEW, label: 'Nuevo', color: '#2563EB' },
  { key: CONDITION_USED, label: 'Usado', color: '#16A34A' },
  { key: CONDITION_SALE, label: 'En Oferta', color: '#EA580C' },
  { key: CONDITION_PROMO, label: 'En Promoción', color: '#9333EA' },
]
const OTHER_SLICE = { key: 'other', label: 'Otras (históricas)', color: '#78716C' }

export function productStats(products = [], now = Date.now(), { lowStockMax = LOW_STOCK_DEFAULT } = {}) {
  const max = normalizeLowStockMax(lowStockMax)
  const all = Array.isArray(products) ? products : []
  const active = all.filter((p) => p.is_active !== false)
  const stockOf = (p) => Math.max(0, Math.trunc(Number(p.stock) || 0))

  const counts = Object.fromEntries(CONDITION_SLICES.map((s) => [s.key, 0]))
  let other = 0
  for (const p of active) {
    if (p.condition in counts) counts[p.condition] += 1
    else other += 1 // «Oferta Nuevo» / «Oferta Usado» (históricas) u otros valores
  }
  const slices = [...CONDITION_SLICES.map((s) => ({ ...s, count: counts[s.key] })), ...(other ? [{ ...OTHER_SLICE, count: other }] : [])]
  const conditionTotal = slices.reduce((a, s) => a + s.count, 0)
  slices.forEach((s) => (s.percent = conditionTotal ? Math.round((s.count / conditionTotal) * 1000) / 10 : 0))

  const byName = (a, b) => String(a.name).localeCompare(String(b.name))
  const withStock = active.filter((p) => stockOf(p) > 0)
  // «Stock bajo» = 1 a N; el 0 pertenece solo a «Stock 0»
  const lowStock = active.filter((p) => stockOf(p) > 0 && stockOf(p) <= max).sort((a, b) => stockOf(a) - stockOf(b) || byName(a, b))
  // «Stock 0» = productos ACTIVOS con stock exactamente 0 (stock es entero ≥ 0 por el CHECK de la BD)
  const outOfStockList = active.filter((p) => stockOf(p) === 0).sort(byName)
  const offers = active
    .map((p) => ({ product: p, pricing: getPricing(p, now) }))
    .filter(({ pricing }) => pricing.kind !== 'regular')

  return {
    registered: all.length,
    active: active.length,
    stockUnits: active.reduce((a, p) => a + stockOf(p), 0),
    withStock: withStock.length,
    availabilityPercent: active.length ? Math.round((withStock.length / active.length) * 100) : null,
    lowStock,
    lowStockMax: max,
    outOfStock: active.length - withStock.length,
    outOfStockList,
    offers,
    slices,
    conditionTotal,
  }
}

// Disponibilidad de un producto de la tabla «más vendidos» (producto actual, no el del pedido)
export function availabilityOf(product, lowStockMax = LOW_STOCK_DEFAULT) {
  if (!product) return { key: 'missing', label: 'Ya no existe' }
  if (product.is_active === false) return { key: 'inactive', label: 'Inactivo' }
  const s = Math.trunc(Number(product.stock) || 0)
  if (s <= 0) return { key: 'out', label: 'Sin stock' }
  if (s <= normalizeLowStockMax(lowStockMax)) return { key: 'low', label: 'Stock bajo' }
  return { key: 'available', label: 'Disponible' }
}

// Más vendidos (RPC) unidos con el producto actual por product_id (nunca por nombre)
export function joinTopProducts(top = [], products = [], lowStockMax = LOW_STOCK_DEFAULT) {
  const byId = new Map(products.map((p) => [p.id, p]))
  return top.map((t) => {
    const product = byId.get(t.product_id) || null
    return {
      productId: t.product_id,
      name: product?.name || t.name || 'Producto eliminado',
      image: (product?.images || []).find(Boolean) || null,
      units: Number(t.units) || 0,
      stock: product ? Math.max(0, Math.trunc(Number(product.stock) || 0)) : null,
      availability: availabilityOf(product, lowStockMax),
    }
  })
}

// Todos los productos (activos e inactivos) por bloques de 1000: los indicadores nunca se calculan sobre una parte
const DASHBOARD_PRODUCT_COLUMNS =
  'id, name, images, stock, is_active, condition, price, sale_type, sale_price, sale_duration_type, sale_end_at, promotion_type, promotion_discount_percent, promotion_description, promotion_duration_type, promotion_end_at, created_at'
export async function fetchAllDashboardProducts(client, chunk = 1000) {
  const all = []
  for (let from = 0; ; from += chunk) {
    const { data, error } = await client
      .from('products')
      .select(DASHBOARD_PRODUCT_COLUMNS)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + chunk - 1)
    if (error) throw error
    all.push(...(data || []))
    if (!data || data.length < chunk) break
  }
  return all
}

export const isMissingFunctionError = (e) => ['PGRST202', '42883'].includes(e?.code) || /could not find the function|does not exist/i.test(e?.message || '')
