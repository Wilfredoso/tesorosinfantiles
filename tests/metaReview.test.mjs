// V7-M4 — Revisión: estructura confirmada a mano, ficha del producto con las reglas del formulario de Productos,
// descartar/restaurar, agregar a mano y todas las fotos del catálogo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { loadConfig } from '../netlify/lib/meta/config.mjs'
import { detectBatch } from '../netlify/lib/meta/candidates.mjs'
import { DETECTOR_VERSION } from '../netlify/lib/meta/detect.mjs'
import { setStructures, confirmStructuresByQuery, validateCandidateFields, reviewedStatus, saveCandidate, discardCandidates, createCandidate, structureFromCount } from '../netlify/lib/meta/review.mjs'
import { catalogImages, normalizeCatalogProduct } from '../netlify/lib/meta/normalize.mjs'
import { encryptSecret, parseTokenKey } from '../netlify/lib/meta/crypto.mjs'
import { MetaGraphError } from '../netlify/lib/meta/graph.mjs'
import { startRun, continueRun } from '../netlify/lib/meta/fetch.mjs'

const REAL = JSON.parse(readFileSync(new URL('./fixtures/meta-posts-reales.json', import.meta.url), 'utf8'))
const REAL2 = JSON.parse(readFileSync(new URL('./fixtures/meta-posts-reales-2.json', import.meta.url), 'utf8'))
const KEY = randomBytes(32).toString('base64')
const cfg = loadConfig({ META_APP_ID: '1', META_APP_SECRET: 's', META_CONFIG_ID: '2', META_TOKEN_KEY: KEY, META_PAGE_ID: 'P', SUPABASE_SERVICE_ROLE_KEY: 'x', VITE_SUPABASE_URL: 'https://x', ADMIN_EMAILS: 'a@b.c', META_CATALOG_ID: '55' })
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const USER = { email: 'a@b.c' }
const CAT = uuid(9001)

function memoryRepo(items) {
  const db = { conn: { id: 'c1', page_id: 'P', status: 'connected' }, items: items.map((it) => ({ detected_hash: null, detected_version: null, structure_override: null, connection_id: 'c1', ...it })), cands: [], n: 0 }
  const needs = (i, v) => i.detected_hash !== i.content_hash || (i.detected_version ?? 0) < v
  return {
    db,
    getConnection: async () => db.conn,
    categoriesList: async () => [{ id: CAT, name: 'Libros' }],
    resetDetection: async (cid, source, ids = null) => db.items.filter((i) => i.source === source && (!ids || ids.includes(i.id))).forEach((i) => (i.detected_hash = null)),
    itemsNeedingDetection: async (cid, source, limit, v) => db.items.filter((i) => i.source === source && needs(i, v)).slice(0, limit).map((i) => ({ ...i })),
    countNeedingDetection: async (cid, source, v) => db.items.filter((i) => i.source === source && needs(i, v)).length,
    reviewedFingerprints: async (ids) => new Set(db.cands.filter((c) => ids.includes(c.source_item_id) && c.reviewed_at).map((c) => `${c.source_item_id}:${c.fingerprint}`)),
    deleteAutoCandidates: async (ids) => { db.cands = db.cands.filter((c) => !(ids.includes(c.source_item_id) && !c.reviewed_at && c.status !== 'imported')) },
    insertCandidates: async (rows) => rows.map((r) => { const row = { id: uuid(++db.n), ...r }; db.cands.push(row); return { ...row } }),
    setDetection: async (rows) => rows.forEach((r) => Object.assign(db.items.find((i) => i.id === r.id), { detected_hash: r.detected_hash, detected_version: r.detected_version, candidate_count: r.candidate_count })),
    getRules: async () => ({ include: [], exclude: [] }),
    getStructures: async (ids) => new Map(db.items.filter((i) => i.source === 'post' && ids.includes(i.id)).map((i) => [i.id, { value: i.structure_override }])),
    setStructure: async (ids, value, by, at) => db.items.filter((i) => ids.includes(i.id)).forEach((i) => Object.assign(i, { structure_override: value, structure_confirmed_by: by, structure_confirmed_at: at })),
    findUnconfirmedPosts: async (cid, { detected }) => db.items.filter((i) => i.source === 'post' && !i.structure_override && i.candidate_count != null && (detected === 'any' || (detected === 'many' ? i.candidate_count > 1 : String(i.candidate_count) === detected))).map((i) => ({ id: i.id, candidate_count: i.candidate_count })),
    getCandidate: async (id) => db.cands.find((c) => c.id === id) || null,
    getCandidates: async (ids) => db.cands.filter((c) => ids.includes(c.id)),
    updateCandidate: async (id, patch) => Object.assign(db.cands.find((c) => c.id === id), patch),
    getSourceItem: async (id) => db.items.find((i) => i.id === id) || null,
    galleryRefsExist: async () => new Set(),
    maxOrdinal: async (id) => Math.max(0, ...db.cands.filter((c) => c.source_item_id === id).map((c) => c.ordinal)),
    categoryIds: async () => [CAT],
  }
}
const post = (n, message, photos = 3) => ({ id: uuid(n), source: 'post', external_id: `P_${n}`, message, media: Array.from({ length: photos }, (_, k) => ({ id: `ph${n}_${k}`, type: 'photo' })), extra: {}, content_hash: `h${n}` })

