// V7-M3 — Servicio: detección por lotes, candidatos revisados intactos, filtro del catálogo por reglas,
// «Mantener» / «Descartar» a mano con Deshacer.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadConfig } from '../netlify/lib/meta/config.mjs'
import { detectBatch, previewRules, saveRules, setOverrides, overrideByQuery, sanitizeRules, DETECT_BATCH } from '../netlify/lib/meta/candidates.mjs'
import { classifyRelevance, compileRules, DEFAULT_RULES } from '../netlify/lib/meta/relevance.mjs'

const REAL = JSON.parse(readFileSync(new URL('./fixtures/meta-posts-reales.json', import.meta.url), 'utf8'))
const cfg = loadConfig({ META_APP_ID: '1', META_APP_SECRET: 's', META_CONFIG_ID: '2', META_TOKEN_KEY: 'k', META_PAGE_ID: 'P', SUPABASE_SERVICE_ROLE_KEY: 'x', VITE_SUPABASE_URL: 'https://x', ADMIN_EMAILS: 'a@b.c' })
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

function memoryRepo(items, rules = DEFAULT_RULES) {
  const db = { conn: { id: 'c1', page_id: 'P', status: 'connected' }, items: items.map((it) => ({ detected_hash: null, relevance: null, relevance_override: null, status: 'active', ...it })), cands: [], rules: structuredClone(rules), nid: 0 }
  const needs = (i) => i.detected_hash !== i.content_hash
  return {
    db,
    getConnection: async () => db.conn,
    resetDetection: async (cid, source, ids = null) => db.items.filter((i) => i.source === source && (!ids || ids.includes(i.id))).forEach((i) => (i.detected_hash = null)),
    itemsNeedingDetection: async (cid, source, limit) => db.items.filter((i) => i.source === source && needs(i)).slice(0, limit).map((i) => ({ ...i })),
    countNeedingDetection: async (cid, source) => db.items.filter((i) => i.source === source && needs(i)).length,
    reviewedFingerprints: async (ids) => new Set(db.cands.filter((c) => ids.includes(c.source_item_id) && c.reviewed_at).map((c) => `${c.source_item_id}:${c.fingerprint}`)),
    deleteAutoCandidates: async (ids) => { db.cands = db.cands.filter((c) => !(ids.includes(c.source_item_id) && !c.reviewed_at && c.status !== 'imported')) },
    insertCandidates: async (rows) => rows.forEach((r) => db.cands.push({ id: `k${++db.nid}`, ...r })),
    setDetection: async (rows) => rows.forEach((r) => Object.assign(db.items.find((i) => i.id === r.id), { detected_hash: r.detected_hash, candidate_count: r.candidate_count, ...(r.relevance ? { relevance: r.relevance, relevance_reason: r.relevance_reason } : {}) })),
    getRules: async () => structuredClone(db.rules),
    replaceRules: async (r) => (db.rules = structuredClone(r)),
    allCatalogItems: async () => db.items.filter((i) => i.source === 'catalog').map((i) => ({ ...i })),
    getOverrides: async (ids) => new Map(db.items.filter((i) => i.source === 'catalog' && ids.includes(i.id)).map((i) => [i.id, i.relevance_override])),
    setOverride: async (ids, v) => db.items.filter((i) => ids.includes(i.id)).forEach((i) => (i.relevance_override = v)),
    findCatalogItemIds: async (cid, { relevance, q }, cap) => db.items.filter((i) => i.source === 'catalog' && (relevance === 'all' || i.relevance === relevance) && (!q || i.message.toLowerCase().includes(q.toLowerCase()))).slice(0, cap).map((i) => i.id),
  }
}

