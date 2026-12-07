// V7-1 — Umbral de «Stock bajo» (src/lib/stock.js) y guardado de store_settings (storeSettingsApi.js)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LOW_STOCK_DEFAULT, LOW_STOCK_LIMITS, normalizeLowStockMax, parseLowStockInput, isLowStock, lowStockRangeLabel } from '../src/lib/stock.js'
import { saveStoreSettings, isMissingColumnError } from '../src/lib/storeSettingsApi.js'

test('valor por defecto 2 y límites 1–99', () => {
  assert.equal(LOW_STOCK_DEFAULT, 2)
  assert.deepEqual({ ...LOW_STOCK_LIMITS }, { min: 1, max: 99 })
})

test('normalizeLowStockMax: entero 1–99; todo lo demás vuelve a 2', () => {
  for (const [v, out] of [[1, 1], [2, 2], [7, 7], ['7', 7], [99, 99], ['', 2], [null, 2], [undefined, 2], [0, 2], ['0', 2], [100, 2], ['100', 2], [2.5, 2], ['2.5', 2], ['abc', 2], [-3, 2]]) {
    assert.equal(normalizeLowStockMax(v), out, `valor ${JSON.stringify(v)}`)
  }
})

test('parseLowStockInput: solo enteros 1–99 escritos sin decimales (el campo no corrige en silencio)', () => {
  for (const [v, out] of [['1', 1], [' 2 ', 2], ['99', 99], ['0', null], ['100', null], ['2.5', null], ['2,5', null], ['', null], ['-1', null], ['1e1', null], ['abc', null]]) {
    assert.equal(parseLowStockInput(v), out, `entrada ${JSON.stringify(v)}`)
  }
})

test('isLowStock: 1 ≤ stock ≤ N; el 0 nunca; decimales se truncan como en el Dashboard', () => {
  assert.equal(isLowStock(0, 2), false)
  assert.equal(isLowStock(1, 2), true)
  assert.equal(isLowStock(2, 2), true)
  assert.equal(isLowStock(3, 2), false)
  assert.equal(isLowStock(1, 1), true)
  assert.equal(isLowStock(2, 1), false)
  assert.equal(isLowStock(99, 99), true)
  assert.equal(isLowStock(5), false) // sin umbral = 2
  assert.equal(isLowStock(2, 'x'), true) // umbral inválido = 2
})

test('etiqueta del rango: «1 a N»', () => {
  assert.equal(lowStockRangeLabel(2), '1 a 2')
  assert.equal(lowStockRangeLabel(1), '1 a 1')
  assert.equal(lowStockRangeLabel(15), '1 a 15')
  assert.equal(lowStockRangeLabel(), '1 a 2')
})

function fakeClient({ updateData = null, updateError = null, insertData = null, insertError = null } = {}) {
  const log = []
  const client = {
    from: (table) => ({
      update: (payload) => {
        log.push(['update', table, payload])
        const q = { eq: () => q, select: () => q, maybeSingle: () => Promise.resolve({ data: updateData, error: updateError }) }
        return q
      },
      insert: (payload) => {
        log.push(['insert', table, payload])
        const q = { select: () => q, single: () => Promise.resolve({ data: insertData, error: insertError }) }
        return q
      },
    }),
  }
  return { client, log }
}

test('saveStoreSettings: update de la fila 1; si no existe, insert; errores se devuelven', async () => {
  let f = fakeClient({ updateData: { id: 1, low_stock_max: 3 } })
  let r = await saveStoreSettings({ low_stock_max: 3 }, f.client)
  assert.deepEqual(r, { data: { id: 1, low_stock_max: 3 }, error: null })
  assert.deepEqual(f.log, [['update', 'store_settings', { low_stock_max: 3 }]])

  f = fakeClient({ updateData: null, insertData: { id: 1, low_stock_max: 4 } })
  r = await saveStoreSettings({ low_stock_max: 4 }, f.client)
  assert.equal(r.data.low_stock_max, 4)
  assert.deepEqual(f.log.map((l) => l[0]), ['update', 'insert'])
  assert.deepEqual(f.log[1][2], { id: 1, low_stock_max: 4 })

  f = fakeClient({ updateError: { code: '42703', message: 'column low_stock_max does not exist' } })
  r = await saveStoreSettings({ low_stock_max: 4 }, f.client)
  assert.equal(r.data, null)
  assert.equal(isMissingColumnError(r.error), true)
  assert.equal(f.log.length, 1) // con error no intenta insertar
})
