// V7-M2 — Lectura de publicaciones y catálogo: normalización, lotes, reanudación, «ya no está» y errores de Meta.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { encryptSecret, parseTokenKey } from '../netlify/lib/meta/crypto.mjs'
import { loadConfig } from '../netlify/lib/meta/config.mjs'
import { MetaGraphError } from '../netlify/lib/meta/graph.mjs'
import { normalizePost, normalizeCatalogProduct, postMedia, classifyBatch } from '../netlify/lib/meta/normalize.mjs'
import { startRun, continueRun, stopRun, publicRun, LIMITS } from '../netlify/lib/meta/fetch.mjs'

const KEY = randomBytes(32).toString('base64')
const PAGE = '327206857146318'
const cfg = (o = {}) => loadConfig({
  META_APP_ID: '1', META_APP_SECRET: 's', META_CONFIG_ID: '2', META_TOKEN_KEY: KEY, META_PAGE_ID: PAGE,
  SUPABASE_SERVICE_ROLE_KEY: 'x', VITE_SUPABASE_URL: 'https://x', ADMIN_EMAILS: 'a@b.c', META_CATALOG_ID: '506616323120998', ...o,
})
const img = (n) => ({ image: { src: `https://scontent.fbcdn.net/${n}.jpg?oh=rotating`, width: 1242, height: 1411 } })

// Formas reales de «attachments» en la Graph API
const POSTS = {
  album: { id: `${PAGE}_1`, created_time: '2026-11-30T15:00:00+0000', message: 'Rompecabezas de madera Bs 99\nLibro de cuentos Bs 45', permalink_url: 'https://facebook.com/1', attachments: { data: [{ type: 'album', subattachments: { data: [{ type: 'photo', target: { id: 'f1' }, media: img(1) }, { type: 'photo', target: { id: 'f2' }, media: img(2) }, { type: 'photo', target: { id: 'f1' }, media: img(1) }] } }] } },
  single: { id: `${PAGE}_2`, created_time: '2026-11-29T15:00:00+0000', message: 'Peluche oso Bs 60', attachments: { data: [{ type: 'photo', target: { id: 'f3' }, media: img(3) }] } },
  video: { id: `${PAGE}_3`, created_time: '2026-11-28T15:00:00+0000', message: 'Mira este juguete', attachments: { data: [{ type: 'video_inline', target: { id: 'v1' }, media: img('v1') }] } },
  text: { id: `${PAGE}_4`, created_time: '2026-11-27T15:00:00+0000', message: '¡Feliz fin de semana!' },
  share: { id: `${PAGE}_5`, created_time: '2026-11-26T15:00:00+0000', full_picture: 'https://scontent.fbcdn.net/share.jpg', attachments: { data: [{ type: 'share', description: 'enlace' }] } },
}

test('Normaliza publicaciones: álbum, una foto, vídeo, solo texto y enlace compartido', () => {
  const a = normalizePost(POSTS.album)
  assert.deepEqual(a.media.map((m) => [m.id, m.type, m.width]), [['f1', 'photo', 1242], ['f2', 'photo', 1242]], 'sin duplicados y en orden')
  assert.equal(a.message, POSTS.album.message)
  assert.equal(a.updated_time, POSTS.album.created_time)
  assert.deepEqual(postMedia(POSTS.single).map((m) => m.id), ['f3'])
  assert.equal(postMedia(POSTS.video)[0].type, 'video')
  assert.deepEqual(normalizePost(POSTS.text).media, [])
  assert.equal(normalizePost(POSTS.share).media[0].src, 'https://scontent.fbcdn.net/share.jpg')
  assert.equal(normalizePost({ id: 'x' }).message, '')
})

test('La huella detecta cambios de texto o fotos, no las URLs del CDN que rotan', () => {
  const h = normalizePost(POSTS.single).content_hash
  const rotated = structuredClone(POSTS.single)
  rotated.attachments.data[0].media.image.src = 'https://scontent.fbcdn.net/3.jpg?oh=otra'
  assert.equal(normalizePost(rotated).content_hash, h)
  assert.notEqual(normalizePost({ ...POSTS.single, message: 'Peluche oso Bs 55' }).content_hash, h)
  const otherPhoto = structuredClone(POSTS.single)
  otherPhoto.attachments.data[0].target.id = 'f9'
  assert.notEqual(normalizePost(otherPhoto).content_hash, h)
})

