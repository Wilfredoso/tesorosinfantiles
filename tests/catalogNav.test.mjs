// V7-3b — Regreso al catálogo conservando página y filtros (catalogNav.js)
import { test } from 'node:test'
import assert from 'node:assert/strict'

const mem = new Map()
globalThis.window = { sessionStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) } }
const nav = await import('../src/lib/catalogNav.js')

test('guarda y lee la foto del catálogo (normalizada)', () => {
  nav.saveCatalogSnapshot({ urlSearch: '?categoria=juguetes', search: 'lego', age: { mode: 'min', min: 3 }, ages: ['3-4'], sort: 'precio-asc', minPrice: '10', maxPrice: '', page: 2, pageSize: null })
  assert.deepEqual(nav.readCatalogSnapshot(), { urlSearch: '?categoria=juguetes', search: 'lego', age: { mode: 'min', min: 3, from: '', to: '' }, sort: 'precio-asc', minPrice: '10', maxPrice: '', page: 2, pageSize: null })
  assert.equal(nav.normalizeSnapshot({ page: '0' }).page, 1)
  assert.equal(nav.normalizeSnapshot({ page: 'x' }).page, 1)
  assert.equal(nav.normalizeSnapshot(null), null)
})

test('destino de «Regresar al catálogo»', () => {
  const snap = nav.readCatalogSnapshot()
  assert.deepEqual(nav.catalogReturnTarget(snap, 'abc'), { to: { pathname: '/tienda', search: '?categoria=juguetes' }, state: { restoreCatalog: true, focusProduct: 'abc' } })
  assert.deepEqual(nav.catalogReturnTarget(null, 'abc'), { to: { pathname: '/tienda', search: '' }, state: { restoreCatalog: false, focusProduct: 'abc' } })
})

test('restaurar solo al volver (botón o Atrás) y con la misma dirección', () => {
  const snap = { urlSearch: '', page: 2 }
  assert.equal(nav.shouldRestore(snap, { state: { restoreCatalog: true }, navigationType: 'PUSH', search: '' }), true)
  assert.equal(nav.shouldRestore(snap, { state: null, navigationType: 'POP', search: '' }), true)
  assert.equal(nav.shouldRestore(snap, { state: null, navigationType: 'PUSH', search: '' }), false) // menú «Tienda»: empieza de cero
  assert.equal(nav.shouldRestore(snap, { state: { restoreCatalog: true }, navigationType: 'PUSH', search: '?buscar=oso' }), false)
  assert.equal(nav.shouldRestore(null, { state: { restoreCatalog: true }, navigationType: 'PUSH', search: '' }), false)
})

test('recuerda el último producto abierto', () => {
  nav.rememberOpenedProduct('928db248-4fdf-4015-9395-e1d8a556517c')
  assert.equal(nav.readOpenedProduct(), '928db248-4fdf-4015-9395-e1d8a556517c')
})
