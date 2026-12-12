// V7-M3 — Detección de productos con las 6 publicaciones REALES de la página (tests/fixtures/meta-posts-reales.json)
// y casos de precio, edad, medidas, fotos y publicaciones sin producto.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { detectProducts, detectCatalogProduct, classifyLine, parseAge, parseDimensions, parsePrices, inlineList, cleanLine } from '../netlify/lib/meta/detect.mjs'

const REAL = JSON.parse(readFileSync(new URL('./fixtures/meta-posts-reales.json', import.meta.url), 'utf8'))
const REAL2 = JSON.parse(readFileSync(new URL('./fixtures/meta-posts-reales-2.json', import.meta.url), 'utf8'))
const photos = (n, desc = []) => Array.from({ length: n }, (_, i) => ({ id: `f${i}`, type: 'photo', ...(desc[i] ? { description: desc[i] } : {}) }))
const names = (r) => r.candidates.map((c) => c.name)

test('Real 1 — «Colección de amor»: 3 libros de una lista con emojis, tamaño compartido, sin precio', () => {
  const r = detectProducts({ message: REAL[0], media: photos(3) })
  assert.equal(r.kind, 'multi')
  assert.deepEqual(names(r), ['Te Amo, Mamá', 'Te Amo, Papá', 'Te Amo, tal como eres'])
  for (const c of r.candidates) {
    assert.equal(c.price, null)
    assert.ok(c.issues.includes('sin_precio'))
    assert.deepEqual([c.width_cm, c.length_cm], [22.5, 21.5])
    assert.equal(c.category_hint, 'Libros')
    assert.match(c.description, /14 páginas/)
    assert.ok(!/plaza Colón|Envíos/.test(c.description), 'sin líneas de entrega')
  }
})

test('Real 2 — Baby Einstein: 2 títulos tras «Títulos:», edad desde 18 meses', () => {
  const r = detectProducts({ message: REAL[1], media: photos(2) })
  assert.deepEqual(names(r), ['Baby Einstein Animales Asombrosos', 'Baby Einstein ¡Allá Vamos!'])
  assert.deepEqual(r.candidates[0].age_groups, ['1-2 años', '2-3 años', '3-4 años', '4-5 años', '5-6 años'])
  assert.deepEqual([r.candidates[0].width_cm, r.candidates[0].length_cm], [26, 23])
  assert.deepEqual(r.candidates[0].suggested_photo_ids, ['f0'], '2 fotos y 2 libros: sugerencia por orden, sin asignar')
  assert.deepEqual(r.candidates[0].photo_ids, [])
  assert.deepEqual(r.unassignedPhotoIds, ['f0', 'f1'])
})

test('Real 3 — «Pequeñas Aventuras: …, …, … y … (4 libros)»: lista en una sola línea', () => {
  const r = detectProducts({ message: REAL[2], media: photos(5) })
  assert.deepEqual(names(r), ['Pequeñas Aventuras: La granja', 'Pequeñas Aventuras: Unicornios', 'Pequeñas Aventuras: Números', 'Pequeñas Aventuras: Letras'])
  assert.ok(!r.candidates[0].issues.includes('conteo_no_coincide'))
  assert.deepEqual([r.candidates[0].width_cm, r.candidates[0].length_cm], [21.5, 28])
})

test('Real 4 y 5 — listas con corazones; «2 años en adelante» y «edad mínima: 2 años»', () => {
  const r4 = detectProducts({ message: REAL[3], media: photos(3) })
  assert.deepEqual(names(r4), ['Mi Primer 1-2-3 – Troquelado', 'Mis primeras formas - troquelado', 'Mis primeros animales - troquelado'])
  assert.deepEqual(r4.candidates[0].age_groups, ['2-3 años', '3-4 años', '4-5 años', '5-6 años'])
  assert.deepEqual([r4.candidates[0].width_cm, r4.candidates[0].length_cm], [13, 17.5])
  const r5 = detectProducts({ message: REAL[4], media: photos(4) })
  assert.deepEqual(names(r5), ['Grandes mujeres de Dios - Mini Biblia', 'Oraciones para Niños Pequeños', 'Oraciones para Niñas pequeñas', 'Grandes oraciones para pequeños'])
  assert.equal(r5.candidates[0].age_groups[0], '2-3 años')
})

