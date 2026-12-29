// V7 · FASE 4 — Administración → Productos: vista en la dirección, filtros de la consulta y cantidades.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readAdminView, writeAdminView, applyAdminFilters, applyCategory, countsFromRows, countsArgs, escapeLike, conditionValues, sortOf, NO_CATEGORY } from '../src/lib/adminProducts.js'
import { CONDITIONS } from '../src/lib/conditions.js'

const P = (q) => new URLSearchParams(q)

test('Vista ↔ dirección: valores válidos, por defecto y conserva ?tab=', () => {
  const v = readAdminView(P('buscar=lego&categoria=c1&estado=inactivos&condicion=Usado&stock=bajo&orden=precio-desc&pagina=3&por=50'), CONDITIONS)
  assert.deepEqual(v, { search: 'lego', category: 'c1', status: 'inactivos', condition: 'Usado', stock: 'bajo', sort: 'precio-desc', page: 3, pageSize: 50 })
  const bad = readAdminView(P('estado=x&condicion=Raro&stock=y&orden=z&pagina=-2&por=33'), CONDITIONS)
  assert.deepEqual([bad.status, bad.condition, bad.stock, bad.sort, bad.page, bad.pageSize], ['', '', '', 'recientes', 1, null])
  const out = writeAdminView(P('tab=productos&buscar=viejo'), { search: '  ', category: 'c2', status: '', condition: '', stock: 'agotados', sort: 'recientes', page: 1, pageSize: 20 })
  assert.equal(out.toString(), 'tab=productos&categoria=c2&stock=agotados', 'solo lo distinto del valor por defecto')
  assert.equal(writeAdminView(P(''), { sort: 'nombre', page: 2, pageSize: 100 }).toString(), 'orden=nombre&pagina=2&por=100')
})

// Constructor de consultas simulado: registra las llamadas
const fake = () => {
  const calls = []
  const q = new Proxy({}, { get: (_, k) => (k === 'calls' ? calls : (...a) => (calls.push([k, ...a]), q)) })
  return q
}

test('Filtros → consulta de Supabase', () => {
  const q = applyCategory(applyAdminFilters(fake(), { search: ' 50% off_ ', status: 'activos', condition: 'En Oferta', stock: 'bajo' }, 4), 'c1')
  assert.deepEqual(q.calls, [
    ['ilike', 'name', '%50\\% off\\_%'],
    ['eq', 'is_active', true],
    ['in', 'condition', ['En Oferta', 'Oferta Nuevo']],
    ['gte', 'stock', 1],
    ['lte', 'stock', 4],
    ['eq', 'category_id', 'c1'],
  ])
  assert.deepEqual(applyCategory(applyAdminFilters(fake(), { status: 'inactivos', condition: 'Nuevo', stock: 'agotados' }, 3), NO_CATEGORY).calls, [
    ['eq', 'is_active', false], ['eq', 'condition', 'Nuevo'], ['lte', 'stock', 0], ['is', 'category_id', null],
  ])
  assert.deepEqual(applyCategory(applyAdminFilters(fake(), {}, 3), '').calls, [])
  assert.equal(escapeLike('a\\b'), 'a\\\\b')
  assert.deepEqual(conditionValues('En Promoción'), ['En Promoción', 'Oferta Usado'])
  assert.deepEqual(sortOf('nada'), sortOf('recientes'))
})

test('Cantidades por categoría (función 031 o consulta liviana) y parámetros', () => {
  assert.deepEqual(countsFromRows([{ category_id: 'c1', total: 98 }, { category_id: 'c2', total: '10' }, { category_id: null, total: 2 }]), { all: 110, byCategory: { c1: 98, c2: 10, [NO_CATEGORY]: 2 } })
  assert.deepEqual(countsFromRows([{ category_id: 'c1' }, { category_id: 'c1' }, { category_id: null }]), { all: 3, byCategory: { c1: 2, [NO_CATEGORY]: 1 } })
  assert.deepEqual(countsArgs({ search: ' x ', status: 'inactivos', condition: '', stock: 'bajo' }, 0), { p_search: 'x', p_active: false, p_condition: null, p_stock: 'bajo', p_low_max: 3 })
})