test('Normaliza productos del catálogo (precio de Meta en texto, sin interpretar)', () => {
  const p = normalizeCatalogProduct({ id: '77', retailer_id: 'R1', name: 'Jean niña', price: 'Bs120.00', currency: 'BOB', availability: 'in stock', image_url: 'https://cdn/a.jpg', additional_image_urls: ['https://cdn/b.jpg'] })
  assert.equal(p.message, 'Jean niña')
  assert.deepEqual(p.extra.price, 'Bs120.00')
  assert.equal(p.media.length, 2)
  assert.equal(p.extra.retailer_id, 'R1')
})

test('Clasifica el lote: nuevos, modificados y sin cambios (conserva first_seen)', () => {
  const rows = [normalizePost(POSTS.single), normalizePost(POSTS.text)]
  const existing = new Map([[rows[0].external_id, { content_hash: rows[0].content_hash, first_seen: '2026-01-01T00:00:00Z', last_changed: '2026-01-02T00:00:00Z' }], [rows[1].external_id, { content_hash: 'viejo', first_seen: '2026-01-01T00:00:00Z' }]])
  const { rows: out, counts } = classifyBatch(rows, existing, { now: '2026-12-08T00:00:00Z', runId: 'r1' })
  assert.deepEqual(counts, { created: 0, updated: 1, unchanged: 1 })
  assert.equal(out[0].first_seen, '2026-01-01T00:00:00Z')
  assert.equal(out[0].last_changed, '2026-01-02T00:00:00Z')
  assert.equal(out[1].last_changed, '2026-12-08T00:00:00Z')
  assert.equal(classifyBatch(rows, new Map(), { now: 'n', runId: 'r' }).counts.created, 2)
})

// ---- Lector por lotes con base en memoria y Meta simulado --------------------------------------
function memoryRepo() {
  const key = parseTokenKey(KEY)
  const db = {
    conn: { id: 'c1', page_id: PAGE, status: 'connected', missing_scopes: [] },
    secrets: { page_token: encryptSecret('EAAPAGE', key, `page-token:${PAGE}`), user_token: encryptSecret('EAAUSER', key, `user-token:${PAGE}`) },
    runs: new Map(), items: new Map(), n: 0,
  }
  return {
    db,
    getConnection: async () => db.conn,
    updateConnection: async (id, p) => Object.assign(db.conn, p),
    getSecrets: async () => db.secrets,
    interruptRuns: async (cid, source) => { for (const r of db.runs.values()) if (r.source === source && r.status === 'running') r.status = 'partial' },
    createRun: async (row) => { const r = { id: `run${++db.n}`, pages_read: 0, fetched: 0, created_count: 0, updated_count: 0, unchanged_count: 0, missing_count: 0, cursor: null, error: null, ...row }; db.runs.set(r.id, r); return { ...r } },
    getRun: async (id) => (db.runs.has(id) ? { ...db.runs.get(id) } : null),
    updateRun: async (id, p) => { Object.assign(db.runs.get(id), p); return { ...db.runs.get(id) } },
    existingItems: async (cid, source, ids) => new Map(ids.filter((i) => db.items.has(`${source}:${i}`)).map((i) => [i, db.items.get(`${source}:${i}`)])),
    upsertItems: async (rows) => rows.forEach((r) => db.items.set(`${r.source}:${r.external_id}`, { ...db.items.get(`${r.source}:${r.external_id}`), ...r })),
    markMissing: async (cid, source, runId) => { let n = 0; for (const it of db.items.values()) if (it.source === source && it.status === 'active' && it.last_run_id !== runId) { it.status = 'missing'; n++ } return n },
  }
}