test('Real 6 — «No se vende separado»: 1 solo producto (colección) con los 4 títulos en la descripción y todas las fotos', () => {
  const r = detectProducts({ message: REAL[5], media: photos(4) })
  assert.equal(r.kind, 'set')
  assert.deepEqual(names(r), ['Libros con Relieve: colección 4 libros'])
  assert.match(r.candidates[0].description, /^Incluye: Animales de la granja, Animales de la Selva, Animales Marinos, Insectos\./)
  assert.deepEqual(r.candidates[0].photo_ids, ['f0', 'f1', 'f2', 'f3'])
  assert.deepEqual([r.candidates[0].width_cm, r.candidates[0].length_cm], [17.2, 17.2])
})

test('Un producto con precio; varios con precio cada uno; «c/u»; conteo que no coincide → ambiguo', () => {
  const one = detectProducts({ message: 'Rompecabezas de madera 24 piezas\nPrecio: Bs. 99,50\nEdad: 3-4 años\nEntregas en plaza Colón', media: photos(2) })
  assert.equal(one.kind, 'single')
  assert.deepEqual([one.candidates[0].name, one.candidates[0].price, one.candidates[0].status], ['Rompecabezas de madera 24 piezas', 99.5, 'ready'])
  assert.deepEqual(one.candidates[0].age_groups, ['3-4 años'])
  assert.deepEqual(one.candidates[0].photo_ids, ['f0', 'f1'])
  const many = detectProducts({ message: 'Carritos\n🚗 Auto rojo Bs 35\n🚙 Camioneta azul Bs 45', media: photos(2) })
  assert.deepEqual(many.candidates.map((c) => [c.name, c.price]), [['Auto rojo', 35], ['Camioneta azul', 45]])
  const each = detectProducts({ message: 'Libros para colorear\n💜 Unicornios\n💙 Dinosaurios\nBs 25 c/u', media: [] })
  assert.deepEqual(each.candidates.map((c) => c.price), [25, 25])
  assert.ok(each.candidates[0].issues.includes('sin_fotos'))
  // v2: «Set de 3 cuentos» con un precio es UN set (se pide confirmar la estructura)
  const set = detectProducts({ message: 'Set de 3 cuentos\n📕 Caperucita\n📗 Los tres cerditos\nBs 90', media: [] })
  assert.deepEqual([set.kind, set.candidates.length, set.candidates[0].price], ['set', 1, 90])
  assert.ok(set.candidates[0].issues.includes('confirmar_estructura'))
  const odd = detectProducts({ message: 'Juguetes de 3 modelos\n🚗 Auto\n🚙 Camioneta\nBs 90', media: [] })
  assert.equal(odd.candidates[0].status, 'ambiguous')
  assert.ok(odd.candidates[0].issues.includes('conteo_no_coincide') && odd.candidates[0].issues.includes('precio_compartido'))
})

test('0 productos: sin texto o sin señales de producto (las fotos quedan sin asignar)', () => {
  assert.deepEqual([detectProducts({ message: '', media: photos(2) }).candidates.length, detectProducts({ message: '', media: photos(2) }).unassignedPhotoIds], [0, ['f0', 'f1']])
  const hi = detectProducts({ message: '¡Feliz fin de semana a todos! 🌞', media: photos(1) })
  assert.equal(hi.kind, 'none')
  assert.equal(hi.reason, 'No parece una publicación de producto')
})

test('Fotos asignadas por su descripción cuando coincide con el nombre', () => {
  const r = detectProducts({ message: 'Títulos:\n🩷 Te Amo, Mamá\n💙 Te Amo, Papá', media: photos(3, ['Te amo mamá', '', 'Libro te amo papá']) })
  assert.deepEqual(r.candidates.map((c) => c.photo_ids), [['f0'], ['f2']])
  assert.deepEqual(r.unassignedPhotoIds, ['f1'])
})

