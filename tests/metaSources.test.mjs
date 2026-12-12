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

// ---------------------------------------------------------------------------
// V7-M4
// ---------------------------------------------------------------------------
import { catalogLinks, duplicateInfo, nameKey, listCandidates, DETECTOR_VERSION as PANEL_VERSION } from '../src/lib/metaSources.js'
import { DETECTOR_VERSION as SERVER_VERSION } from '../netlify/lib/meta/detect.mjs'

test('Versión del detector: el panel y el servidor coinciden', () => {
  assert.equal(PANEL_VERSION, SERVER_VERSION)
})

test('Enlaces del catálogo (M5): ningún enlace que lleve al perfil; Marketplace solo si se agregó a mano', () => {
  assert.deepEqual(catalogLinks({ external_id: '9876', permalink: 'https://facebook.com/', extra: { retailer_id: '1234567890123' } }), [])
  assert.deepEqual(catalogLinks({ external_id: '9876', permalink: 'https://www.facebook.com/gardenia.flores', extra: {} }), [])
  const l = catalogLinks({ external_id: '1', permalink: 'https://tienda.com/p/1', marketplace_url: 'https://www.facebook.com/marketplace/item/555555/', extra: {} })
  assert.deepEqual(l.map((x) => x.label), ['Ver en Marketplace', 'Enlace del catálogo'])
})

test('Posibles duplicados: mismo nombre (sin tildes ni emojis) en otra publicación o en la tienda', () => {
  assert.equal(nameKey('📚 Pequeñas Aventuras: La Granja!'), 'pequenas aventuras la granja')
  const index = new Map([[nameKey('Pequeñas Aventuras: La granja'), { candidates: [{ id: 'a', source_item_id: 'p1' }, { id: 'b', source_item_id: 'p2' }], products: [] }], [nameKey('Peluche oso'), { candidates: [{ id: 'c', source_item_id: 'p3' }], products: ['Peluche Oso'] }]])
  assert.deepEqual(duplicateInfo(index, { id: 'a', source_item_id: 'p1', name: 'PEQUEÑAS AVENTURAS: LA GRANJA' }), { otherCandidates: 1, inStore: false })
  assert.deepEqual(duplicateInfo(index, { id: 'c', source_item_id: 'p3', name: 'Peluche oso' }), { otherCandidates: 0, inStore: true })
  assert.equal(duplicateInfo(index, { id: 'z', source_item_id: 'p9', name: 'Otro' }), null)
})

test('Lista de revisión: filtra por estado, origen, revisados y nombre, y trae la publicación de cada ficha', async () => {
  const calls = []
  const result = { meta_candidates: { data: [{ id: 'k1', source_item_id: 'i1' }], count: 21 }, meta_source_items: { data: [{ id: 'i1', message: 'Texto' }], count: 1 } }
  const client = {
    from: (t) => {
      calls.push(['from', t])
      const b = new Proxy({}, { get: (_, n) => (n === 'then' ? (res) => res({ ...result[t], error: null }) : (...a) => (calls.push([n, ...a]), b)) })
      return b
    },
  }
  const r = await listCandidates({ status: 'ready', source: 'catalog', reviewed: 'no', q: 'oso', page: 2 }, client)
  assert.equal(r.pages, 2)
  assert.equal(r.items.get('i1').message, 'Texto')
  assert.ok(calls.some((c) => c[0] === 'eq' && c[1] === 'status' && c[2] === 'ready'))
  assert.ok(calls.some((c) => c[0] === 'eq' && c[1] === 'source' && c[2] === 'catalog'))
  assert.ok(calls.some((c) => c[0] === 'is' && c[1] === 'reviewed_at'))
  assert.deepEqual(calls.find((c) => c[0] === 'range'), ['range', 20, 39])
})

// ---------------------------------------------------------------------------
// V7-M5
// ---------------------------------------------------------------------------
import { runImportLoop, runCatalogPhotosLoop, formatMB } from '../src/lib/metaSources.js'

test('Bucle de importación: reenvía las que faltan, informa el avance y se puede detener', async () => {
  const ids = Array.from({ length: 5 }, (_, i) => `id${i}`)
  const sent = []
  const call = async ({ ids: batch }) => { sent.push(batch.length); const [a, b, ...rest] = batch; return { results: [a, b].filter(Boolean).map((id) => ({ id, ok: id !== 'id3' })), remaining: rest } }
  const progress = []
  const r = await runImportLoop({ ids, call, onProgress: (p) => progress.push(`${p.done}/${p.total}`) })
  assert.deepEqual(sent, [5, 3, 1])
  assert.deepEqual(progress, ['2/5', '4/5', '5/5'])
  assert.deepEqual([r.results.filter((x) => x.ok).length, r.results.filter((x) => !x.ok).length, r.pending.length], [4, 1, 0])
  let n = 0
  const stopped = await runImportLoop({ ids, call, shouldStop: () => n++ > 0 })
  assert.deepEqual([stopped.results.length, stopped.pending.length], [2, 3])
})

test('Bucle «Actualizar fotos»: suma los lotes hasta terminar', async () => {
  const pages = [{ processed: 10, photos: 25, broken: 2, external: 0, onlyOne: 4, fields: { image_url: 10, images: 15 }, next: 'a', done: false }, { processed: 3, photos: 5, broken: 0, external: 1, onlyOne: 1, fields: { image_url: 3, additional_image_urls: 2 }, next: 'b', done: true }]
  const afters = []
  const t = await runCatalogPhotosLoop({ call: async ({ after }) => { afters.push(after); return pages.shift() } })
  assert.deepEqual(afters, [null, 'a'])
  assert.deepEqual([t.processed, t.photos, t.broken, t.onlyOne], [13, 30, 2, 5])
  assert.deepEqual(t.fields, { image_url: 13, images: 15, additional_image_urls: 2 })
  assert.equal(formatMB(1572864), '1,5 MB')
})
