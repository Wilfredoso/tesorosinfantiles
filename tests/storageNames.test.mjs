// V7-M5f — Nombres de archivo que Supabase Storage acepta (antes: «Fábulas_de_Granja.png» → 400 InvalidKey).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { safeStorageName, storagePathFor, uploadErrorReason } from '../src/lib/storageNames.js'

// Lo que Supabase Storage admite en una clave (sin tildes ni otros caracteres especiales)
const VALID = /^[A-Za-z0-9_.-]+$/

test('safeStorageName: quita tildes, «ñ», «ü», emojis y signos; conserva el nombre original', () => {
  const cases = [
    ['Fábulas_de_Granja.png', 'Fabulas_de_Granja.png'],
    ['Muñeco Pingüino.JPG', 'Muneco-Pinguino.jpg'],
    ['  foto  con   espacios .jpeg', 'foto-con-espacios.jpeg'],
    ['¡Oferta! ¿Libro? (2).webp', 'Oferta-Libro-2.webp'],
    ['🦄🌈.png', 'imagen.png'],
    ['Cami 🦎 el camaleón.png', 'Cami-el-camaleon.png'],
    ['sin-extension', 'sin-extension'],
    ['.png', 'png'],
    ['', 'imagen'],
    [null, 'imagen'],
    ['ÁÉÍÓÚ áéíóú Ññ Üü.PNG', 'AEIOU-aeiou-Nn-Uu.png'],
    ['a/b\\c.png', 'a-b-c.png'],
  ]
  for (const [inp, out] of cases) {
    assert.equal(safeStorageName(inp), out, String(inp))
    assert.match(safeStorageName(inp), VALID)
  }
  const long = safeStorageName(`${'Libro troquelado '.repeat(10)}.png`)
  assert.ok(long.length <= 84 && long.endsWith('.png') && !/-\.png$/.test(long), long)
})

test('storagePathFor: carpeta + fecha + sufijo aleatorio + nombre seguro', () => {
  assert.equal(storagePathFor('products', 'Fábulas_de_Granja.png', 1797945164317, 'ab12cd34'), 'products/1797945164317-ab12cd34-Fabulas_de_Granja.png')
  const a = storagePathFor('products', 'x.png', 1)
  const b = storagePathFor('products', 'x.png', 1)
  assert.notEqual(a, b, 'dos fotos con el mismo nombre en el mismo milisegundo no chocan')
  assert.match(storagePathFor('categories', 'Niños 3–5 años.jpg').split('/')[1], VALID)
})

test('uploadErrorReason: mensajes en español', () => {
  assert.equal(uploadErrorReason({ statusCode: '400', error: 'InvalidKey', message: 'Invalid key: products/x' }), 'el nombre del archivo no es válido')
  assert.equal(uploadErrorReason({ message: 'The object exceeded the maximum allowed size', statusCode: '413' }), 'el archivo es demasiado grande')
  assert.equal(uploadErrorReason({ message: 'mime type image/heic is not supported' }), 'ese tipo de archivo no está permitido')
  assert.equal(uploadErrorReason(null), 'inténtalo de nuevo')
})
