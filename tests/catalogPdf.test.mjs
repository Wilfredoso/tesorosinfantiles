// V6-2 — Catálogo PDF: selección de las 5 opciones y datos de cada ficha (edad incluida).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CATALOG_OPTIONS, CATALOG_OPTION_LABEL, CATALOG_OPTION_ORDER, selectCatalogProducts, catalogEntry, ageGroupsOf, fetchAllCatalogProducts } from '../src/lib/catalogPdf.js'

const NOW = Date.parse('2026-11-16T12:00:00Z')
const base = { price: 100, stock: 5, images: [], age_groups: [], variant: null, condition: 'Nuevo', is_active: true }
const P = [
  { ...base, id: 'n1', name: 'Nuevo con stock', stock: 10 },
  { ...base, id: 'n0', name: 'Nuevo agotado', stock: 0 },
  { ...base, id: 'u-plain', name: 'Usado V4 sin detalle', condition: 'Usado', condition_detail: null, stock: 0 },
  { ...base, id: 'u-1', name: 'Usado detalle usado', condition: 'Usado', condition_detail: 'usado' },
  { ...base, id: 'u-2', name: 'Usado buen estado', condition: 'Usado', condition_detail: 'buen-estado' },
  { ...base, id: 'u-3', name: 'Usado como nuevo', condition: 'Usado', condition_detail: 'como-nuevo' },
  { ...base, id: 'u-4', name: 'Usado regular', condition: 'Usado', condition_detail: 'estado-regular' },
  { ...base, id: 'u-5', name: 'Usado con detalles', condition: 'Usado', condition_detail: 'con-detalles' },
  { ...base, id: 'leg', name: 'Histórico oferta usado', condition: 'Oferta Usado' },
  { ...base, id: 'sale', name: 'En oferta', condition: 'En Oferta', sale_type: 'strikethrough', sale_price: 80, sale_duration_type: 'indefinite' },
  { ...base, id: 'promo-exp', name: 'Promo vencida', condition: 'En Promoción', promotion_type: 'direct_discount', promotion_discount_percent: 20, promotion_duration_type: 'limited', promotion_end_at: '2026-11-01T00:00:00Z', stock: 0 },
]
const ids = (list) => list.map((p) => p.id)

test('las 5 opciones existen, con nombre y en el orden pedido', () => {
  assert.deepEqual(CATALOG_OPTION_ORDER, ['all', 'in-stock', 'filters', 'out-of-stock', 'used'])
  for (const o of CATALOG_OPTION_ORDER) assert.ok(CATALOG_OPTION_LABEL[o])
  assert.equal(CATALOG_OPTION_LABEL['out-of-stock'], 'Solo productos sin stock')
  assert.equal(CATALOG_OPTION_LABEL.used, 'Solo productos usados')
})

test('opciones V5 sin cambios: completo, sin stock 0 y filtros', () => {
  assert.equal(selectCatalogProducts(P, CATALOG_OPTIONS.ALL, null, NOW).length, P.length)
  assert.deepEqual(ids(selectCatalogProducts(P, CATALOG_OPTIONS.IN_STOCK, null, NOW)), ids(P.filter((p) => p.stock > 0)))
  assert.deepEqual(ids(selectCatalogProducts(P, CATALOG_OPTIONS.FILTERS, { search: 'usado' }, NOW)), ['u-plain', 'u-1', 'u-2', 'u-3', 'u-4', 'u-5', 'leg'])
})

test('Solo productos sin stock: exactamente stock = 0', () => {
  assert.deepEqual(ids(selectCatalogProducts(P, CATALOG_OPTIONS.OUT_OF_STOCK, null, NOW)), ['n0', 'u-plain', 'promo-exp'])
  assert.deepEqual(ids(selectCatalogProducts([{ ...base, id: 's', stock: '0' }], CATALOG_OPTIONS.OUT_OF_STOCK)), ['s'])
})

