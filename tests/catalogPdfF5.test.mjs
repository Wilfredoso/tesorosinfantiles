// V7 · FASE 5 — Catálogo PDF: orden A–Z, «Desc. Catálogo PDF», WhatsApp, enlaces, título y «Tienda online».
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'
import {
  sortCatalogProducts, whatsappDigits, whatsappChatUrl, whatsappPdfInfo, limitLines, wrapText, fitWhatsappFooter,
  cardTailHeight, brandingFromSettings, nextPageOf, prevPageOf, fitTextWithTrailing, catalogEntry, buildCatalogPdf, DEFAULT_BRANDING,
} from '../src/lib/catalogPdf.js'
import { catalogDescForSave, CATALOG_DESC_MAX } from '../src/lib/productDetails.js'
import { validateCandidateFields, CATALOG_DESC_MAX as SERVER_MAX } from '../netlify/lib/meta/review.mjs'
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/lib/storeSettings.js'

const mono = (t, size = 10) => t.length * size * 0.5
const pdfRaw = (doc) => Buffer.from(doc.output('arraybuffer')).toString('latin1')
const pdfText = (doc) => {
  const buf = Buffer.from(doc.output('arraybuffer'))
  const bin = buf.toString('latin1')
  let out = ''
  const re = /stream\r?\n/g
  let m
  while ((m = re.exec(bin))) {
    const start = m.index + m[0].length
    const end = bin.indexOf('endstream', start)
    try { out += inflateSync(buf.subarray(start, end)).toString('latin1') } catch { /* sin comprimir */ }
  }
  return out
}
const count = (s, sub) => s.split(sub).length - 1
const SITE = 'https://tesorosinfantiles.netlify.app'

test('5.7 orden A–Z en español: mayúsculas, tildes, Ñ y números; no modifica la lista original', () => {
  const names = ['zapato', 'Ñandú', 'nube', 'árbol', 'Arcoíris', 'Bloques 10', 'bloques 2', 'Oso', 'Ábaco', 'ola']
  const list = names.map((name, i) => ({ id: `id${i}`, name }))
  const sorted = sortCatalogProducts(list).map((p) => p.name)
  assert.deepEqual(sorted, ['Ábaco', 'árbol', 'Arcoíris', 'bloques 2', 'Bloques 10', 'nube', 'Ñandú', 'ola', 'Oso', 'zapato'])
  assert.equal(list[0].name, 'zapato', 'la lista recibida no cambia')
  // Mismo nombre: desempate estable por id; nombre vacío o nulo no rompe
  assert.deepEqual(sortCatalogProducts([{ id: 'b', name: 'Pelota' }, { id: 'a', name: 'pelota' }, { id: 'c', name: null }]).map((p) => p.id), ['c', 'a', 'b'])
})

test('5.5 WhatsApp: normalización para wa.me sin inventar el código de país', () => {
  assert.equal(whatsappDigits('+591 (694) 13-321'), '59169413321')
  assert.equal(whatsappDigits('59169413321'), '59169413321')
  assert.equal(whatsappDigits('+1 555 123 4567'), '15551234567', 'conserva otro código de país')
  assert.equal(whatsappDigits('69413321'), '69413321', 'no agrega 591 por su cuenta')
  for (const bad of ['', null, undefined, '123', 'abc', '1234567890123456']) assert.equal(whatsappDigits(bad), null)
  assert.equal(whatsappChatUrl('+591 69413321'), 'https://wa.me/59169413321')
  assert.equal(whatsappChatUrl(''), null)
  const info = whatsappPdfInfo('59169413321')
  assert.equal(info.header, 'Pedidos al Num. +591 69413321')
  assert.equal(info.footerLabel, 'Pedidos al Número')
  assert.equal(info.url, 'https://wa.me/59169413321')
  assert.equal(whatsappPdfInfo(''), null)
  const fit = fitWhatsappFooter(info, 45, mono)
  assert.equal(fit.lines[fit.lines.length - 1], '+591 69413321', 'el número va completo en su propia línea')
  assert.equal(fit.truncated, false)
})

