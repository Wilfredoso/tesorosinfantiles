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

import { buildDuplicateIndex as _bdi } from '../src/lib/metaSources.js'
const buildDuplicateIndex = _bdi

test('Posibles duplicados: mismo nombre (sin tildes ni emojis) en otra publicación o en la tienda', () => {
  assert.equal(nameKey('📚 Pequeñas Aventuras: La Granja!'), 'pequenas aventuras la granja')
  const index = buildDuplicateIndex(
    [
      { id: 'a', name: 'Pequeñas Aventuras: La granja', source_item_id: 'p1' },
      { id: 'b', name: '📚 pequeñas aventuras la granja', source_item_id: 'p2' },
      { id: 'c', name: 'Peluche oso', source_item_id: 'p3' },
    ],
    [{ name: 'Peluche Oso' }],
  )
  assert.deepEqual(duplicateInfo(index, { id: 'a', source_item_id: 'p1', name: 'PEQUEÑAS AVENTURAS: LA GRANJA' }), { otherCandidates: 1, inStore: false, key: 'pequenas aventuras la granja', name: 'PEQUEÑAS AVENTURAS: LA GRANJA' })
  assert.deepEqual(duplicateInfo(index, { id: 'c', source_item_id: 'p3', name: 'Peluche oso' }), { otherCandidates: 0, inStore: true, key: 'peluche oso', name: 'Peluche oso' })
  // V7-M5b: ya decidido (descartada o confirmada) → sin aviso
  assert.equal(duplicateInfo(index, { id: 'a', source_item_id: 'p1', name: 'Pequeñas aventuras: la granja', duplicate_resolved_at: '2026-12-14' }), null)
  assert.equal(duplicateInfo(index, { id: 'a', source_item_id: 'p1', name: 'Pequeñas aventuras: la granja', status: 'discarded' }), null)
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

// ---------------------------------------------------------------------------
// V7-M5b
// ---------------------------------------------------------------------------
import { groupDuplicates, fichaScore, recommendFicha, keepTargetFor, fichaLinks, DETECTED_OR, structureOf } from '../src/lib/metaSources.js'

test('Posibles duplicados: se agrupan por nombre entre publicaciones y catálogo, con estado y alcance', () => {
  const rows = [
    { id: 'a', name: 'Terra Mágica de Unicornios y Hadas', source: 'post', source_item_id: 'p1', status: 'ready' },
    { id: 'b', name: '🦄 TERRA MAGICA de unicornios y hadas', source: 'post', source_item_id: 'p2', status: 'incomplete' },
    { id: 'c', name: 'Terra mágica de unicornios y hadas', source: 'catalog', source_item_id: 'k1', status: 'ready' },
    { id: 'd', name: 'Xilófono', source: 'post', source_item_id: 'p3', status: 'ready' },
    { id: 'e', name: 'Xilófono', source: 'post', source_item_id: 'p3', status: 'ready' }, // misma publicación: no es duplicado
    { id: 'f', name: 'Oso de peluche', source: 'post', source_item_id: 'p4', status: 'ready', duplicate_resolved_at: 'x' },
    { id: 'g', name: 'Oso de peluche', source: 'catalog', source_item_id: 'k2', status: 'discarded', discard_reason: 'duplicate' },
    { id: 'h', name: 'Cubo', source: 'catalog', source_item_id: 'k3', status: 'ready' },
    { id: 'i', name: 'Cubo', source: 'catalog', source_item_id: 'k4', status: 'discarded' }, // descarte normal: no cuenta
  ]
  const pending = groupDuplicates(rows, { state: 'pending' })
  assert.deepEqual(pending.map((g) => [g.key, g.members.length]), [['terra magica de unicornios y hadas', 3]])
  assert.deepEqual(groupDuplicates(rows, { state: 'done' }).map((g) => g.key), ['oso de peluche'])
  assert.equal(groupDuplicates(rows, { state: 'pending', scope: 'mixed' }).length, 1)
  assert.equal(groupDuplicates(rows, { state: 'pending', scope: 'post' }).length, 0)
  assert.equal(groupDuplicates(rows, { state: 'pending', q: 'unicornio' }).length, 1)
  assert.equal(groupDuplicates(rows, { state: 'pending', q: 'xilo' }).length, 0)
})

test('Ficha recomendada: más datos, luego más fotos, luego la más reciente; «Descartar por duplicado» apunta a la que se queda', () => {
  const m = (id, c, item) => ({ c: { id, status: 'ready', ...c }, item, score: fichaScore({ id, ...c }, item) })
  const a = m('a', { price: 100, category_id: 'k', photo_ids: ['1'] }, { id: 'p1', source: 'post', created_time: '2026-11-01', media: [] })
  const b = m('b', { price: 100, category_id: 'k', description: 'x', width_cm: 2, length_cm: 3, photo_ids: [] }, { id: 'k1', source: 'catalog', first_seen: '2026-12-01', media: [{ type: 'photo' }, { type: 'photo' }] })
  const c = m('c', { price: 100, category_id: 'k', description: 'x', width_cm: 2, length_cm: 3, photo_ids: ['1', '2', '3'] }, { id: 'p2', source: 'post', created_time: '2026-10-01', media: [] })
  assert.deepEqual([b.score.photos, b.score.filled, b.score.missing], [2, 4, ['grupo etario']])
  assert.equal(recommendFicha([a, b, c]), 'c')
  const group = { members: [a, b, c], recommended: 'c' }
  assert.equal(keepTargetFor(group, 'a'), 'c')
  c.c.status = 'discarded'
  b.c.duplicate_resolved_at = 'x'
  assert.equal(keepTargetFor(group, 'a'), 'b', 'la confirmada manda')
})

test('Enlaces de la ficha: publicación, Marketplace y «Ver en Facebook» de la publicación descartada como duplicado', () => {
  assert.deepEqual(fichaLinks({ source: 'post', permalink: 'https://facebook.com/p/1', marketplace_url: 'https://www.facebook.com/marketplace/item/123456/' }), [
    { href: 'https://facebook.com/p/1', label: 'Ver en Facebook' },
    { href: 'https://www.facebook.com/marketplace/item/123456/', label: 'Ver en Marketplace' },
  ])
  assert.deepEqual(fichaLinks({ source: 'catalog', permalink: 'https://facebook.com/' }, { posts: ['https://facebook.com/p/9'], marketplace: ['https://www.facebook.com/marketplace/item/777777/'] }), [
    { href: 'https://facebook.com/p/9', label: 'Ver en Facebook' },
    { href: 'https://www.facebook.com/marketplace/item/777777/', label: 'Ver en Marketplace' },
  ])
  assert.deepEqual(fichaLinks({ source: 'catalog', permalink: 'https://facebook.com/' }), [])
})

test('Punto 4: «Varios productos» confirmado a mano manda sobre lo detectado', () => {
  assert.match(DETECTED_OR.many, /structure_override\.eq\.multi/)
  assert.match(DETECTED_OR[1], /and\(structure_override\.is\.null,candidate_count\.eq\.1\)/)
  assert.equal(structureOf({ structure_override: 'multi', candidate_count: 1 }), 'multi')
  assert.equal(structureOf({ structure_override: null, candidate_count: 2 }), 'multi')
  assert.equal(structureOf({ candidate_count: 0 }), 'none')
})

// ---------------------------------------------------------------------------
// V7-M5c (aprobación de M5b)
// ---------------------------------------------------------------------------
import { matchKeys, storeStatusOf, itemStoreStatus, autoPostLinks } from '../src/lib/metaSources.js'

test('Punto 3: «Cuentos de la Granja» con distintos finales se agrupa como un solo producto (las 5 fichas)', () => {
  const rows = [
    { id: 'p', name: 'Cuentos de la Granja – Cuentos clásicos', source: 'post', source_item_id: 'P1', status: 'incomplete' },
    { id: 'k1', name: 'Cuentos de la Granja ✨🐑', source: 'catalog', source_item_id: 'K1', status: 'ready' },
    { id: 'k2', name: 'Cuentos de la Granja - cientos clásicos', source: 'catalog', source_item_id: 'K2', status: 'ready' },
    { id: 'k3', name: 'Cuentos de la Granja - Cuentos clásicos', source: 'catalog', source_item_id: 'K3', status: 'ready' },
    { id: 'k4', name: 'Cuentos de la Granja – Cuentos', source: 'catalog', source_item_id: 'K4', status: 'ready' },
    { id: 'x', name: 'Cuentos de la Selva', source: 'catalog', source_item_id: 'K5', status: 'ready' },
    { id: 'c1', name: 'Mi primera biblioteca: Colores', source: 'post', source_item_id: 'P2', status: 'ready' },
    { id: 'c2', name: 'Mi primera biblioteca: Animales', source: 'catalog', source_item_id: 'K6', status: 'ready' },
  ]
  const g = groupDuplicates(rows, { state: 'pending', scope: 'mixed' })
  assert.equal(g.length, 1, 'los dos puntos no agrupan colecciones distintas')
  assert.deepEqual(g[0].members.map((m) => m.id).sort(), ['k1', 'k2', 'k3', 'k4', 'p'])
  assert.equal(g[0].key, 'cuentos de la granja')
  assert.equal(groupDuplicates(rows, { state: 'pending', q: 'Cuentos de la Granja - cientos clásicos' }).length, 1, '«Ver y decidir» encuentra el grupo')
})

test('Punto 2: al corregir el nombre (quitar « – Siente y Aprende») la ficha sigue en su grupo', () => {
  const rows = [
    { id: 'p', name: 'Aventuras con los personajes de los Cuentos Clásicos', source: 'post', source_item_id: 'P1', status: 'ready' },
    { id: 'k1', name: 'Aventuras con los personajes de los Cuentos Clásicos – Siente y Aprende', source: 'catalog', source_item_id: 'K1', status: 'ready' },
    { id: 'k2', name: '📚Aventuras con los personajes de los Cuentos Clásicos – Siente y Aprende📚', source: 'catalog', source_item_id: 'K2', status: 'ready' },
  ]
  const g = groupDuplicates(rows, { state: 'pending', scope: 'mixed' })
  assert.deepEqual(g.map((x) => x.members.length), [3])
  assert.deepEqual(matchKeys('Libro - azul'), ['libro azul'], 'una parte muy corta antes del guion no se usa para agrupar')
})

test('Punto 1 y 4: «Ya existe / No existe en la tienda» y «Ver en Facebook» automático para el catálogo', () => {
  const cands = [
    { id: 'p', name: 'Cami el Camaleón Colorido - libro troquelado', source: 'post', source_item_id: 'P1', status: 'ready' },
    { id: 'k', name: 'Cami el Camaleón Colorido - libro troquelado', source: 'catalog', source_item_id: 'K1', status: 'ready' },
    { id: 'z', name: 'Tren de madera', source: 'catalog', source_item_id: 'K2', status: 'imported', product_id: 'prod1' },
    { id: 'y', name: 'Oso de peluche grande', source: 'post', source_item_id: 'P2', status: 'ready' },
  ]
  const index = buildDuplicateIndex(cands, [{ name: 'Tren de madera' }, { name: 'Oso de peluche grande' }], [{ id: 'P1', permalink: 'https://www.facebook.com/327206857146318/posts/1' }])
  assert.equal(storeStatusOf(index, cands[0]), 'missing')
  assert.equal(storeStatusOf(index, cands[2]), 'imported')
  assert.equal(storeStatusOf(index, cands[3]), 'same_name')
  assert.equal(storeStatusOf(index, { ...cands[2], product_id: null }), 'same_name', 'producto borrado pero hay otro con ese nombre')
  assert.deepEqual(itemStoreStatus(index, [cands[0], cands[2]]), { total: 2, inStore: 1, imported: 1 })
  assert.deepEqual(autoPostLinks(index, [cands[1]]), ['https://www.facebook.com/327206857146318/posts/1'])
  assert.deepEqual(fichaLinks({ source: 'catalog', permalink: 'https://facebook.com/' }, null, autoPostLinks(index, [cands[1]])), [{ href: 'https://www.facebook.com/327206857146318/posts/1', label: 'Ver en Facebook' }])
  assert.deepEqual(fichaLinks({ source: 'catalog', post_url: 'https://www.facebook.com/a/posts/9' }, null, ['https://www.facebook.com/b/posts/1']).map((l) => l.label), ['Ver en Facebook', 'Ver en Facebook (2)'], 'el puesto a mano va primero')
})

// ---------------------------------------------------------------------------
// V7-M5d (aprobación de M5c)
// ---------------------------------------------------------------------------
import { similarNames, nameTokens, clusterNodes } from '../src/lib/metaSources.js'
import { stripEmojis, hasEmojis } from '../src/lib/emojis.js'

test('Punto 1: nombres parecidos (la mayor parte de las palabras) se agrupan; colecciones distintas no', () => {
  const A = '🎶Baby Einstein - Allá Vamos! Libro interactivo con 10 botones con sonidos ¡Cronch! ¡Boing! ¡Riiiing! 🎶'
  const B = '🎶Baby Einstein - Allá Vamos! Libro interactivo con 10 botones con sonidos 🎶'
  const C = '🎶Baby Einstein - Allá Vamos! Libro interactivo con 10 botones: sonidos ¡Cronch! ¡Boing! ¡Riiing!'
  assert.ok(similarNames(A, B) && similarNames(A, C) && similarNames(B, C))
  assert.ok(nameTokens('¡Riiiing!').includes('ring'))
  for (const [x, y] of [
    ['Mi primera biblioteca: Colores', 'Mi primera biblioteca: Animales'],
    ['Te Amo, Mamá', 'Te Amo, Papá'],
    ['Oraciones para Niños Pequeños', 'Oraciones para Niñas pequeñas'],
    ['Baby Einstein Animales Asombrosos', 'Baby Einstein ¡Allá Vamos!'],
    ['Libro de cuentos', 'Libro de cuentos Disney Princesas'],
  ])
    assert.equal(similarNames(x, y), false, `${x} ≠ ${y}`)
  const rows = [
    { id: 'p', name: A, source: 'post', source_item_id: 'P1', status: 'ready' },
    { id: 'k1', name: B, source: 'catalog', source_item_id: 'K1', status: 'ready' },
    { id: 'k2', name: C, source: 'catalog', source_item_id: 'K2', status: 'ready' },
  ]
  for (const scope of ['all', 'mixed']) assert.deepEqual(groupDuplicates(rows, { state: 'pending', scope }).map((g) => g.members.length), [3], scope)
  assert.equal(groupDuplicates(rows, { state: 'pending', scope: 'mixed', q: 'Baby Einstein' }).length, 1, 'la búsqueda «Baby Einstein» lo encuentra')
})

test('Puntos 2 y 3: un grupo fijado no se deshace al cambiar el nombre; «No pertenece» saca la ficha para siempre', () => {
  const G = 'g-1'
  const rows = [
    { id: 'p1', name: 'Terra Mágica de Unicornios y Hadas', source: 'post', source_item_id: 'P1', status: 'ready', dup_group_id: G },
    { id: 'p2', name: 'Un nombre totalmente distinto', source: 'post', source_item_id: 'P2', status: 'ready', dup_group_id: G }, // renombrada
    { id: 'k1', name: 'Terra Mágica de Unicornios y Hadas – Rompecabezas', source: 'catalog', source_item_id: 'K1', status: 'ready', dup_group_id: G },
    { id: 'k2', name: 'Terra Mágica de Unicornios y Hadas', source: 'catalog', source_item_id: 'K2', status: 'ready', dup_excluded: [G] }, // sacada a mano
  ]
  const g = groupDuplicates(rows, { state: 'pending', scope: 'mixed' })
  assert.deepEqual(g.map((x) => [x.groupId, x.members.map((m) => m.id).sort()]), [[G, ['k1', 'p1', 'p2']]])
  // dos grupos fijados distintos no se juntan aunque los nombres coincidan
  const two = clusterNodes(
    [
      { name: 'Cubo mágico de madera', pin: 'a' },
      { name: 'Cubo mágico de madera', pin: 'b' },
    ],
    { nameOf: (n) => n.name, pinOf: (n) => n.pin },
  )
  assert.equal(two.length, 2)
})

test('Punto 4: quitar emojis conserva los saltos de línea y los párrafos', () => {
  const t = 'Cuentos de la Granja ✨🐑🐄\n\n💖A los niños les encantan los cuentos.\n💖Formato: 16.5 x 20.5 cm 👍🏽\n\n\n1️⃣ Tapa dura'
  assert.equal(stripEmojis(t), 'Cuentos de la Granja\n\nA los niños les encantan los cuentos.\nFormato: 16.5 x 20.5 cm\n\n1 Tapa dura')
  assert.ok(hasEmojis(t) && !hasEmojis(stripEmojis(t)))
  assert.equal(stripEmojis(null), null)
})

// ---------------------------------------------------------------------------
// V7-M5e (antes de la aprobación final)
// ---------------------------------------------------------------------------
import { descriptionMatch, candidateImageKeys, rankByName, scopeOfSources } from '../src/lib/metaSources.js'

test('Punto 1: «Cami el Camaleón» con el nombre en otro orden se agrupa (antes la comparación por palabras no se aplicaba)', () => {
  const rows = [
    { id: 'k1', name: 'ƒ Cami el Camaleón Colorido - libro troquelado', source: 'catalog', source_item_id: 'K1', status: 'ready' },
    { id: 'k2', name: 'ƒ libro Cami el Camaleón Colorido - libro troquelado', source: 'catalog', source_item_id: 'K2', status: 'ready' },
    { id: 'k3', name: 'Libro troquelado - Cami el Camaleón Colorido ƒ', source: 'catalog', source_item_id: 'K3', status: 'ready' },
    { id: 'p', name: 'Cami el Camaleón Colorido - libro troquelado', source: 'post', source_item_id: 'P1', status: 'ready' },
  ]
  assert.deepEqual(groupDuplicates(rows, { state: 'pending' }).map((g) => g.members.map((m) => m.id).sort()), [['k1', 'k2', 'k3', 'p']])
})

test('Punto 1: también por descripción y por la misma foto', () => {
  const desc = 'Sigue un hermoso viaje a través de los colores del arcoíris con este divertido libro de cartón, con páginas troqueladas y encantadoras rimas. Tamaño de 22 x 19 cm, tapa dura en mate, estampado sectorizado, troquelado, 16 páginas en cartón plastificado.'
  const rows = [
    { id: 'a', name: 'Cami el camaleón', description: desc, source: 'post', source_item_id: 'P1', status: 'ready' },
    { id: 'b', name: 'El camaleón Cami colorido troquelado', description: desc + ' Entregas en Cochabamba.', source: 'catalog', source_item_id: 'K1', status: 'ready' },
    { id: 'c', name: 'Libro de ventanas', description: 'Libro de cartón con ventanas para levantar, 10 páginas, tapa dura y bordes redondeados para los más pequeños de la casa.', source: 'catalog', source_item_id: 'K2', status: 'ready', photo_ids: ['f1'] },
    { id: 'd', name: 'Animales de la selva', description: 'Otro texto distinto sobre animales de la selva y sus sonidos para aprender jugando.', source: 'post', source_item_id: 'P2', status: 'ready', photo_ids: ['x9'] },
  ]
  const images = { byMedia: new Map([['K2|f1', 'sha-1'], ['P2|x9', 'sha-1']]) }
  assert.deepEqual(candidateImageKeys(images, rows[2]), ['sha-1'])
  const g = groupDuplicates(rows, { state: 'pending', images }).map((x) => x.members.map((m) => m.id).sort())
  assert.deepEqual(g.sort(), [['a', 'b'], ['c', 'd']])
  // la misma plantilla de descripción con títulos distintos de una colección no se junta
  const t = (n) => new Set(n.split(' '))
  const tpl = new Set('libro carton ventanas levantar paginas tapa dura bordes redondeados pequenos casa coleccion aventuras ninos aprender'.split(' '))
  assert.equal(descriptionMatch(tpl, tpl, t('pequenas aventuras granja'), t('pequenas aventuras unicornios')), false)
})

test('«Agrupar a duplicados»: orden por parecido y filtro que corresponde', () => {
  const list = [{ name: 'Tren de madera' }, { name: 'Cami el camaleón colorido' }, { name: 'Camaleón' }]
  assert.equal(rankByName('Cami el Camaleón Colorido - libro troquelado', list)[0].name, 'Cami el camaleón colorido')
  assert.deepEqual([scopeOfSources(['post', 'catalog']), scopeOfSources(['post']), scopeOfSources(['catalog', 'catalog'])], ['mixed', 'post', 'catalog'])
})
