// V7-3 — Cantidad del detalle de producto (src/lib/quantity.js)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { availableToAdd, clampQuantity } from '../src/lib/quantity.js'

test('availableToAdd: stock menos lo que ya hay en el carrito para esa línea, nunca negativo', () => {
  assert.equal(availableToAdd(5, 0), 5)
  assert.equal(availableToAdd(5, 2), 3)
  assert.equal(availableToAdd(5, 5), 0)
  assert.equal(availableToAdd(5, 9), 0)
  assert.equal(availableToAdd(0, 0), 0)
  assert.equal(availableToAdd('4', undefined), 4)
  assert.equal(availableToAdd(null, 0), 0)
})

test('clampQuantity: entero entre 1 y lo disponible', () => {
  const cases = [
    ['1', 5, 1], ['5', 5, 5], ['6', 5, 5], ['99', 5, 5],
    ['0', 5, 1], ['', 5, 1], ['-3', 5, 1], ['abc', 5, 1], [null, 5, 1], [undefined, 5, 1],
    ['2.7', 5, 2], ['2,7', 5, 2], [' 3 ', 5, 3], [4, 5, 4],
    ['3', 0, 0], ['', 0, 0], // sin disponibles no se puede agregar
    ['3', 1, 1],
  ]
  for (const [raw, available, out] of cases) assert.equal(clampQuantity(raw, available), out, `clampQuantity(${JSON.stringify(raw)}, ${available})`)
})