test('Confirmar estructura: «Un producto» une la lista en una sola ficha; Deshacer vuelve a la detección automática', async () => {
  const repo = memoryRepo([post(1, REAL[0]), post(2, REAL2[0])])
  await detectBatch({ cfg, repo, source: 'post' })
  assert.deepEqual(repo.db.items.map((i) => i.candidate_count), [3, 1])
  const r = await setStructures({ cfg, repo, user: USER, items: [{ id: uuid(1), value: 'single' }, { id: 'malo', value: 'single' }] })
  assert.equal(r.changed, 1)
  assert.deepEqual(r.previous, [{ id: uuid(1), value: null }])
  assert.equal(repo.db.items[0].structure_confirmed_by, 'a@b.c')
  await detectBatch({ cfg, repo, source: 'post' })
  assert.equal(repo.db.items[0].candidate_count, 1)
  assert.match(repo.db.cands.find((c) => c.source_item_id === uuid(1)).description, /^Incluye: Te Amo, Mamá/)
  await setStructures({ cfg, repo, user: USER, items: r.previous })
  await detectBatch({ cfg, repo, source: 'post' })
  assert.equal(repo.db.items[0].candidate_count, 3)
  assert.equal(repo.db.items[0].structure_confirmed_by, null)
  await assert.rejects(setStructures({ cfg, repo, user: USER, items: [{ id: uuid(1), value: 'raro' }] }), (e) => e.code === 'bad_request')
})

test('«Confirmar como están»: fija la estructura detectada de las no confirmadas del filtro', async () => {
  const repo = memoryRepo([post(1, REAL[0]), post(2, REAL[1]), post(3, REAL2[1]), post(4, '¡Feliz Navidad!')])
  await detectBatch({ cfg, repo, source: 'post' })
  await setStructures({ cfg, repo, user: USER, items: [{ id: uuid(2), value: 'single' }] }) // ya confirmada a mano: no se toca
  const r = await confirmStructuresByQuery({ cfg, repo, user: USER, detected: 'any', q: '' })
  assert.equal(r.changed, 3)
  assert.deepEqual(repo.db.items.map((i) => i.structure_override), ['multi', 'single', 'single', 'none'])
  assert.deepEqual([structureFromCount(0), structureFromCount(1), structureFromCount(5)], ['none', 'single', 'multi'])
  await detectBatch({ cfg, repo, source: 'post' })
  assert.deepEqual(repo.db.items.map((i) => i.candidate_count), [3, 1, 1, 0])
})

test('Validación igual al formulario de Productos', () => {
  const ok = validateCandidateFields(
    { name: '  Te Amo,   Mamá ', price: '89,50', category_id: CAT, stock: '3', width_cm: '22,5', length_cm: 21.5, min_age_months: '12', max_age_months: 36, condition: 'Usado', condition_detail: 'como-nuevo', photo_ids: ['a', 'b', 'x', 'a'] },
    { mediaIds: ['a', 'b', 'c'], categoryIds: [CAT] },
  )
  assert.deepEqual(ok.errors, {})
  assert.deepEqual([ok.values.name, ok.values.price, ok.values.stock, ok.values.width_cm, ok.values.min_age_months, ok.values.max_age_months, ok.values.condition_detail, ok.values.photo_ids], ['Te Amo, Mamá', 89.5, 3, 22.5, 12, 36, 'como-nuevo', ['a', 'b']])
  // V7 · FASE 1: edad en meses validada en el servidor
  const ages = (min, max) => validateCandidateFields({ name: 'X', condition: 'Nuevo', min_age_months: min, max_age_months: max })
  assert.deepEqual([ages(36, 24).errors.max_age_months, ages(null, 24).errors.min_age_months, ages(-1, null).errors.min_age_months, ages(300, null).errors.min_age_months].map(Boolean), [true, true, true, true])
  assert.deepEqual([ages(12, null).values.min_age_months, ages(12, null).values.max_age_months, ages('', '').values.min_age_months], [12, null, null])
  assert.equal('age_groups' in ages(12, 24).values, false, 'ya no se guardan grupos (el trigger de la 030 no los recalcula)')
  const bad = validateCandidateFields({ name: '', price: '-1', stock: '1.5', width_cm: '0', condition: 'En Oferta', category_id: uuid(1), photo_ids: Array.from({ length: 8 }, (_, i) => `p${i}`) }, { mediaIds: Array.from({ length: 8 }, (_, i) => `p${i}`), categoryIds: [CAT] })
  assert.deepEqual(Object.keys(bad.errors).sort(), ['category_id', 'condition', 'name', 'photo_ids', 'price', 'stock', 'width_cm'])
  assert.equal(validateCandidateFields({ name: 'X', condition: 'Nuevo', condition_detail: 'como-nuevo' }).values.condition_detail, null)
  assert.equal(validateCandidateFields({ name: 'X', condition: 'Nuevo' }).values.stock, 0, 'stock 0 por defecto')
})

