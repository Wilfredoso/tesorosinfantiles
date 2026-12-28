// V7-M5g — Ordenar las fotos de un producto (la primera es la principal).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { moveImage, makePrimary } from '../src/lib/imageOrder.js'

const L = ['a', 'b', 'c', 'd']

test('moveImage: mueve y corre las demás, sin modificar la lista original', () => {
  assert.deepEqual(moveImage(L, 0, 2), ['b', 'c', 'a', 'd'])
  assert.deepEqual(moveImage(L, 3, 1), ['a', 'd', 'b', 'c'])
  assert.deepEqual(moveImage(L, 1, 2), ['a', 'c', 'b', 'd'])
  assert.deepEqual(L, ['a', 'b', 'c', 'd'])
})

test('moveImage: límites y valores inválidos', () => {
  assert.deepEqual(moveImage(L, 0, -1), L)
  assert.deepEqual(moveImage(L, 3, 9), L)
  assert.deepEqual(moveImage(L, 2, 99), ['a', 'b', 'd', 'c'])
  assert.deepEqual(moveImage(L, 9, 0), L)
  assert.deepEqual(moveImage(L, 1.5, 0), L)
  assert.deepEqual(moveImage(null, 0, 1), [])
  assert.notEqual(moveImage(L, 1, 1), L, 'siempre una lista nueva')
})

test('makePrimary: la foto pasa al primer lugar', () => {
  assert.deepEqual(makePrimary(L, 2), ['c', 'a', 'b', 'd'])
  assert.deepEqual(makePrimary(L, 0), L)
  assert.deepEqual(makePrimary(['x'], 0), ['x'])
})
