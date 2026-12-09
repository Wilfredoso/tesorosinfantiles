// V7-M2 — Panel: consulta de lo leído (filtros, búsqueda literal, paginación) y bucle de lectura por lotes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listSourceItems, likePattern, mapRun, runFetchLoop } from '../src/lib/metaSources.js'

// Cliente falso que registra la cadena de llamadas de supabase-js
function fakeClient(result = { data: [], count: 0 }) {
  const calls = []
  const b = new Proxy({}, {
    get(_, name) {
      if (name === 'then') return (res) => res({ data: result.data, count: result.count, error: null })
      return (...args) => { calls.push([name, ...args]); return b }
    },
  })
  return { calls, client: { from: (t) => { calls.push(['from', t]); return b } } }
}

test('Búsqueda literal: %, _ y \\ no actúan como comodines', () => {
  assert.equal(likePattern(' 50% off_ya '), '%50\\% off\\_ya%')
  assert.equal(likePattern('a\\b'), '%a\\\\b%')
})

test('Lista: filtros por estado, «nuevas»/«modificadas» respecto de la última lectura y paginación de 20', async () => {
  const since = '2026-12-08T20:00:00Z'
  const { calls, client } = fakeClient({ data: [{ id: 1 }], count: 45 })
  const r = await listSourceItems({ source: 'post', filter: 'new', q: 'oso', page: 3, since }, client)
  assert.deepEqual(r, { rows: [{ id: 1 }], count: 45, pages: 3 })
  const names = calls.map((c) => c[0])
  assert.deepEqual(calls.find((c) => c[0] === 'gte'), ['gte', 'first_seen', since])
  assert.deepEqual(calls.find((c) => c[0] === 'ilike'), ['ilike', 'message', '%oso%'])
  assert.deepEqual(calls.find((c) => c[0] === 'range'), ['range', 40, 59])
  assert.ok(names.includes('order'))
  const changed = fakeClient()
  await listSourceItems({ source: 'post', filter: 'changed', since }, changed.client)
  assert.deepEqual(changed.calls.filter((c) => ['gte', 'lt'].includes(c[0])), [['gte', 'last_changed', since], ['lt', 'first_seen', since]])
  const missing = fakeClient()
  await listSourceItems({ source: 'catalog', filter: 'missing' }, missing.client)
  assert.ok(missing.calls.some((c) => c[0] === 'eq' && c[1] === 'status' && c[2] === 'missing'))
  assert.equal((await listSourceItems({ source: 'post' }, fakeClient({ data: [], count: 0 }).client)).pages, 1)
})

test('Bucle de lectura: empieza, continúa hasta terminar, se puede detener y reanudar', async () => {
  const mk = (o) => ({ id: 'r1', status: 'running', hasMore: true, fetched: 0, ...o })
  const script = [mk({ fetched: 100 }), mk({ fetched: 122, status: 'done', hasMore: false })]
  const seen = []
  const call = async (body) => { seen.push(body.action); return { run: script.shift() } }
  const progress = []
  const final = await runFetchLoop({ source: 'post', call, onProgress: (r) => progress.push(r.fetched) })
  assert.equal(final.status, 'done')
  assert.deepEqual(seen, ['start', 'continue'])
  assert.deepEqual(progress, [100, 122])

  const seen2 = []
  const call2 = async (b) => { seen2.push(b.action); return { run: b.action === 'stop' ? mk({ status: 'partial' }) : mk({}) } }
  let n = 0
  const stopped = await runFetchLoop({ source: 'post', call: call2, shouldStop: () => ++n > 1 })
  assert.equal(stopped.status, 'partial')
  assert.deepEqual(seen2, ['start', 'continue', 'stop'])

  const seen3 = []
  await runFetchLoop({ source: 'post', resumeRunId: 'r1', call: async (b) => { seen3.push(b); return { run: mk({ status: 'done', hasMore: false }) } } })
  assert.deepEqual(seen3, [{ action: 'continue', runId: 'r1' }])
})

test('mapRun: columnas de la base → vista del panel', () => {
  const r = mapRun({ id: 'x', source: 'post', status: 'partial', cursor: 'abc', created_count: 3, updated_count: 1, unchanged_count: 2, missing_count: 0, fetched: 6 })
  assert.equal(r.hasMore, true)
  assert.equal(r.created, 3)
  assert.equal(mapRun({ status: 'done', cursor: null }).hasMore, false)
  assert.equal(mapRun(null), null)
})
