// V7 · FASE 3 — «Agregar al carrito» del detalle con las mismas reglas de variantes que las fichas.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addToCartAction, parseVariants } from '../src/lib/variants.js'
import { unitsToAdd } from '../src/lib/cartStock.js'

test('Reglas de variantes (iguales al icono del carrito de las fichas)', () => {
  assert.deepEqual(addToCartAction([], ''), { add: true, variant: null }, 'sin variantes: directo')
  assert.deepEqual(addToCartAction(['Rojo'], ''), { add: true, variant: 'Rojo' }, 'una variante: directo, sin elegir')
  assert.deepEqual(addToCartAction(['Rojo', 'Azul'], ''), { choose: true }, 'dos o más sin elegir: ventana de variantes')
  assert.deepEqual(addToCartAction(['Rojo', 'Azul'], 'Azul'), { add: true, variant: 'Azul' }, 'elegida en «Elige una opción»: directo')
  assert.deepEqual(addToCartAction(['Rojo', 'Azul'], 'Verde'), { choose: true }, 'una elección inválida no se agrega')
  assert.deepEqual(addToCartAction(parseVariants('Color Azul, Color Rosa'), ''), { choose: true })
})

test('Cantidad de pedido: mínimo 1, sin pasar el stock que queda (compartido entre variantes)', () => {
  assert.equal(unitsToAdd(5, 0), 1, 'desde las fichas sigue siendo 1')
  assert.equal(unitsToAdd(5, 0, 3), 3)
  assert.equal(unitsToAdd(5, 3, 4), 2)
  assert.equal(unitsToAdd(5, 0, 0), 1)
  assert.equal(unitsToAdd(5, 0, 'x'), 1)
})
