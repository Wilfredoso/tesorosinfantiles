// V6-3 — Controles de visualización de productos (store_settings + ProductCard)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_SETTINGS, PRODUCT_DISPLAY_OPTIONS, PRODUCT_DISPLAY_KEYS, normalizeSettings, productCardVisibility } from '../src/lib/storeSettings.js'

const withStock = { stock: 12 }
const zero = { stock: 0 }
const S = (o) => ({ ...DEFAULT_SETTINGS, ...o })

test('valores por defecto = comportamiento V5 (todo visible)', () => {
  assert.equal(DEFAULT_SETTINGS.product_stock_display, 'always')
  assert.equal(DEFAULT_SETTINGS.product_dimensions_display, 'show')
  assert.equal(DEFAULT_SETTINGS.product_category_display, 'show')
  assert.deepEqual(productCardVisibility(withStock, DEFAULT_SETTINGS), { stock: true, dimensions: true, category: true })
  assert.deepEqual(productCardVisibility(zero, DEFAULT_SETTINGS), { stock: true, dimensions: true, category: true })
})

test('las 7 configuraciones (3 de stock + 2 de dimensión + 2 de categoría)', () => {
  assert.equal(Object.values(PRODUCT_DISPLAY_OPTIONS).flat().length, 7)
  assert.deepEqual(PRODUCT_DISPLAY_KEYS, ['product_stock_display', 'product_dimensions_display', 'product_category_display'])
  // Stock
  assert.equal(productCardVisibility(withStock, S({ product_stock_display: 'always' })).stock, true)
  assert.equal(productCardVisibility(zero, S({ product_stock_display: 'always' })).stock, true)
  assert.equal(productCardVisibility(withStock, S({ product_stock_display: 'zero_only' })).stock, false)
  assert.equal(productCardVisibility(zero, S({ product_stock_display: 'zero_only' })).stock, true)
  assert.equal(productCardVisibility(withStock, S({ product_stock_display: 'hidden' })).stock, false)
  assert.equal(productCardVisibility(zero, S({ product_stock_display: 'hidden' })).stock, false)
  // Dimensión y categoría
  assert.equal(productCardVisibility(withStock, S({ product_dimensions_display: 'show' })).dimensions, true)
  assert.equal(productCardVisibility(withStock, S({ product_dimensions_display: 'hidden' })).dimensions, false)
  assert.equal(productCardVisibility(withStock, S({ product_category_display: 'show' })).category, true)
  assert.equal(productCardVisibility(withStock, S({ product_category_display: 'hidden' })).category, false)
})

test('los tres controles son independientes', () => {
  const v = productCardVisibility(zero, S({ product_stock_display: 'zero_only', product_dimensions_display: 'hidden', product_category_display: 'show' }))
  assert.deepEqual(v, { stock: true, dimensions: false, category: true })
})

test('normalizeSettings: sin migración 017 o con valores desconocidos vuelve a V5', () => {
  const v5row = { id: 1, whatsapp_number: '59170000000' } // fila V5: sin las columnas nuevas
  const n = normalizeSettings(v5row)
  assert.equal(n.product_stock_display, 'always')
  assert.equal(n.product_dimensions_display, 'show')
  assert.equal(n.product_category_display, 'show')
  const bad = normalizeSettings({ product_stock_display: 'xx', product_dimensions_display: 1, product_category_display: 'hidden' })
  assert.equal(bad.product_stock_display, 'always')
  assert.equal(bad.product_dimensions_display, 'show')
  assert.equal(bad.product_category_display, 'hidden')
  assert.equal(normalizeSettings(null).product_stock_display, 'always')
})

test('nunca modifica el producto', () => {
  const p = Object.freeze({ stock: 0, width_cm: 13, length_cm: 6, category: Object.freeze({ name: 'Juguetes' }) })
  productCardVisibility(p, S({ product_stock_display: 'hidden', product_dimensions_display: 'hidden', product_category_display: 'hidden' }))
  assert.deepEqual(p, { stock: 0, width_cm: 13, length_cm: 6, category: { name: 'Juguetes' } })
})

test('V7-1: normalizeSettings con y sin la migración 019', async () => {
  const { CATALOG_PDF_LIMITS } = await import('../src/lib/storeSettings.js')
  const old = normalizeSettings({ id: 1, product_stock_display: 'hidden' }) // fila sin las columnas de la 019
  assert.equal(old.low_stock_max, 2)
  assert.equal(old.catalog_pdf_name, 'TESOROS INFANTILES ABBY')
  assert.equal(old.catalog_pdf_slogan, '')
  assert.equal(old.catalog_pdf_footer_1, 'Compra segura')
  assert.equal(old.catalog_pdf_footer_2, 'Envíos a toda Bolivia')
  assert.equal(old.catalog_pdf_footer_3, 'Atención personalizada')
  assert.equal(old.product_stock_display, 'hidden') // lo de V6 se conserva

  const row = normalizeSettings({ low_stock_max: 7, catalog_pdf_name: '', catalog_pdf_slogan: 'Juguetes que hacen feliz', catalog_pdf_footer_1: 'x'.repeat(80) })
  assert.equal(row.low_stock_max, 7)
  assert.equal(row.catalog_pdf_name, '') // vacío se respeta (el PDF omite el título)
  assert.equal(row.catalog_pdf_slogan, 'Juguetes que hacen feliz')
  assert.equal(row.catalog_pdf_footer_1.length, CATALOG_PDF_LIMITS.catalog_pdf_footer_1) // recortado a 60
  assert.equal(normalizeSettings({ low_stock_max: 0 }).low_stock_max, 2)
  assert.equal(normalizeSettings({ low_stock_max: 150 }).low_stock_max, 2)
  assert.deepEqual({ ...CATALOG_PDF_LIMITS }, { catalog_pdf_name: 40, catalog_pdf_slogan: 50, catalog_pdf_footer_1: 60, catalog_pdf_footer_2: 60, catalog_pdf_footer_3: 60, catalog_pdf_store_text: 80 })
})
