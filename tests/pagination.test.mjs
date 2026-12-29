// V7 · FASE 2 — Paginación responsiva de la Tienda (lógica pura).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pageItems, pageRange, pageKeepingFirst, totalPagesFor, clampPage, validPageSize, STORE_PAGE_SIZES } from '../src/lib/pagination.js'

test('pageItems: primera, última, vecinas y «…»; siempre la misma cantidad de botones', () => {
  assert.deepEqual(pageItems(7, 15), [1, '…', 5, 6, 7, 8, 9, '…', 15])
  assert.deepEqual(pageItems(1, 15), [1, 2, 3, 4, 5, 6, 7, '…', 15])
  assert.deepEqual(pageItems(3, 15), [1, 2, 3, 4, 5, 6, 7, '…', 15])
  assert.deepEqual(pageItems(5, 15), [1, 2, 3, 4, 5, 6, 7, '…', 15])
  assert.deepEqual(pageItems(6, 15), [1, '…', 4, 5, 6, 7, 8, '…', 15])
  assert.deepEqual(pageItems(15, 15), [1, '…', 9, 10, 11, 12, 13, 14, 15])
  assert.deepEqual(pageItems(11, 15), [1, '…', 9, 10, 11, 12, 13, 14, 15])
  assert.deepEqual(pageItems(10, 15), [1, '…', 8, 9, 10, 11, 12, '…', 15])
  assert.deepEqual(pageItems(2, 5), [1, 2, 3, 4, 5])
  assert.deepEqual(pageItems(4, 9), [1, 2, 3, 4, 5, 6, 7, 8, 9])
  assert.deepEqual(pageItems(1, 1), [1])
  assert.deepEqual(pageItems(99, 15).at(-1), 15, 'una página fuera de rango se ajusta')
  // Con cientos de páginas la lista no crece
  assert.equal(pageItems(250, 500).length, 9)
  for (const t of [10, 15, 125, 500]) for (const p of [1, 2, 3, Math.ceil(t / 2), t - 2, t - 1, t]) assert.equal(pageItems(p, t).length, 9, `${p}/${t}`)
})

test('pageRange: «Mostrando 9–16 de 114 productos | Página 2 de 15»', () => {
  assert.deepEqual(pageRange(114, 2, 8), { from: 9, to: 16, total: 114, page: 2, totalPages: 15 })
  assert.deepEqual(pageRange(114, 15, 8), { from: 113, to: 114, total: 114, page: 15, totalPages: 15 })
  assert.deepEqual(pageRange(114, 99, 24), { from: 97, to: 114, total: 114, page: 5, totalPages: 5 })
  assert.deepEqual(pageRange(0, 3, 8), { from: 0, to: 0, total: 0, page: 1, totalPages: 1 })
  assert.equal(totalPagesFor(1000, 12), 84)
  assert.equal(clampPage('x', 5), 1)
})

test('Cambiar la cantidad por página mantiene a la vista el primer producto', () => {
  assert.equal(pageKeepingFirst(3, 8, 24), 1) // producto 17 → página 1 de 24
  assert.equal(pageKeepingFirst(4, 8, 12), 3) // producto 25 → página 3 de 12 (25–36)
  assert.equal(pageKeepingFirst(2, 24, 8), 4) // producto 25 → página 4 de 8
  assert.equal(pageKeepingFirst(1, 8, 16), 1)
  assert.deepEqual(STORE_PAGE_SIZES, [8, 12, 16, 24])
  assert.equal(validPageSize('16'), 16)
  assert.equal(validPageSize(10), 8)
})
