// V7-4 — Catálogo PDF rediseñado: paginación 2×5, ajuste de texto, pie configurable y marca desde Configuración.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsPDF } from 'jspdf'
import { inflateSync } from 'node:zlib'
import {
  PER_PAGE, pageCount, pageLabel, wrapText, fitTextLines, fitFooterText, footerLayout, initialsOf,
  headerDateParts, brandingFromSettings, DEFAULT_BRANDING, buildCatalogPdf, pdfSafe,
} from '../src/lib/catalogPdf.js'

// Medidor monoespaciado simple: cada carácter mide 0,5 × tamaño
// Texto de un PDF comprimido: descomprime los flujos de contenido (FlateDecode)
const pdfText = (doc) => {
  const buf = Buffer.from(doc.output('arraybuffer'))
  const bin = buf.toString('latin1')
  let out = ''
  const re = /stream\r?\n/g
  let m
  while ((m = re.exec(bin))) {
    const start = m.index + m[0].length
    const end = bin.indexOf('endstream', start)
    try { out += inflateSync(buf.subarray(start, end)).toString('latin1') } catch { /* flujo no comprimido */ }
  }
  return out
}
const mono = (t, size = 10) => t.length * size * 0.5

test('10 productos por página (2 × 5): 1, 9, 10, 11, 14, 20, 25 productos', () => {
  assert.equal(PER_PAGE, 10)
  const cases = { 0: 1, 1: 1, 9: 1, 10: 1, 11: 2, 14: 2, 20: 2, 25: 3 }
  for (const [n, pages] of Object.entries(cases)) assert.equal(pageCount(Number(n)), pages, `${n} productos`)
  assert.equal(pageLabel(1, 2), 'Página 1 de 2')
})

test('wrapText: respeta el ancho y corta palabras demasiado largas', () => {
  const lines = wrapText('Set de bloques magnéticos', 50, mono)
  for (const l of lines) assert.ok(mono(l) <= 50, l)
  assert.equal(lines.join(' '), 'Set de bloques magnéticos')
  const long = wrapText('Supercalifragilisticoespialidoso', 40, mono)
  assert.ok(long.length > 1 && long.every((l) => mono(l) <= 40))
})

test('fitTextLines: baja el tamaño hasta que entra; si no, recorta con «...»', () => {
  const ok = fitTextLines('TESOROS INFANTILES ABBY', 80, mono, { maxLines: 2, sizes: [12, 10, 8] })
  assert.equal(ok.truncated, false)
  assert.ok(ok.lines.length <= 2 && ok.lines.every((l) => mono(l, ok.size) <= 80))
  const cut = fitTextLines('uno dos tres cuatro cinco seis siete ocho nueve diez', 20, mono, { maxLines: 2, sizes: [8] })
  assert.equal(cut.truncated, true)
  assert.equal(cut.lines.length, 2)
  assert.ok(cut.lines[1].endsWith('...') && mono(cut.lines[1], 8) <= 20)
  assert.deepEqual(fitTextLines('   ', 20, mono).lines, [])
})

test('Pie: bloques vacíos se omiten y los demás se reparten el ancho conservando su icono', () => {
  assert.equal(footerLayout(['', '', ''], { x: 10, width: 150 }).length, 0)
  const one = footerLayout(['', 'Envíos a toda Bolivia', ''], { x: 10, width: 150 })
  assert.deepEqual(one.map((i) => [i.slot, i.x, i.w]), [[1, 10, 150]])
  const two = footerLayout(['Compra segura', '  ', 'Atención personalizada'], { x: 0, width: 100 })
  assert.deepEqual(two.map((i) => [i.slot, i.x, i.w]), [[0, 0, 50], [2, 50, 50]])
  assert.equal(footerLayout(DEFAULT_BRANDING.footer, { width: 90 }).length, 3)
})

test('Pie: un texto de 60 caracteres entra completo (3 o 4 líneas) en el ancho real de un bloque', () => {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const measure = (t, size) => doc.setFont('helvetica', 'bold').setFontSize(size).getTextWidth(t)
  const t60 = 'Compras seguras y promociones especiales todas las semanas!!'
  assert.equal(t60.length, 60)
  const fit = fitFooterText(t60, 153 / 3 - 13.5, measure)
  assert.equal(fit.truncated, false)
  assert.equal(fit.lines.join(' '), t60)
})

test('Iniciales del logo alternativo y fecha/hora en hora de Bolivia', () => {
  assert.equal(initialsOf('TESOROS INFANTILES ABBY'), 'TI')
  assert.equal(initialsOf('ñandú feliz'), 'ÑF')
  assert.equal(initialsOf(''), '')
  const { date, time } = headerDateParts(Date.parse('2026-12-05T23:27:00Z'))
  assert.equal(date, '5 de diciembre de 2026')
  assert.match(time, /^a las 7:27 p\. ?m\.$/)
  assert.ok(!/[  ]/.test(time))
})

test('Marca desde Configuración: valores por defecto, vacíos respetados y logo del encabezado', () => {
  assert.deepEqual(brandingFromSettings({}), { ...DEFAULT_BRANDING, footer: [...DEFAULT_BRANDING.footer] })
  const b = brandingFromSettings({
    catalog_pdf_name: '', catalog_pdf_slogan: ' Juguetes que hacen feliz ', catalog_pdf_footer_1: 'Compra segura',
    catalog_pdf_footer_2: '', catalog_pdf_footer_3: 'Atención', site_logo_url: 'https://x/logo.png',
  })
  assert.equal(b.name, '')
  assert.equal(b.slogan, 'Juguetes que hacen feliz')
  assert.deepEqual(b.footer, ['Compra segura', '', 'Atención'])
  assert.equal(b.logoUrl, 'https://x/logo.png')
})

test('buildCatalogPdf: páginas correctas y textos de marca en el PDF (también vacíos y con tildes)', async () => {
  const p = (i) => ({ id: `p${i}`, name: `Juguete ñandú ${i}`, price: 10 + i, stock: 1, images: [], age_groups: ['1-2 años'], condition: 'Nuevo' })
  const NOW = Date.parse('2026-12-05T23:27:00Z')
  for (const [n, pages] of [[1, 1], [10, 1], [11, 2], [25, 3]]) {
    const doc = await buildCatalogPdf(Array.from({ length: n }, (_, i) => p(i)), { title: 'Catálogo completo', now: NOW })
    assert.equal(doc.getNumberOfPages(), pages)
  }
  const doc = await buildCatalogPdf([p(1)], {
    title: 'Solo productos usados', now: NOW,
    branding: { name: 'Tesoros Ñ', slogan: '¡Diversión!', footer: ['', 'Envíos a toda Bolivia', ''] },
  })
  const raw = pdfText(doc)
  assert.ok(raw.includes('(TESOROS \xd1)'), 'nombre en mayúsculas')
  assert.ok(raw.includes('Env\xedos a toda Bolivia'))
  assert.ok(raw.includes('P\xe1gina 1 de 1'))
  assert.ok(raw.includes('\xa1Diversi\xf3n!'), 'lema')
  assert.ok(!raw.includes('Compra segura'), 'bloque vacío omitido')
  const noName = pdfText(await buildCatalogPdf([p(1)], { title: 'x', now: NOW, branding: { name: '', slogan: '' } }))
  assert.ok(!noName.includes('TESOROS'))
  assert.ok(pdfText(await buildCatalogPdf([p(1)], { title: 'x', now: NOW })).includes('(INFANTILES ABBY)'), 'nombre por defecto en 2 líneas')
  assert.equal(pdfSafe('Juguetes “felices” 🎁'), 'Juguetes "felices"')
})