test('«Lista para importar» exige nombre, categoría, precio y condición; las fotos son opcionales', () => {
  assert.deepEqual(reviewedStatus({ name: 'A', price: 10, category_id: CAT, condition: 'Nuevo', photo_ids: [] }), { status: 'ready', issues: ['sin_fotos'] })
  assert.deepEqual(reviewedStatus({ name: 'A', price: null, category_id: null, condition: 'Nuevo', photo_ids: ['x'] }).issues, ['sin_precio', 'sin_categoria'])
  assert.equal(reviewedStatus({ name: 'A', price: 0, category_id: CAT, condition: 'Nuevo', photo_ids: ['x'] }).status, 'ready', 'precio 0 es válido (igual que el formulario)')
})

test('Guardar la ficha: queda revisada, «Volver a detectar» no la pisa, e importada no se edita', async () => {
  const repo = memoryRepo([post(1, REAL[0])])
  await detectBatch({ cfg, repo, source: 'post' })
  const c = repo.db.cands[0]
  await assert.rejects(saveCandidate({ cfg, repo, user: USER, id: c.id, fields: { name: '', condition: 'Nuevo' } }), (e) => e.status === 422 && !!e.extra.errors.name)
  const saved = await saveCandidate({ cfg, repo, user: USER, id: c.id, fields: { name: 'Libro Te Amo, Mamá (tapa dura)', price: 85, category_id: CAT, stock: '', condition: 'Nuevo', photo_ids: ['ph1_0', 'ph1_2'] } }).catch((e) => e)
  assert.equal(saved.extra?.errors?.stock, 'El stock es obligatorio (puede ser 0)', 'punto 2: stock obligatorio')
  const saved2 = await saveCandidate({ cfg, repo, user: USER, id: c.id, fields: { name: 'Libro Te Amo, Mamá (tapa dura)', price: 85, category_id: CAT, stock: '0', condition: 'Nuevo', photo_ids: ['ph1_0', 'ph1_2'] } })
  assert.deepEqual([saved2.status, saved2.reviewed_by, saved2.photo_ids, saved2.suggested_photo_ids], ['ready', 'a@b.c', ['ph1_0', 'ph1_2'], []])
  await detectBatch({ cfg, repo, source: 'post', force: true })
  assert.equal(repo.db.cands.find((x) => x.id === c.id).name, 'Libro Te Amo, Mamá (tapa dura)')
  assert.equal(repo.db.cands.filter((x) => x.source_item_id === uuid(1)).length, 3, 'la revisada + las otras 2 regeneradas, sin duplicar')
  Object.assign(repo.db.cands.find((x) => x.id === c.id), { status: 'imported', product_id: uuid(7777) })
  await assert.rejects(saveCandidate({ cfg, repo, user: USER, id: c.id, fields: { name: 'X', condition: 'Nuevo' } }), (e) => e.code === 'imported')
})

test('Descartar y restaurar; agregar un producto a mano a una publicación', async () => {
  const repo = memoryRepo([post(1, REAL[0])])
  await detectBatch({ cfg, repo, source: 'post' })
  const ids = repo.db.cands.map((c) => c.id)
  assert.equal((await discardCandidates({ cfg, repo, user: USER, ids: ids.slice(0, 2) })).changed, 2)
  assert.deepEqual(repo.db.cands.map((c) => c.status), ['discarded', 'discarded', 'incomplete'])
  await detectBatch({ cfg, repo, source: 'post', force: true })
  assert.equal(repo.db.cands.filter((c) => c.status === 'discarded').length, 2, 'un descartado no reaparece al volver a detectar')
  await discardCandidates({ cfg, repo, user: USER, ids: [ids[0]], discarded: false })
  assert.equal(repo.db.cands.find((c) => c.id === ids[0]).status, 'incomplete')
  const m = await createCandidate({ cfg, repo, user: USER, sourceItemId: uuid(1) })
  assert.deepEqual([m.origin, m.ordinal, m.status, m.source], ['manual', 4, 'incomplete', 'post'])
  await detectBatch({ cfg, repo, source: 'post', force: true })
  assert.ok(repo.db.cands.some((c) => c.id === m.id), 'el agregado a mano se conserva')
})