test('Piezas: líneas, precios, edades, medidas y listas en línea', () => {
  assert.equal(cleanLine('✨🔠📚 Hola mundo 🎨'), 'Hola mundo')
  assert.equal(classifyLine('🔸Tamaño: 22.5 x 21.5 cm.').type, 'attribute')
  assert.equal(classifyLine('🦁No se vende separado').type, 'set_signal')
  assert.equal(classifyLine('Entregas en correo o plaza Colón').type, 'delivery')
  assert.equal(classifyLine('🧡Mi Primer 1-2-3 – Troquelado').type, 'item')
  assert.equal(classifyLine('Títulos disponibles en esta serie:').type, 'header')
  assert.deepEqual(parsePrices('Antes Bs 120, ahora 99,90 Bs. Precio: 80'), [120, 99.9, 80])
  assert.deepEqual(parseAge('de 3 a 5 años'), ['3-4 años', '4-5 años'])
  assert.deepEqual(parseAge('0 a 12 meses'), ['0-12 meses'])
  assert.equal(parseAge('sin edad'), null)
  assert.deepEqual(parseDimensions('Volumen de 13 x 17.5 cm.'), { width: 13, length: 17.5 })
  assert.deepEqual(parseDimensions('150 x 200 mm'), { width: 15, length: 20 })
  assert.equal(inlineList('Libros con Relieve: colección 4 libros'), null)
  assert.equal(inlineList('Juguete: rojo y azul'), null, 'sin «(N …)» exige al menos 3 ítems')
})

test('Catálogo: 1 producto por ítem; precio de Meta en texto', () => {
  const r = detectCatalogProduct({ external_id: '77', message: '📚 Libro Te Amo Mamá', extra: { price: 'Bs120.00', description: 'Para bebés de 1 a 3 años' }, media: [{ id: '77:0', type: 'photo', src: 'x' }] })
  assert.equal(r.candidates.length, 1)
  assert.deepEqual([r.candidates[0].name, r.candidates[0].price, r.candidates[0].status], ['Libro Te Amo Mamá', 120, 'ready'])
  assert.deepEqual(r.candidates[0].age_groups, ['1-2 años', '2-3 años'])
  assert.equal(detectCatalogProduct({ message: 'X', extra: { price: 'BOB 1.250,50' }, media: [] }).candidates[0].price, 1250.5)
  assert.equal(detectCatalogProduct({ message: 'X', extra: { price: null }, media: [] }).candidates[0].status, 'incomplete')
})

// ---------------------------------------------------------------------------
// V7-M4 — Detector v2: las 5 publicaciones reales que la v1 contaba como «varios productos»
// ---------------------------------------------------------------------------
test('Real v2 — 5 publicaciones de UN producto con una lista de su contenido', () => {
  const exp = [
    ['BIBLIOTECA DE 12 LIBROS DE CARTÓN DISNEY JUNIOR - mi primera biblioteca', /^Incluye: P de pirata, La magia del estetoscopio, .*Los amigos de la casa\./],
    ['Cuentos de Grimm – 10 Cuentos clásicos que despiertan la imaginación', /^Incluye: Blancanieves, Hansel y Gretel, .*La bella durmiente\./],
    ['Tour en la Granja', /Tour en la Granja/],
    ['Xilófono de Princesas de Disney', /^Incluye: Jazmín de Aladino, Cenicienta, .*Bella \(la Bella y la Bestia\)\./],
    ['Mi primera biblioteca de Colores', /^Incluye: Rojo, Naranja, Azul, Amarillo, Verde, Violeta\./],
  ]
  REAL2.forEach((m, i) => {
    const r = detectProducts({ message: m, media: photos(4) })
    assert.equal(r.candidates.length, 1, `#${i + 1}`)
    assert.equal(r.candidates[0].name, exp[i][0], `#${i + 1}`)
    assert.match(r.candidates[0].description, exp[i][1], `#${i + 1}`)
    assert.deepEqual(r.candidates[0].photo_ids, ['f0', 'f1', 'f2', 'f3'], 'todas las fotos al único producto')
  })
  const tour = detectProducts({ message: REAL2[2], media: [] }).candidates[0]
  assert.deepEqual([tour.width_cm, tour.length_cm, tour.age_groups[0]], [25, 20, '2-3 años'])
  assert.match(tour.description, /Un volumen en tapa dura/)
})