const post = (n, message, mediaCount = 2) => ({ id: uuid(n), source: 'post', external_id: `P_${n}`, message, media: Array.from({ length: mediaCount }, (_, k) => ({ id: `ph${n}_${k}`, type: 'photo' })), extra: {}, content_hash: `h${n}` })
const cat = (n, message, description = '') => ({ id: uuid(1000 + n), source: 'catalog', external_id: `C_${n}`, message, extra: { price: 'Bs50.00', description }, media: [{ id: `C_${n}:0`, type: 'photo' }], content_hash: `c${n}` })

test('Publicaciones: los 6 ejemplos reales + un saludo → 17 candidatos; releer solo procesa lo que cambió', async () => {
  const items = [...REAL.map((m, i) => post(i + 1, m)), post(7, '¡Feliz Navidad! 🎄')]
  const repo = memoryRepo(items)
  const r = await detectBatch({ cfg, repo, source: 'post' })
  assert.deepEqual([r.items, r.candidates, r.none, r.multi, r.remaining, r.hasMore], [7, 17, 1, 5, 0, false])
  assert.deepEqual(repo.db.items.map((i) => i.candidate_count), [3, 2, 4, 3, 4, 1, 0])
  assert.ok(repo.db.cands.every((c) => c.source === 'post' && c.connection_id === 'c1' && c.source_hash))
  // Sin cambios: no procesa nada
  assert.equal((await detectBatch({ cfg, repo, source: 'post' })).items, 0)
  // Cambia el texto de la 4: solo esa se vuelve a detectar
  const it = repo.db.items[3]
  it.message = it.message.replace('💚Mis primeros animales - troquelado\n', '')
  it.content_hash = 'h4-v2'
  const r2 = await detectBatch({ cfg, repo, source: 'post' })
  assert.deepEqual([r2.items, r2.candidates], [1, 2])
  assert.equal(repo.db.cands.filter((c) => c.source_item_id === it.id).length, 2)
})

test('Un candidato revisado (o importado) nunca se reemplaza al volver a detectar', async () => {
  const repo = memoryRepo([post(1, REAL[0])])
  await detectBatch({ cfg, repo, source: 'post' })
  const [a, b] = repo.db.cands
  a.reviewed_at = '2026-12-09T00:00:00Z'
  a.price = 80 // editado por la propietaria
  b.status = 'imported'
  const r = await detectBatch({ cfg, repo, source: 'post', force: true })
  assert.equal(r.items, 1)
  const mine = repo.db.cands.filter((c) => c.source_item_id === uuid(1))
  assert.equal(mine.length, 4, 'el revisado + el importado + 2 nuevos (el revisado no se duplica)')
  assert.equal(mine.find((c) => c.id === a.id).price, 80)
  assert.equal(mine.filter((c) => c.fingerprint === a.fingerprint).length, 1)
})

test('Lotes de 300: un catálogo de 700 productos necesita 3 llamadas', async () => {
  const repo = memoryRepo(Array.from({ length: 700 }, (_, i) => cat(i, `Libro infantil ${i}`)))
  const calls = []
  let r
  do calls.push((r = await detectBatch({ cfg, repo, source: 'catalog' })).items)
  while (r.hasMore)
  assert.deepEqual(calls, [DETECT_BATCH, DETECT_BATCH, 100])
  assert.equal(repo.db.cands.length, 700)
})

test('Catálogo: solo lo relacionado genera candidato; ropa de adulto descartada; lo dudoso «por revisar»', async () => {
  const repo = memoryRepo([cat(1, 'Jeans Zara mujer talla 38'), cat(2, 'Libro Baby Einstein Animales'), cat(3, 'Polera para niño'), cat(4, 'Licuadora Oster'), cat(5, 'Camisa hombre', 'regalo día del niño')])
  await detectBatch({ cfg, repo, source: 'catalog' })
  assert.deepEqual(repo.db.items.map((i) => i.relevance), ['excluded', 'relevant', 'review', 'review', 'excluded'])
  assert.deepEqual(repo.db.cands.map((c) => c.name), ['Libro Baby Einstein Animales'])
  assert.equal(repo.db.items[0].relevance_reason, 'Excluye: jean, zara, mujer')
})