test('Solo productos usados: condición Usado con los 5 detalles; excluye las demás (también «Oferta Usado»)', () => {
  const used = selectCatalogProducts(P, CATALOG_OPTIONS.USED, null, NOW)
  assert.deepEqual(ids(used), ['u-plain', 'u-1', 'u-2', 'u-3', 'u-4', 'u-5'])
  assert.deepEqual(used.map((p) => catalogEntry(p, NOW).condition), [
    'Usado', 'Usado', 'Usado En Buen estado', 'Usado Como nuevo', 'Usado En Estado regular', 'Usado Con detalles',
  ])
})

test('Edad (V7 · FASE 1): una sola descripción desde los meses; los grupos antiguos se convierten; vacío = no se imprime', () => {
  assert.equal(catalogEntry({ ...base, name: 'x', min_age_months: 24, max_age_months: 60 }, NOW).age, '2 a 5 años')
  assert.equal(catalogEntry({ ...base, name: 'x', min_age_months: 12, max_age_months: null }, NOW).age, 'Desde 1 año')
  assert.equal(catalogEntry({ ...base, name: 'x' }, NOW).age, '')
  assert.deepEqual(ageGroupsOf({ age_groups: ['3-4 años', '0-12 meses', '1-2 años', '3-4 años'] }), ['0-12 meses', '1-2 años', '3-4 años'])
  assert.deepEqual(ageGroupsOf({ age_groups: [] }), [])
  assert.deepEqual(ageGroupsOf({ age_groups: null }), [])
  assert.deepEqual(ageGroupsOf({}), [])
  assert.deepEqual(ageGroupsOf({ age_groups: ['5-6 años', 'Otro', '0-12 meses'] }), ['0-12 meses', '5-6 años', 'Otro'])
  const all6 = ['0-12 meses', '1-2 años', '2-3 años', '3-4 años', '4-5 años', '5-6 años']
  assert.equal(catalogEntry({ ...base, name: 'x', age_groups: [...all6].reverse() }, NOW).age, '0 a 6 años')
})

test('Ficha: datos V5 conservados (precio vigente, tachado, oferta, variante, dimensiones, imagen)', () => {
  const e = catalogEntry({ ...base, name: 'Set', condition: 'En Oferta', sale_type: 'strikethrough', sale_price: 80, sale_duration_type: 'indefinite',
    variant: 'Rojo, Azul', width_cm: 13, length_cm: 6, images: ['', 'https://img/1.jpg'], age_groups: ['2-3 años'] }, NOW)
  assert.equal(e.price, 'Bs 80.00')
  assert.equal(e.strikePrice, 'Bs 100.00')
  assert.equal(e.condition, 'En Oferta')
  assert.equal(e.dimensions, '13 cm × 6 cm')
  assert.equal(e.image, 'https://img/1.jpg')
  assert.ok(e.variant.includes('Rojo'))
  assert.equal(e.age, '2 a 3 años')
})

test('Ficha: promoción vencida = precio habitual y sin insignia; sin imagen ni dimensiones = null', () => {
  const e = catalogEntry(P.find((p) => p.id === 'promo-exp'), NOW)
  assert.equal(e.price, 'Bs 100.00')
  assert.equal(e.strikePrice, null)
  assert.equal(e.offer, null)
  assert.equal(e.condition, null)
  assert.equal(e.image, null)
  assert.equal(e.dimensions, null)
})

test('Consulta completa por bloques de 1000 (2.501 productos = 3 bloques)', async () => {
  const rows = Array.from({ length: 2501 }, (_, i) => ({ id: `p${i}` }))
  const calls = []
  const client = {
    from: () => {
      const q = { select: () => q, eq: () => q, order: () => q, range: (a, b) => { calls.push([a, b]); return Promise.resolve({ data: rows.slice(a, b + 1), error: null }) } }
      return q
    },
  }
  const all = await fetchAllCatalogProducts(client)
  assert.equal(all.length, 2501)
  assert.deepEqual(calls, [[0, 999], [1000, 1999], [2000, 2999]])
})
