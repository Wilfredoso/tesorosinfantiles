// V6-5 — Dashboard: períodos, comparación, etiquetas, inventario, condiciones y más vendidos
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { periodRange, percentChange, bucketLabel, productStats, availabilityOf, joinTopProducts, fetchAllDashboardProducts, startOfTomorrowLaPaz, LOW_STOCK_MAX } from '../src/lib/dashboardStats.js'

const NOW = Date.parse('2026-11-16T20:00:00-04:00') // lunes 16 nov, 20:00 en La Paz

test('períodos: días completos en hora de Bolivia, hoy incluido', () => {
  assert.equal(startOfTomorrowLaPaz(NOW).toISOString(), '2026-11-17T04:00:00.000Z')
  // 23:30 en La Paz ya es el día siguiente en UTC: sigue siendo «hoy» en Bolivia
  assert.equal(startOfTomorrowLaPaz(Date.parse('2026-11-16T23:30:00-04:00')).toISOString(), '2026-11-17T04:00:00.000Z')
  assert.deepEqual(periodRange('7d', NOW), { id: '7d', from: '2026-11-10T04:00:00.000Z', to: '2026-11-17T04:00:00.000Z', bucket: 'day' })
  assert.equal(periodRange('30d', NOW).from, '2026-10-18T04:00:00.000Z')
  assert.equal(periodRange('90d', NOW).bucket, 'week')
  assert.deepEqual(periodRange('all', NOW), { id: 'all', from: null, to: '2026-11-17T04:00:00.000Z', bucket: 'month' })
  assert.equal(periodRange('desconocido', NOW).id, '30d')
})

test('comparación porcentual sin divisiones por cero', () => {
  assert.equal(percentChange(32, 24), 33)
  assert.equal(percentChange(10, 20), -50)
  assert.equal(percentChange(5, 0), null)
  assert.equal(percentChange(0, 0), null)
  assert.equal(percentChange(5, null), null)
  assert.equal(percentChange(0, 4), -100)
})

test('etiquetas del gráfico', () => {
  assert.deepEqual(bucketLabel('2026-11-10', 'day'), { top: 'Mar', bottom: '10 nov', full: 'Mar 10 nov 2026' })
  assert.equal(bucketLabel('2026-11-16', 'day').top, 'Lun')
  assert.equal(bucketLabel('2026-11-09', 'week').bottom, '9 nov')
  assert.deepEqual(bucketLabel('2026-11-01', 'month'), { top: 'nov', bottom: '2026', full: 'nov 2026' })
  assert.equal(bucketLabel('x', 'day').top, '')
})

const P = [
  { id: 'a', name: 'A', stock: 18, is_active: true, condition: 'Nuevo', price: 10 },
  { id: 'b', name: 'B', stock: 5, is_active: true, condition: 'Usado', price: 10 },
  { id: 'c', name: 'C', stock: 1, is_active: true, condition: 'En Oferta', price: 100, sale_type: 'only_price', sale_price: 80, sale_duration_type: 'indefinite' },
  { id: 'd', name: 'D', stock: 0, is_active: true, condition: 'En Promoción', price: 100, promotion_type: 'direct_discount', promotion_discount_percent: 10, promotion_duration_type: 'limited', promotion_end_at: '2026-11-01T00:00:00Z' },
  { id: 'e', name: 'E', stock: 9, is_active: true, condition: 'Oferta Usado', price: 10 },
  { id: 'f', name: 'F inactivo', stock: 50, is_active: false, condition: 'Nuevo', price: 10 },
]

test('inventario y promociones: solo productos activos; stock bajo = 1 a N (V7: N = 2 por defecto); promociones vigentes', () => {
  const s = productStats(P, NOW)
  assert.equal(s.registered, 6)
  assert.equal(s.active, 5)
  assert.equal(s.stockUnits, 33) // 18+5+1+0+9 (el inactivo no cuenta)
  assert.equal(s.withStock, 4)
  assert.equal(s.availabilityPercent, 80)
  assert.deepEqual(s.lowStock.map((p) => p.id), ['c']) // stock 1; «b» (5) ya no es stock bajo con N = 2
  assert.equal(s.lowStockMax, 2)
  assert.equal(s.outOfStock, 1)
  assert.deepEqual(s.outOfStockList.map((p) => p.id), ['d']) // «Stock 0»: activos con stock exactamente 0
  assert.deepEqual(s.offers.map((o) => o.product.id), ['c']) // la promoción vencida no cuenta
  assert.equal(LOW_STOCK_MAX, 2) // compatibilidad: ahora es el valor por defecto
  // Con N = 5 (el umbral de V6) se obtiene exactamente lo de antes
  assert.deepEqual(productStats(P, NOW, { lowStockMax: 5 }).lowStock.map((p) => p.id), ['c', 'b'])
})