test('5.9 «Tienda online»: máximo 2 líneas y configuración con y sin la migración 032', () => {
  assert.equal(limitLines('a\nb\nc\nd', 2), 'a\nb c d')
  assert.equal(limitLines('una línea', 2), 'una línea')
  assert.deepEqual(wrapText('Tienda online\nCochabamba', 1000, mono), ['Tienda online', 'Cochabamba'], 'respeta el salto de línea')
  assert.equal(DEFAULT_SETTINGS.catalog_pdf_store_text, '')
  assert.equal(normalizeSettings({ catalog_pdf_name: 'X' }).catalog_pdf_store_text, '', 'sin la 032: vacío')
  assert.equal(normalizeSettings({ catalog_pdf_store_text: 'x'.repeat(120) }).catalog_pdf_store_text.length, 80)
  const b = brandingFromSettings({ catalog_pdf_store_text: '  Tienda online Cochabamba - Bolivia  ', whatsapp_number: '+591 69413321' })
  assert.equal(b.storeText, 'Tienda online Cochabamba - Bolivia')
  assert.equal(b.whatsapp, '59169413321')
  assert.equal(brandingFromSettings({}).storeText, '')
  assert.equal(brandingFromSettings({}).whatsapp, null)
  assert.equal(DEFAULT_BRANDING.whatsapp, null)
})

test('5.3 «Desc. Catálogo PDF»: guardado, validación en el servidor y datos de la ficha', () => {
  assert.equal(CATALOG_DESC_MAX, 250)
  assert.equal(SERVER_MAX, CATALOG_DESC_MAX)
  assert.equal(catalogDescForSave('  Resumen  '), 'Resumen')
  assert.equal(catalogDescForSave('   '), null)
  assert.equal(catalogDescForSave('a\r\nb'), 'a\nb')
  assert.equal(catalogDescForSave('x'.repeat(300)).length, 250)
  const base = { name: 'Pelota', condition: 'Nuevo', stock: 1 }
  assert.equal(validateCandidateFields({ ...base, catalog_description: '  Corto  ' }).values.catalog_description, 'Corto')
  assert.equal(validateCandidateFields({ ...base }).values.catalog_description, null)
  assert.equal(validateCandidateFields({ ...base, catalog_description: 'x'.repeat(251) }).errors.catalog_description, 'Máximo 250 caracteres')
  assert.equal(validateCandidateFields({ ...base, description: 'Original', catalog_description: 'Resumen' }).values.description, 'Original', 'no toca la descripción')
  const e = catalogEntry({ id: 'afcecf7d-8759-4115-b97a-20c77271a590', name: 'Pelota', price: 10, catalog_description: ' Resumen ', min_age_months: 0, max_age_months: null })
  assert.equal(e.url, `${SITE}/producto/afcecf7d-8759-4115-b97a-20c77271a590`)
  assert.equal(e.catalogDesc, 'Resumen')
  assert.equal(e.age, 'Desde el nacimiento', '5.4: edad única desde min/max en meses')
  assert.equal(catalogEntry({ id: 'x', name: 'A', price: 1 }).catalogDesc, null)
})

test('5.3 el resumen deja siempre lugar para Edad, Variante y Dimensión', () => {
  const lh = 7 * 0.3528 * 1.22
  assert.ok(cardTailHeight({}, 50, mono) < 0.1, 'sin datos: no reserva espacio')
  const full = cardTailHeight({ age: '2 a 5 años', variant: 'Rojo', dimensions: '10 cm × 20 cm' }, 200, mono)
  assert.ok(Math.abs(full - (3 * (0.3 + lh) + 0.01)) < 1e-6)
  const longVariant = cardTailHeight({ variant: 'Rojo, Azul, Verde, Amarillo, Naranja, Morado, Rosado' }, 20, mono)
  assert.ok(Math.abs(longVariant - (0.3 + 2 * lh + 0.01)) < 1e-6, 'la variante ocupa como máximo 2 líneas')
})