// Meta simulado: N publicaciones paginadas; `fail` permite inyectar un error en una página concreta
function fakeGraph(posts, { pageSizeSeen = [], fail = null, tokens = [] } = {}) {
  let call = 0
  const page = (list, after, limit) => {
    const start = after ? Number(after) : 0
    const data = list.slice(start, start + limit)
    return { data, after: start + limit < list.length ? String(start + limit) : null }
  }
  return {
    pagePosts: async (pageId, token, { after, limit, fields }) => {
      call++
      tokens.push(token)
      pageSizeSeen.push(limit)
      assert.match(fields, /attachments\{/)
      if (fail && fail.call === call) throw fail.error
      return page(posts, after, limit)
    },
    catalogProducts: async (catalogId, token, { after, limit }) => {
      tokens.push(token)
      if (fail?.catalog) throw fail.error
      return page(posts, after, limit)
    },
  }
}

const makePosts = (n, prefix = 'p') => Array.from({ length: n }, (_, i) => ({ id: `${PAGE}_${prefix}${i}`, created_time: '2026-11-01T00:00:00+0000', message: `Producto ${i} Bs ${10 + i}`, attachments: { data: [{ type: 'photo', target: { id: `ph${i}` }, media: img(i) }] } }))
const USER = { email: 'dw2.gflores@gmail.com' }

test('122 publicaciones: se leen en varias llamadas (≤ 3 páginas de 25 por llamada) y terminan en «done»', async () => {
  const repo = memoryRepo()
  const tokens = []
  const graph = fakeGraph(makePosts(122), { tokens })
  const run = await startRun({ cfg: cfg(), repo, user: USER, source: 'post' })
  let r = await continueRun({ cfg: cfg(), repo, graph, runId: run.id })
  assert.equal(r.pages_read, LIMITS.post.maxPages)
  assert.equal(publicRun(r).hasMore, true)
  r = await continueRun({ cfg: cfg(), repo, graph, runId: run.id })
  const p = publicRun(r)
  assert.equal(p.status, 'done')
  assert.equal(p.fetched, 122)
  assert.equal(p.created, 122)
  assert.equal(p.hasMore, false)
  assert.equal(repo.db.items.size, 122)
  assert.ok(tokens.every((t) => t === 'EAAPAGE'), 'publicaciones con el token de página')
  assert.ok(!JSON.stringify(p).includes('EAA'), 'el resultado no lleva tokens')
  // Releer: todo «sin cambios», una editada, una borrada en Facebook
  const next = makePosts(122)
  next[5].message = 'Producto 5 Bs 12 (rebajado)'
  next.splice(10, 1)
  const run2 = await startRun({ cfg: cfg(), repo, user: USER, source: 'post' })
  let r2
  do r2 = await continueRun({ cfg: cfg(), repo, graph: fakeGraph(next), runId: run2.id })
  while (r2.status === 'running' && r2.cursor)
  assert.deepEqual([r2.status, r2.created_count, r2.updated_count, r2.unchanged_count, r2.missing_count], ['done', 0, 1, 120, 1])
  assert.equal(repo.db.items.get(`post:${PAGE}_p10`).status, 'missing', 'se marca, no se borra')
  // Si vuelve a aparecer, vuelve a «active»
  const run3 = await startRun({ cfg: cfg(), repo, user: USER, source: 'post' })
  let r3
  do r3 = await continueRun({ cfg: cfg(), repo, graph: fakeGraph(makePosts(122)), runId: run3.id })
  while (r3.status === 'running' && r3.cursor)
  assert.equal(repo.db.items.get(`post:${PAGE}_p10`).status, 'active')
})

test('Detener y continuar: retoma desde el cursor guardado sin duplicar', async () => {
  const repo = memoryRepo()
  const graph = fakeGraph(makePosts(60))
  const run = await startRun({ cfg: cfg(), repo, user: USER, source: 'post' })
  const clock = (() => { let t = 0; return () => (t += 3000) })() // 2.ª página ya excede el presupuesto de 4,5 s
  const r1 = await continueRun({ cfg: cfg(), repo, graph, runId: run.id, clock })
  assert.equal(r1.pages_read, 1)
  const stopped = await stopRun({ repo, runId: run.id })
  assert.equal(stopped.status, 'partial')
  const r2 = await continueRun({ cfg: cfg(), repo, graph, runId: run.id })
  assert.equal(r2.status, 'done')
  assert.equal(r2.fetched, 60)
  assert.equal(repo.db.items.size, 60)
  // Una lectura nueva interrumpe la que quedó «en curso»
  const a = await startRun({ cfg: cfg(), repo, user: USER, source: 'post' })
  await startRun({ cfg: cfg(), repo, user: USER, source: 'post' })
  assert.equal(repo.db.runs.get(a.id).status, 'partial')
})

test('Errores de Meta: límite → «partial» reanudable; token invalidado → conexión «reconnect»; sin datos parciales perdidos', async () => {
  const repo = memoryRepo()
  const run = await startRun({ cfg: cfg(), repo, user: USER, source: 'post' })
  const limited = fakeGraph(makePosts(80), { fail: { call: 2, error: new MetaGraphError({ code: 4, message: 'Application request limit reached' }) } })
  const r = await continueRun({ cfg: cfg(), repo, graph: limited, runId: run.id })
  assert.equal(r.status, 'partial')
  assert.match(r.error, /limitó/)
  assert.equal(r.fetched, 25, 'lo leído antes del error queda guardado')
  const done = await continueRun({ cfg: cfg(), repo, graph: fakeGraph(makePosts(80)), runId: run.id })
  assert.equal(done.status, 'done')
  assert.equal(done.fetched, 80)

  const repo2 = memoryRepo()
  const run2 = await startRun({ cfg: cfg(), repo: repo2, user: USER, source: 'post' })
  const bad = fakeGraph(makePosts(5), { fail: { call: 1, error: new MetaGraphError({ code: 190, message: 'Error validating access token: EAAxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' }) } })
  const e = await continueRun({ cfg: cfg(), repo: repo2, graph: bad, runId: run2.id })
  assert.equal(e.status, 'error')
  assert.equal(repo2.db.conn.status, 'reconnect')
  assert.ok(!e.error.includes('EAAx'))
  await assert.rejects(startRun({ cfg: cfg(), repo: repo2, user: USER, source: 'post' }), (x) => x.code === 'reconnect')
})

test('Catálogo secundario: usa el token de usuario; si Meta no lo permite, error claro sin afectar la conexión', async () => {
  const repo = memoryRepo()
  const tokens = []
  const products = Array.from({ length: 230 }, (_, i) => ({ id: `cat${i}`, name: `Producto ${i}`, price: 'Bs10.00', image_url: `https://cdn/${i}.jpg` }))
  const run = await startRun({ cfg: cfg(), repo, user: USER, source: 'catalog' })
  const r = await continueRun({ cfg: cfg(), repo, graph: fakeGraph(products, { tokens }), runId: run.id })
  assert.equal(r.status, 'done')
  assert.equal(r.fetched, 230)
  assert.ok(tokens.every((t) => t === 'EAAUSER'))
  assert.equal(r.catalog_id, '506616323120998')

  const run2 = await startRun({ cfg: cfg(), repo, user: USER, source: 'catalog' })
  const denied = fakeGraph([], { fail: { catalog: true, error: new MetaGraphError({ code: 200, message: 'Permissions error' }) } })
  const d = await continueRun({ cfg: cfg(), repo, graph: denied, runId: run2.id })
  assert.equal(d.status, 'error')
  assert.match(d.error, /no permite leer este catálogo/)
  assert.equal(repo.db.conn.status, 'connected')
  await assert.rejects(startRun({ cfg: cfg({ META_CATALOG_ID: '' }), repo, user: USER, source: 'catalog' }), (x) => x.code === 'catalog_not_configured')
})

test('Sin conexión o sin permiso de publicaciones no se puede empezar', async () => {
  const repo = memoryRepo()
  repo.db.conn.status = 'disconnected'
  await assert.rejects(startRun({ cfg: cfg(), repo, user: USER, source: 'post' }), (x) => x.code === 'not_connected')
  repo.db.conn.status = 'connected'
  repo.db.conn.missing_scopes = ['pages_read_user_content']
  await assert.rejects(startRun({ cfg: cfg(), repo, user: USER, source: 'post' }), (x) => x.code === 'missing_scope')
  await assert.rejects(startRun({ cfg: cfg(), repo, user: USER, source: 'photo' }), (x) => x.code === 'bad_source')
})
