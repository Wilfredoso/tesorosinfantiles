// V7 · F6 — Mensajes de WhatsApp al vendedor: producto, carrito y pedido (comparados línea por línea).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildProductWhatsAppMessage, buildCartWhatsAppMessage, buildOrderWhatsAppMessage, WHATSAPP_CLOSING } from '../src/lib/whatsapp.js'

const SITE = 'https://tesorosinfantiles.netlify.app'
const ID1 = 'd65472a0-5b0e-4676-ae5e-857f29ed650c'
const ID2 = 'def189d5-3a93-4cb4-9b55-e193f2694456'
const ID3 = 'afcecf7d-8759-4115-b97a-20c77271a590'
const CLOSING = ['¿Le gustaría conocer algún otro detalle del producto?', '"No dude en preguntarnos, estamos aquí para ayudarle."']

const items = [
  { id: ID1, name: 'Mundo de sonidos y texturas SAFARI', condition: 'Nuevo', quantity: 1, price: 225 },
  { id: ID2, name: 'Jugando con Números - libro pizarra', condition: 'Nuevo', variant: 'Color Azul', quantity: 1, price: 99 },
  { id: ID3, name: 'En la Selva – libro de texturas de silicona', condition: 'Nuevo', quantity: 1, price: 100 },
]
const productBlocks = [
  'Producto Nº 1',
  'Nombre del producto: Mundo de sonidos y texturas SAFARI',
  'Condición: Nuevo',
  'Cantidad pedido: 1',
  'Precio unitario: Bs 225.00',
  'Precio total 1: 1 x Bs 225.00 = Bs 225.00',
  '',
  'Producto Nº 2',
  'Link del producto:',
  `${SITE}/producto/${ID2}`,
  '',
  'Nombre del producto: Jugando con Números - libro pizarra',
  'Condición: Nuevo',
  'Variante: Color Azul',
  'Cantidad pedido: 1',
  'Precio unitario: Bs 99.00',
  'Precio total 2: 1 x Bs 99.00 = Bs 99.00',
  '',
  'Producto Nº 3',
  'Link del producto:',
  `${SITE}/producto/${ID3}`,
  '',
  'Nombre del producto: En la Selva – libro de texturas de silicona',
  'Condición: Nuevo',
  'Cantidad pedido: 1',
  'Precio unitario: Bs 100.00',
  'Precio total 3: 1 x Bs 100.00 = Bs 100.00',
]

test('A · producto: enlace solo al principio, sin saludo ni stock, con el cierre', () => {
  const msg = buildProductWhatsAppMessage({ id: ID1, name: 'Mundo de sonidos y texturas SAFARI', condition: 'Nuevo', price: 225, stock: 2, min_age_months: 0, max_age_months: 60 })
  assert.deepEqual(msg.split('\n'), [
    `${SITE}/producto/${ID1}`,
    '',
    'Nombre del producto: Mundo de sonidos y texturas SAFARI',
    'Condición: Nuevo',
    'Precio: Bs 225.00',
    'Edad recomendada: 0 a 5 años',
    '',
    ...CLOSING,
  ])
  assert.ok(!/Link del producto|Hola|Stock/.test(msg))
  assert.equal(WHATSAPP_CLOSING, CLOSING.join('\n'))
})

test('A · producto con oferta: conserva las líneas de precio', () => {
  const msg = buildProductWhatsAppMessage({ id: ID1, name: 'Pelota', condition: 'En Oferta', price: 100, offer_price: 80, stock: 0 }, Date.parse('2026-12-31T12:00:00Z'))
  const lines = msg.split('\n')
  assert.equal(lines[0], `${SITE}/producto/${ID1}`)
  assert.ok(lines.some((l) => l.startsWith('Precio')), 'tiene precio')
  assert.ok(!msg.includes('Stock') && !msg.includes('Sin stock'))
  assert.deepEqual(lines.slice(-2), CLOSING)
})