test('Real v2 — los 6 ejemplos de M3 siguen igual (3, 2, 4, 3, 4 y 1)', () => {
  assert.deepEqual(REAL.map((m) => detectProducts({ message: m, media: [] }).candidates.length), [3, 2, 4, 3, 4, 1])
})

test('Estructura confirmada a mano: gana a la detección automática', () => {
  const multi = detectProducts({ message: REAL2[0], media: photos(2) }, { structure: 'multi' })
  assert.equal(multi.candidates.length, 12)
  assert.equal(multi.confirmed, true)
  assert.ok(!multi.candidates[0].issues.includes('confirmar_estructura'))
  const single = detectProducts({ message: REAL[0], media: photos(3) }, { structure: 'single' })
  assert.deepEqual([single.kind, single.candidates.length], ['set', 1])
  assert.match(single.candidates[0].description, /^Incluye: Te Amo, Mamá, Te Amo, Papá, Te Amo, tal como eres\./)
  const none = detectProducts({ message: REAL[0], media: photos(3) }, { structure: 'none' })
  assert.deepEqual([none.candidates.length, none.unassignedPhotoIds.length], [0, 3])
  const noList = detectProducts({ message: 'Peluche oso grande Bs 60', media: [] }, { structure: 'multi' })
  assert.equal(noList.candidates[0].status, 'ambiguous')
  assert.ok(noList.candidates[0].issues.includes('lista_no_encontrada'))
})

test('Emojis con tono de piel y espacios antes de signos no quedan en el nombre', () => {
  assert.equal(cleanLine('🎹Xilófono de Princesas 👸🏻 de Disney📍'), 'Xilófono de Princesas de Disney')
  assert.equal(cleanLine('- ⁠👸🏻Bella ( la Bella y la Bestia)'), 'Bella (la Bella y la Bestia)')
})

// ---------------------------------------------------------------------------
// V7-M5 — Detector v3: productos que describen su propio contenido (ejemplo real n.º 12)
// ---------------------------------------------------------------------------
test('Real v3 — «Colección mi primera biblioteca»: 3 productos (cada uno con 6 mini libros), no 6', () => {
  const [m] = JSON.parse(readFileSync(new URL('./fixtures/meta-posts-reales-3.json', import.meta.url), 'utf8'))
  const r = detectProducts({ message: m, media: photos(4) })
  assert.equal(r.kind, 'multi')
  assert.deepEqual(names(r), ['Colección Animales', 'Colección Colores', 'Colección Cuentos clásicos'])
  assert.match(r.candidates[0].description, /^Tiene 6 mini libros\. Incluye: bosque, granja, insectos, mar, salvaje, bebés\./)
  assert.match(r.candidates[2].description, /Incluye: Caperucita, Los tres cerditos, Pinocho, Blancanieves, Ricitos de Oro, La bella durmiente\./)
  assert.deepEqual([r.candidates[0].width_cm, r.candidates[0].length_cm], [23, 17], 'medida de la caja')
  assert.equal(r.candidates[0].age_groups[0], '1-2 años')
  assert.ok(!r.candidates[0].issues.includes('conteo_no_coincide'), '«6 mini libros» es de cada colección')
  // los 11 ejemplos anteriores no cambian
  assert.deepEqual(REAL.map((x) => detectProducts({ message: x, media: [] }).candidates.length), [3, 2, 4, 3, 4, 1])
  assert.deepEqual(REAL2.map((x) => detectProducts({ message: x, media: [] }).candidates.length), [1, 1, 1, 1, 1])
})