test('Reglas: vista previa sin guardar; guardar reclasifica el catálogo; validación', async () => {
  const repo = memoryRepo([cat(1, 'Licuadora Oster'), cat(2, 'Jean niña'), cat(3, 'Libro de cuentos')])
  await detectBatch({ cfg, repo, source: 'catalog' })
  const draft = { include: [...DEFAULT_RULES.include], exclude: [...DEFAULT_RULES.exclude, 'licuadora', 'Licuadora', ' x '] }
  const p = await previewRules({ cfg, repo, rules: draft })
  assert.deepEqual(p.current, { relevant: 1, review: 2, excluded: 0 })
  assert.deepEqual(p.draft, { relevant: 1, review: 1, excluded: 1 })
  assert.equal(p.rules.exclude.filter((t) => /licuadora/i.test(t)).length, 1, 'sin duplicados sin tildes ni mayúsculas')
  assert.ok(!p.rules.exclude.includes('x'), 'menos de 2 letras se ignora')
  assert.equal(repo.db.rules.exclude.includes('licuadora'), false, 'la vista previa no guarda')
  const s = await saveRules({ cfg, repo, user: { email: 'a@b.c' }, rules: draft })
  assert.equal(s.pending, 3)
  await detectBatch({ cfg, repo, source: 'catalog' })
  assert.equal(repo.db.items[0].relevance, 'excluded')
  assert.throws(() => sanitizeRules({ include: Array.from({ length: 201 }, (_, i) => `palabra${i}`) }), /Máximo 200/)
})

test('Mantener / Descartar a mano gana a las reglas, y Deshacer restaura el valor anterior', async () => {
  const repo = memoryRepo([cat(1, 'Licuadora Oster'), cat(2, 'Libro de cuentos'), cat(3, 'Jean dama')])
  await detectBatch({ cfg, repo, source: 'catalog' })
  const r = await setOverrides({ cfg, repo, items: [{ id: uuid(1001), value: 'keep' }, { id: uuid(1002), value: 'discard' }, { id: 'no-es-uuid', value: 'keep' }] })
  assert.equal(r.changed, 2)
  await detectBatch({ cfg, repo, source: 'catalog' })
  assert.deepEqual(repo.db.items.map((i) => [i.relevance, i.relevance_reason]), [['relevant', 'Mantenido a mano'], ['excluded', 'Descartado a mano'], ['excluded', 'Excluye: jean, dama']])
  assert.deepEqual(repo.db.cands.map((c) => c.name), ['Licuadora Oster'])
  await setOverrides({ cfg, repo, items: r.previous })
  await detectBatch({ cfg, repo, source: 'catalog' })
  assert.deepEqual(repo.db.items.map((i) => i.relevance), ['review', 'relevant', 'excluded'])
  // Por filtro: «descartar todo lo que está por revisar»
  const q = await overrideByQuery({ cfg, repo, relevance: 'review', q: '', value: 'discard' })
  assert.equal(q.changed, 1)
  await assert.rejects(overrideByQuery({ cfg, repo, relevance: 'raro', q: '', value: 'discard' }), (e) => e.code === 'bad_request')
  await assert.rejects(setOverrides({ cfg, repo, items: [] }), (e) => e.code === 'bad_request')
})

test('Coincidencia de palabras: plurales, tildes y palabras completas', () => {
  const c = compileRules({ include: ['niño', 'libro'], exclude: ['short', 'jean'] })
  assert.equal(classifyRelevance({ message: 'LIBROS para NIÑOS' }, c).relevance, 'relevant')
  assert.equal(classifyRelevance({ message: 'Shorts deportivos' }, c).relevance, 'excluded')
  assert.equal(classifyRelevance({ message: 'Jeanette muñeca' }, c).relevance, 'review', '«jean» no coincide dentro de otra palabra')
  assert.equal(classifyRelevance({ message: 'Libreta' }, c).relevance, 'review')
})