test('V7-1: umbral configurable 1, 2 y 99; el 0 nunca es «stock bajo»; inactivos fuera; valor inválido = 2', () => {
  const items = [
    { id: 'z', name: 'Cero', stock: 0, is_active: true },
    { id: 'u', name: 'Uno', stock: 1, is_active: true },
    { id: 'd', name: 'Dos', stock: 2, is_active: true },
    { id: 't', name: 'Tres', stock: 3, is_active: true },
    { id: 'n', name: 'Noventa y nueve', stock: 99, is_active: true },
    { id: 'c', name: 'Cien', stock: 100, is_active: true },
    { id: 'x', name: 'Inactivo', stock: 1, is_active: false },
    { id: 'y', name: 'Inactivo cero', stock: 0, is_active: false },
  ]
  const ids = (max) => productStats(items, NOW, { lowStockMax: max }).lowStock.map((p) => p.id)
  assert.deepEqual(ids(1), ['u'])
  assert.deepEqual(ids(2), ['u', 'd'])
  assert.deepEqual(ids(99), ['u', 'd', 't', 'n'])
  assert.deepEqual(ids(0), ['u', 'd']) // fuera de rango → 2
  assert.deepEqual(ids('abc'), ['u', 'd'])
  const s = productStats(items, NOW, { lowStockMax: 3 })
  assert.equal(s.outOfStock, 1) // solo el activo con 0
  assert.deepEqual(s.outOfStockList.map((p) => p.id), ['z'])
  // disponibilidad coherente con el mismo umbral
  assert.equal(availabilityOf(items[2], 2).key, 'low')
  assert.equal(availabilityOf(items[3], 2).key, 'available')
  assert.equal(availabilityOf(items[3], 3).key, 'low')
  assert.equal(availabilityOf(items[0], 3).key, 'out')
  assert.equal(availabilityOf(items[6], 3).key, 'inactive')
})

test('condiciones: 4 reales + históricas aparte, porcentajes y total', () => {
  const s = productStats(P, NOW)
  assert.deepEqual(s.slices.map((x) => [x.label, x.count]), [['Nuevo', 1], ['Usado', 1], ['En Oferta', 1], ['En Promoción', 1], ['Otras (históricas)', 1]])
  assert.equal(s.conditionTotal, 5)
  assert.deepEqual(s.slices.map((x) => x.percent), [20, 20, 20, 20, 20])
  const noLegacy = productStats(P.filter((p) => p.id !== 'e'), NOW)
  assert.equal(noLegacy.slices.length, 4)
})

test('sin productos: nada se inventa', () => {
  const s = productStats([], NOW)
  assert.equal(s.availabilityPercent, null)
  assert.equal(s.conditionTotal, 0)
  assert.deepEqual(s.slices.map((x) => x.percent), [0, 0, 0, 0])
})

test('más vendidos: unión por product_id (nunca por nombre) y disponibilidad', () => {
  const top = [{ product_id: 'a', name: 'A viejo', units: 12 }, { product_id: 'b', name: 'B', units: 9 }, { product_id: 'zz', name: 'Borrado', units: 3 }, { product_id: 'f', name: 'F', units: 1 }]
  const rows = joinTopProducts(top, P, 5) // con N = 5, «B» (stock 5) es stock bajo
  assert.deepEqual(rows.map((r) => [r.name, r.units, r.stock, r.availability.key]), [
    ['A', 12, 18, 'available'], ['B', 9, 5, 'low'], ['Borrado', 3, null, 'missing'], ['F inactivo', 1, 50, 'inactive'],
  ])
  // V7-1: con el umbral por defecto (2), «B» queda disponible
  assert.equal(joinTopProducts(top, P)[1].availability.key, 'available')
  assert.equal(availabilityOf({ stock: 0 }).label, 'Sin stock')
})

test('productos del Dashboard por bloques de 1000 (2.300 = 3 bloques)', async () => {
  const rows = Array.from({ length: 2300 }, (_, i) => ({ id: `p${i}` }))
  const calls = []
  const client = { from: () => { const q = { select: () => q, order: () => q, range: (a, b) => { calls.push(a); return Promise.resolve({ data: rows.slice(a, b + 1), error: null }) } }; return q } }
  assert.equal((await fetchAllDashboardProducts(client)).length, 2300)
  assert.deepEqual(calls, [0, 1000, 2000])
})