test('buildCatalogPdf: A–Z, enlaces en cada página y bloques de WhatsApp / Tienda online opcionales', async () => {
  const NOW = Date.parse('2026-12-29T18:00:00Z')
  const names = ['Zapato', 'árbol', 'Ñandú', 'nube', 'Bloques 10', 'Bloques 2']
  const prods = Array.from({ length: 25 }, (_, i) => ({ id: `id-${String(i).padStart(2, '0')}`, name: `${names[i % names.length]} ${i}`, price: 10, stock: 1, images: [], condition: 'Nuevo', catalog_description: i % 2 ? 'Resumen del producto' : null }))
  const branding = brandingFromSettings({ catalog_pdf_name: 'TESOROS INFANTILES ABBY', catalog_pdf_slogan: '¡Pequeños lectores!', catalog_pdf_store_text: 'Tienda online Cochabamba - Bolivia', whatsapp_number: '59169413321' })
  const doc = await buildCatalogPdf(prods, { title: 'Catálogo completo', now: NOW, branding })
  assert.equal(doc.getNumberOfPages(), 3)
  const raw = pdfRaw(doc)
  assert.equal(count(raw, `/URI (${SITE}/tienda)`), 3, '«Tienda online» enlazado en las 3 páginas')
  assert.equal(count(raw, '/URI (https://wa.me/59169413321)'), 6, 'encabezado y pie de cada página')
  for (const p of prods) assert.equal(count(raw, `/URI (${SITE}/producto/${p.id})`), 1, `nombre enlazado: ${p.id}`)
  const text = pdfText(doc)
  assert.ok(text.includes('(Tienda online Cochabamba - Bolivia)'))
  assert.ok(text.includes('(Pedidos al Num. +591 69413321)'))
  assert.ok(text.includes('(+591 69413321)'), 'número del pie')
  assert.ok(text.includes('(Resumen del producto)'))
  // Orden: árbol… antes que Bloques 2 antes que Bloques 10 … nube antes que Ñandú antes que Zapato
  const at = (s) => text.indexOf(`(${s})`)
  assert.ok(at('\xe1rbol 1') < at('Bloques 2 5') && at('Bloques 2 5') < at('Bloques 10 4'), 'á junto a la a y «Bloques 2» antes que «Bloques 10»')
  assert.ok(at('nube 3') < at('\xd1and\xfa 2') && at('\xd1and\xfa 2') < at('Zapato 0'))

  // F5c: ‹ = anterior (no en la 1) y › = siguiente (no en la última), página completa (/Fit): 2 + 2 enlaces
  assert.equal(count(raw, '/Fit]'), 4)
  assert.deepEqual([prevPageOf(1, 3), prevPageOf(2, 3), prevPageOf(3, 3)], [null, 1, 2])
  assert.deepEqual([nextPageOf(1, 3), nextPageOf(2, 3), nextPageOf(3, 3)], [2, 3, null])
  assert.equal(prevPageOf(1, 1), null)
  assert.equal(nextPageOf(1, 1), null)
  // Sin número ni «Tienda online»: no hay bloques ni enlaces de esos tipos
  const plain = await buildCatalogPdf(prods.slice(0, 3), { title: 'x', now: NOW, branding: brandingFromSettings({ catalog_pdf_store_text: '', whatsapp_number: '' }) })
  const rawPlain = pdfRaw(plain)
  assert.equal(count(rawPlain, 'wa.me'), 0)
  assert.equal(count(rawPlain, `${SITE}/tienda`), 0)
  assert.ok(!pdfText(plain).includes('Pedidos al'))
  assert.equal(count(rawPlain, `${SITE}/producto/`), 3)
  assert.equal(count(rawPlain, '/Fit]'), 0, 'con una sola página el botón no lleva enlace')
})

test('F5c: el ↗ siempre entra al final de la última línea', () => {
  const short = fitTextWithTrailing('Oso', 50, mono, { maxLines: 2, sizes: [10] }, 4)
  assert.deepEqual(short.lines, ['Oso'])
  // «aaaa bbbb» con ancho 45 (mono 10 pt = 5 mm por letra): entra en una línea, pero el ícono no → se reajusta
  const tight = fitTextWithTrailing('aaaa bbbb', 45, mono, { maxLines: 2, sizes: [10] }, 4)
  assert.deepEqual(tight.lines, ['aaaa', 'bbbb'])
  const last = tight.lines[tight.lines.length - 1]
  assert.ok(mono(last, tight.size) + 4 <= 45)
})

test('F5c: el verde se usa solo en WhatsApp', async () => {
  const NOW = Date.parse('2026-12-29T18:00:00Z')
  const prods = [{ id: 'a', name: 'Pelota', price: 10, stock: 1, images: [], condition: 'Nuevo' }]
  const green = /0\.15 0\.83 0\.4 (rg|RG)/ // C.green [37, 211, 102] en el contenido del PDF
  const withWa = pdfText(await buildCatalogPdf(prods, { title: 'x', now: NOW, branding: brandingFromSettings({ whatsapp_number: '59169413321' }) }))
  const noWa = pdfText(await buildCatalogPdf(prods, { title: 'x', now: NOW, branding: brandingFromSettings({ whatsapp_number: '' }) }))
  assert.ok(green.test(withWa), 'los botones de WhatsApp usan el verde')
  assert.ok(!green.test(noWa), 'sin WhatsApp no aparece ningún verde')
})