test('Detector nuevo: lo detectado con la versión anterior se vuelve a procesar solo', async () => {
  const repo = memoryRepo([post(1, REAL2[0])])
  repo.db.items[0].detected_hash = 'h1'
  repo.db.items[0].detected_version = 1
  const r = await detectBatch({ cfg, repo, source: 'post' })
  assert.deepEqual([r.items, repo.db.items[0].candidate_count, repo.db.items[0].detected_version], [1, 1, DETECTOR_VERSION])
})

test('Catálogo: todas las fotos (images, adicionales y CDN como respaldo), sin repetir y con id estable', () => {
  const p = { id: '77', name: 'Libro', image_url: 'https://cdn/a.jpg?x=1', images: ['https://cdn/a.jpg?x=2', 'https://cdn/b.jpg'], additional_image_urls: ['https://cdn/c.jpg'] }
  assert.deepEqual(catalogImages(p), ['https://cdn/a.jpg?x=1', 'https://cdn/b.jpg', 'https://cdn/c.jpg'])
  assert.deepEqual(catalogImages({ image_url: 'https://cdn/a.jpg', additional_image_cdn_urls: [[{ key: 'k', value: 'https://scontent/x.jpg' }]], image_cdn_urls: [{ key: 'orig', value: 'https://scontent/a2.jpg' }] }), ['https://cdn/a.jpg', 'https://scontent/a2.jpg', 'https://scontent/x.jpg'])
  const n1 = normalizeCatalogProduct(p)
  const n2 = normalizeCatalogProduct({ ...p, images: ['https://cdn/b.jpg'], image_url: 'https://cdn/a.jpg?x=3' })
  assert.equal(n1.media.find((m) => m.src.includes('b.jpg')).id, n2.media.find((m) => m.src.includes('b.jpg')).id, 'el id no depende de la posición')
})

test('Catálogo: si Meta rechaza los campos nuevos, reintenta con los de M2 sin cortar la lectura', async () => {
  const key = parseTokenKey(KEY)
  const db = { run: null }
  const repo = {
    getConnection: async () => ({ id: 'c1', page_id: 'P', status: 'connected', missing_scopes: [] }),
    getSecrets: async () => ({ page_token: encryptSecret('EAAP', key, 'page-token:P'), user_token: encryptSecret('EAAU', key, 'user-token:P') }),
    interruptRuns: async () => {},
    createRun: async (row) => (db.run = { id: 'r1', pages_read: 0, fetched: 0, created_count: 0, updated_count: 0, unchanged_count: 0, missing_count: 0, cursor: null, ...row }),
    getRun: async () => ({ ...db.run }),
    updateRun: async (id, p) => Object.assign(db.run, p),
    existingItems: async () => new Map(),
    upsertItems: async () => {},
    markMissing: async () => 0,
  }
  const asked = []
  const graph = {
    catalogProducts: async (id, token, { fields }) => {
      asked.push(fields.includes('image_cdn_urls'))
      if (fields.includes('image_cdn_urls')) throw new MetaGraphError({ code: 100, message: '(#100) Tried accessing nonexisting field (image_cdn_urls)' })
      return { data: [{ id: '1', name: 'Libro', image_url: 'https://cdn/a.jpg' }], after: null }
    },
  }
  const run = await startRun({ cfg, repo, user: USER, source: 'catalog' })
  const r = await continueRun({ cfg, repo, graph, runId: run.id })
  assert.deepEqual([r.status, r.fetched, asked], ['done', 1, [true, false]])
})

test('Detección: la categoría sugerida se vuelve la real si existe; «Lista» exige categoría', async () => {
  const repo = memoryRepo([post(1, 'Libro de cuentos Bs 50\nTapa dura, 20 páginas'), post(2, 'Pelota saltarina Bs 20')])
  await detectBatch({ cfg, repo, source: 'post' })
  const [libro, pelota] = repo.db.cands
  assert.deepEqual([libro.category_hint, libro.category_id, libro.status], ['Libros', CAT, 'ready'])
  assert.deepEqual([pelota.category_hint, pelota.category_id, pelota.status], ['Juguetes', null, 'incomplete'], '«Juguetes» no existe en esta tienda de prueba')
  assert.ok(pelota.issues.includes('sin_categoria'))
})

test('Set con medida de la caja: se prefiere la caja a la de cada librito', async () => {
  const repo = memoryRepo([post(1, REAL2[0])])
  await detectBatch({ cfg, repo, source: 'post' })
  assert.deepEqual([repo.db.cands[0].width_cm, repo.db.cands[0].length_cm], [22, 17])
})
