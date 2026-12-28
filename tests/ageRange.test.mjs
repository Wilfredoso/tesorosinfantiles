// V7 · FASE 1 — Edad mínima y máxima recomendada (en meses), texto único, filtros de la Tienda y detector.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatAgeRange, formatProductAge, rangeFromAgeGroups, productAgeRange, ageMatches, normalizeAgeFilter, describeAgeFilter, validateAgeRange, monthsFromParts, partsFromMonths, formatMonths } from '../src/lib/ageGroups.js'
import { filterCatalog, hasActiveFilters } from '../src/lib/catalogFilters.js'
import { parseAgeRange } from '../netlify/lib/meta/detect.mjs'

test('formatAgeRange: los ejemplos del requerimiento y otros casos', () => {
  const cases = [
    [0, 12, '0 a 12 meses'], [12, 36, '1 a 3 años'], [24, 60, '2 a 5 años'], [36, 72, '3 a 6 años'],
    [12, null, 'Desde 1 año'], [0, null, 'Desde el nacimiento'], [24, null, 'Desde 2 años'], [18, null, 'Desde 18 meses'],
    [6, 24, '6 meses a 2 años'], [18, 36, '18 meses a 3 años'], [0, 24, '0 a 2 años'], [0, 18, '0 a 18 meses'], [12, 18, '12 a 18 meses'],
    [30, 48, '2 años y 6 meses a 4 años'], [36, 36, '3 años'], [1, null, 'Desde 1 mes'],
  ]
  for (const [min, max, out] of cases) assert.equal(formatAgeRange(min, max), out, `${min}–${max}`)
  assert.equal(formatAgeRange(null, null), '')
  assert.equal(formatAgeRange(null, 24), '')
  assert.equal(formatAgeRange(36, 24), 'Desde 3 años', 'una máxima inválida no se muestra')
  assert.equal(formatMonths(25), '2 años y 1 mes')
})

test('Conversión de los grupos anteriores (misma regla que la migración 030)', () => {
  assert.deepEqual(rangeFromAgeGroups(['2-3 años', '3-4 años', '4-5 años', '5-6 años']), { min: 24, max: 72 })
  assert.deepEqual(rangeFromAgeGroups(['0-12 meses', '1-2 años', '2-3 años', '3-4 años', '4-5 años']), { min: 0, max: 60 })
  assert.deepEqual(rangeFromAgeGroups(['3-4 años', '0-12 meses']), { min: 0, max: 48 }, 'salteados: del más bajo al más alto')
  assert.deepEqual(rangeFromAgeGroups(['raro']), { min: null, max: null })
  assert.deepEqual(rangeFromAgeGroups(null), { min: null, max: null })
  // Las columnas nuevas mandan; si faltan (antes de la 030), se usan los grupos
  assert.deepEqual(productAgeRange({ min_age_months: 12, max_age_months: null, age_groups: ['0-12 meses'] }), { min: 12, max: null })
  assert.deepEqual(productAgeRange({ age_groups: ['3-4 años'] }), { min: 36, max: 48 })
  assert.equal(formatProductAge({ age_groups: ['2-3 años', '3-4 años', '4-5 años', '5-6 años'] }), '2 a 6 años')
  assert.equal(formatProductAge({}), '')
})

test('Formulario: años + meses → meses, y validación', () => {
  assert.equal(monthsFromParts(2, 6), 30)
  assert.equal(monthsFromParts('', 3), null)
  assert.deepEqual(partsFromMonths(30), { years: 2, months: 6 })
  assert.deepEqual(partsFromMonths(null), { years: '', months: 0 })
  assert.equal(validateAgeRange(null, null), null)
  assert.equal(validateAgeRange(12, null), null)
  assert.equal(validateAgeRange(36, 36), null)
  assert.match(validateAgeRange(36, 24), /no puede superar/)
  assert.match(validateAgeRange(null, 24), /mínima/)
  assert.match(validateAgeRange(300, null), /18 años/)
})

const P = (id, min, max) => ({ id, name: id, price: 10, min_age_months: min, max_age_months: max })
const catalog = [P('bebe', 0, 12), P('1a3', 12, 36), P('2a5', 24, 60), P('3a6', 36, 72), P('desde1', 12, null), P('nac', 0, null), P('sin', null, null)]
const ids = (f) => catalog.filter((p) => ageMatches(p, f)).map((p) => p.id)

test('Filtro A «X años y más»: aptos a partir de esa edad; sin edad no aparece', () => {
  assert.deepEqual(ids({ mode: 'min', min: 0 }), ['bebe', '1a3', '2a5', '3a6', 'desde1', 'nac'])
  assert.deepEqual(ids({ mode: 'min', min: 1 }), ['1a3', '2a5', '3a6', 'desde1', 'nac'], '0 a 12 meses no es para 1 año y más')
  assert.deepEqual(ids({ mode: 'min', min: 3 }), ['2a5', '3a6', 'desde1', 'nac'])
  assert.deepEqual(ids({ mode: 'min', min: 6 }), ['desde1', 'nac'], 'la máxima NULL = sin límite')
})

test('Filtro B «Desde / Hasta»: rangos que se cruzan; NULL = sin límite', () => {
  assert.deepEqual(ids({ mode: 'range', from: 0, to: 1 }), ['bebe', 'nac'])
  assert.deepEqual(ids({ mode: 'range', from: 1, to: 3 }), ['1a3', '2a5', 'desde1', 'nac'])
  assert.deepEqual(ids({ mode: 'range', from: 4, to: 5 }), ['2a5', '3a6', 'desde1', 'nac'])
  assert.deepEqual(ids({ mode: 'range', from: 5, to: '' }), ['3a6', 'desde1', 'nac'], 'Hasta vacío = sin límite')
  assert.equal(normalizeAgeFilter({ mode: 'range', from: 3, to: 2 }), null, 'Hasta menor que Desde no filtra')
  assert.equal(normalizeAgeFilter({ mode: 'range', from: '', to: '' }), null)
  assert.equal(normalizeAgeFilter({ mode: 'min', min: '' }), null)
  assert.equal(normalizeAgeFilter({ ages: ['3-4 años'] }), null, 'el formato anterior se ignora')
  assert.deepEqual([describeAgeFilter({ mode: 'min', min: 1 }), describeAgeFilter({ mode: 'range', from: 1, to: 3 }), describeAgeFilter({ mode: 'range', from: 2, to: '' })], ['1 año y más', 'de 1 a 3 años', 'desde 2 años'])
})

test('filterCatalog: la edad se combina con búsqueda y precio (Tienda y PDF «con filtros actuales»)', () => {
  const r = filterCatalog(catalog, { search: 'a', age: { mode: 'min', min: 3 }, maxPrice: '20' })
  assert.deepEqual(r.map((p) => p.id), ['2a5', '3a6', 'nac'])
  assert.equal(hasActiveFilters({ age: { mode: 'min', min: 2 } }), true)
  assert.equal(hasActiveFilters({ age: { mode: 'min', min: '' } }), false)
  assert.equal(filterCatalog(catalog, { age: null }).length, catalog.length)
})

test('Detector de Facebook: edad en meses desde el texto', () => {
  assert.deepEqual(parseAgeRange('Edad recomendada: desde 18 meses'), { min: 18, max: null })
  assert.deepEqual(parseAgeRange('de 3 a 5 años'), { min: 36, max: 60 })
  assert.deepEqual(parseAgeRange('0 a 12 meses'), { min: 0, max: 12 })
  assert.deepEqual(parseAgeRange('Edad recomendada desde los 3 años'), { min: 36, max: null })
  assert.equal(parseAgeRange('sin edad'), null)
})