test('B · carrito: enlace del Nº 1 al principio; Nº 2 y siguientes con «Link del producto:»; cierre bajo el TOTAL', () => {
  const msg = buildCartWhatsAppMessage(items, 424)
  assert.deepEqual(msg.split('\n'), [
    `${SITE}/producto/${ID1}`,
    '',
    'SOLICITUD DESDE CARRITO DE COMPRA:',
    '',
    ...productBlocks,
    '',
    '💰 TOTAL: Bs 424.00',
    '',
    ...CLOSING,
  ])
  assert.ok(!msg.includes('Hola, estoy interesado'))
  assert.equal(msg.split(`${SITE}/producto/${ID1}`).length - 1, 1, 'el enlace del Nº 1 aparece una sola vez')
})

test('B · carrito de un solo producto', () => {
  const msg = buildCartWhatsAppMessage([items[0]], 225)
  assert.ok(msg.startsWith(`${SITE}/producto/${ID1}\n\nSOLICITUD DESDE CARRITO DE COMPRA:\n\nProducto Nº 1\nNombre del producto:`))
  assert.ok(!msg.includes('Link del producto'))
})

test('C · pedido con envío: «Datos de envío:», sin saludo ni «Productos:», cierre bajo el TOTAL', () => {
  const form = { firstName: 'CARLOS', lastName: 'GÓMEZ', phone: '68413374', deliveryMethod: 'delivery', addressType: 'cercado', deliveryMedium: 'delivery', deliveryAddress: 'En la plaza Colón N 2345', notes: 'Me confirma el precio de delivery' }
  const msg = buildOrderWhatsAppMessage(form, items, 424)
  assert.deepEqual(msg.split('\n'), [
    `${SITE}/producto/${ID1}`,
    '',
    'Cliente: CARLOS GÓMEZ',
    'Celular: 68413374',
    '',
    'Datos de envío:',
    'Método de entrega: Envío a Domicilio / Departamento',
    'Zona: Cercado / Cochabamba',
    'Medio de envío: Delivery',
    'Dirección de entrega: En la plaza Colón N 2345',
    'Notas: Me confirma el precio de delivery',
    '',
    ...productBlocks,
    '',
    '💰 TOTAL: Bs 424.00',
    '',
    ...CLOSING,
  ])
  assert.ok(!msg.includes('Hola, quiero realizar') && !msg.includes('Productos:'))
})

test('C · pedido con retiro en tienda: «Datos de retiro:»; provincia conserva sus datos', () => {
  const pickup = buildOrderWhatsAppMessage({ firstName: 'ANA', lastName: 'PAZ', phone: '70000000', deliveryMethod: 'pickup', pickupLocation: 'en-tienda', notes: '' }, [items[1]], 99, { address: 'Calle 1', mapUrl: 'https://maps.example/x' })
  const lines = pickup.split('\n')
  assert.equal(lines[0], `${SITE}/producto/${ID2}`)
  const i = lines.indexOf('Datos de retiro:')
  assert.ok(i > 0)
  assert.equal(lines[i + 1], 'Método de entrega: Retiro en Tienda / Lugar Específico')
  assert.ok(lines.includes('Dirección de la tienda: Calle 1') && lines.includes('Notas: Ninguna'))
  assert.ok(!pickup.includes('Datos de envío'))
  const prov = buildOrderWhatsAppMessage({ firstName: 'A', lastName: 'B', phone: '7', deliveryMethod: 'delivery', addressType: 'provincia', carrierCompany: 'Trans Copacabana', province: 'La Paz' }, [items[0]], 225)
  assert.ok(prov.includes('Datos de envío:\nMétodo de entrega: Envío a Domicilio / Departamento\nZona: Provincia / Otro Departamento\nEmpresa o línea de transporte: Trans Copacabana'))
})

test('Líneas sin id (pedidos antiguos): no se inventa un enlace', () => {
  const msg = buildCartWhatsAppMessage([{ name: 'Antiguo', quantity: 1, price: 10 }, { name: 'Otro', quantity: 1, price: 5 }], 15)
  assert.ok(msg.startsWith('SOLICITUD DESDE CARRITO DE COMPRA:'))
  assert.ok(!msg.includes('undefined') && !msg.includes('Link del producto'))
})
