// V7-3b — Stock compartido entre variantes (cartStock.js, CartContext.cartReducer, revalidación)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lineKey, productUnitsInCart, maxForLine, remainingForProduct, allocateStock } from '../src/lib/cartStock.js'
import { cartReducer } from '../src/lib/cartReducer.js'
import { revalidateItems } from '../src/lib/cartRevalidation.js'

const P = { id: 'p1', name: 'Pelota', price: 10, stock: 3, images: [], condition: 'Nuevo', is_active: true }
const line = (variant, quantity, extra = {}) => ({ id: 'p1', name: 'Pelota', price: 10, regularPrice: null, offer: null, image: null, stock: 3, variant, condition: 'Nuevo', quantity, ...extra })
const add = (state, variant, quantity, product = P) => cartReducer(state, { type: 'ADD_ITEM', payload: line(variant, quantity, { stock: product.stock }) })
const summary = (state) => state.items.map((i) => `${i.variant || '-'}:${i.quantity}`).join(' ')

test('helpers: unidades del producto en el carrito, tope por línea y restante', () => {
  const items = [line('Rojo', 2), line('Azul', 1), { ...line(null, 5), id: 'otro' }]
  assert.equal(lineKey(items[0]), 'p1__Rojo')
  assert.equal(productUnitsInCart(items, 'p1'), 3)
  assert.equal(productUnitsInCart(items, 'p1', 'p1__Rojo'), 1)
  assert.equal(maxForLine(items, items[0]), 2) // 3 − 1 (Azul)
  assert.equal(maxForLine(items, items[1]), 1) // 3 − 2 (Rojo)
  assert.equal(remainingForProduct(items, 'p1', 3), 0)
  assert.equal(remainingForProduct(items, 'p1', 5), 2)
})

test('carrito: el stock (3) se reparte entre variantes; nunca se pasa del total', () => {
  let s = { items: [] }
  s = add(s, 'Rojo', 3)
  assert.equal(summary(s), 'Rojo:3')
  s = add(s, 'Azul', 1) // ya no queda stock: no se agrega la línea
  assert.equal(summary(s), 'Rojo:3')
  s = cartReducer(s, { type: 'UPDATE_QUANTITY', payload: { key: 'p1__Rojo', quantity: 1 } })
  s = add(s, 'Azul', 5) // quedan 2
  assert.equal(summary(s), 'Rojo:1 Azul:2')
  s = cartReducer(s, { type: 'UPDATE_QUANTITY', payload: { key: 'p1__Rojo', quantity: 9 } }) // máximo 3 − 2 = 1
  assert.equal(summary(s), 'Rojo:1 Azul:2')
  s = add(s, 'Azul', 1) // Azul ya está en su máximo (3 − 1)
  assert.equal(summary(s), 'Rojo:1 Azul:2')
  s = cartReducer(s, { type: 'REMOVE_ITEM', payload: { key: 'p1__Rojo' } })
  s = cartReducer(s, { type: 'UPDATE_QUANTITY', payload: { key: 'p1__Azul', quantity: 3 } })
  assert.equal(summary(s), 'Azul:3')
})

test('carrito: productos sin variante y productos distintos se comportan como en V6', () => {
  let s = { items: [] }
  s = add(s, null, 2)
  s = add(s, null, 5)
  assert.equal(summary(s), '-:3')
  s = cartReducer(s, { type: 'ADD_ITEM', payload: { ...line(null, 4), id: 'p2', stock: 10 } })
  assert.deepEqual(s.items.map((i) => `${i.id}:${i.quantity}`), ['p1:3', 'p2:4'])
})

test('carrito: el stock recién leído se copia a todas las líneas del producto', () => {
  let s = { items: [line('Rojo', 1), line('Azul', 1)] }
  s = add(s, 'Rojo', 1, { ...P, stock: 5 })
  assert.deepEqual(s.items.map((i) => i.stock), [5, 5])
})

test('allocateStock: en el orden del carrito; la primera línea conserva su cantidad', () => {
  const items = [line('Rojo', 2), line('Azul', 2), line('Verde', 1)]
  const out = allocateStock(items, new Map([['p1', 3]]))
  assert.deepEqual([...out.values()], [2, 1, 0])
})

test('revalidación: reparte el stock actual entre variantes y bloquea la línea que se queda sin unidades', () => {
  const items = [line('Rojo', 2), line('Azul', 2), line('Verde', 1)]
  const r = revalidateItems(items, [{ ...P, stock: 3 }], Date.now())
  assert.deepEqual(r.items.map((i) => [i.variant, i.quantity, Boolean(i.unavailable)]), [['Rojo', 2, false], ['Azul', 1, false], ['Verde', 1, true]])
  assert.equal(r.blocked.length, 1)
  assert.match(r.changes.find((c) => c.key === 'p1__Azul').message, /se comparte entre las variantes; para esta quedan 1 unidad/)
  assert.match(r.changes.find((c) => c.key === 'p1__Verde').message, /ya está en otras variantes de tu carrito/)
})

test('revalidación: una sola línea mantiene el mensaje de V6', () => {
  const r = revalidateItems([line(null, 5)], [{ ...P, stock: 2 }], Date.now())
  assert.equal(r.items[0].quantity, 2)
  assert.equal(r.changes[0].message, '«Pelota»: solo hay 2 unidades; ajustamos tu cantidad.')
  const sinStock = revalidateItems([line('Rojo', 1)], [{ ...P, stock: 0 }], Date.now())
  assert.equal(sinStock.blocked.length, 1)
})
