// V7-M5b — Posibles duplicados (servidor) y publicación «A y B: dos …» marcada como «Varios productos»
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { discardAsDuplicate, confirmDuplicate, restoreDuplicate } from '../netlify/lib/meta/duplicates.mjs'
import { detectProducts, titleList } from '../netlify/lib/meta/detect.mjs'

const cfg = { pageId: 'P' }
const USER = { email: 'a@b.c' }
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

function repoWith(cands, items) {
  const db = { cands: new Map(cands.map((c) => [c.id, { connection_id: 'c1', ...c }])), items: new Map(items.map((i) => [i.id, i])), log: [] }
  return {
    db,
    getConnection: async () => ({ id: 'c1', status: 'connected' }),
    getCandidate: async (x) => (db.cands.has(x) ? { ...db.cands.get(x) } : null),
    updateCandidate: async (x, patch) => Object.assign(db.cands.get(x), patch),
    getSourceItem: async (x) => db.items.get(x) || null,
    activeCandidateCount: async (itemId) => [...db.cands.values()].filter((c) => c.source_item_id === itemId && (c.status !== 'discarded' || c.discard_reason === 'duplicate')).length,
    setStructure: async (ids, value, by, at) => ids.forEach((i) => Object.assign(db.items.get(i), { structure_override: value, structure_confirmed_by: by, structure_confirmed_at: at })),
    setOverride: async (ids, value) => ids.forEach((i) => Object.assign(db.items.get(i), { relevance_override: value })),
  }
}

const POST = { id: id(1), source: 'post', structure_override: null }
const POST2 = { id: id(2), source: 'post', structure_override: null }
const CAT = { id: id(3), source: 'catalog', relevance: 'relevant', relevance_override: null }

test('Descartar por duplicado: va a «Descartados por duplicado» apuntando a la ficha que se queda; Restaurar lo deshace', async () => {
  const repo = repoWith(
    [
      { id: id(11), source_item_id: POST.id, source: 'post', status: 'ready', name: 'Terra Mágica', price: 190, category_id: 'k', selected: true },
      { id: id(12), source_item_id: CAT.id, source: 'catalog', status: 'ready', name: 'Terra Mágica', price: 190, category_id: 'k' },
    ],
    [POST, CAT],
  )
  const r = await discardAsDuplicate({ cfg, repo, user: USER, id: id(11), of: id(12) })
  assert.deepEqual([r.candidate.status, r.candidate.discard_reason, r.candidate.duplicate_of, r.candidate.selected, r.keep.source], ['discarded', 'duplicate', id(12), false, 'catalog'])
  await assert.rejects(discardAsDuplicate({ cfg, repo, user: USER, id: id(12), of: id(11) }), (e) => e.status === 409, 'no apunta a una descartada')
  await assert.rejects(discardAsDuplicate({ cfg, repo, user: USER, id: id(12), of: id(12) }), (e) => e.status === 400)
  const back = await restoreDuplicate({ cfg, repo, user: USER, id: id(11) })
  assert.deepEqual([back.candidate.status, back.candidate.discard_reason, back.candidate.duplicate_of, back.candidate.duplicate_resolved_at], ['ready', null, null, null])
})

test('Importada no se descarta por duplicado', async () => {
  const repo = repoWith([{ id: id(21), source_item_id: POST.id, source: 'post', status: 'imported', product_id: id(99), name: 'X' }], [POST])
  await assert.rejects(discardAsDuplicate({ cfg, repo, user: USER, id: id(21) }), (e) => e.status === 409)
})

test('Confirmar para importar: publicación confirmada (1 o varios) y producto del catálogo a «Relacionados» (Mantener)', async () => {
  const repo = repoWith(
    [
      { id: id(31), source_item_id: POST.id, source: 'post', status: 'incomplete', name: 'A' },
      { id: id(32), source_item_id: POST2.id, source: 'post', status: 'ready', name: 'B', price: 1, category_id: 'k' },
      { id: id(33), source_item_id: POST2.id, source: 'post', status: 'ready', name: 'C', price: 1, category_id: 'k' },
      { id: id(34), source_item_id: CAT.id, source: 'catalog', status: 'discarded', discard_reason: 'duplicate', duplicate_of: id(31), name: 'A', price: 1, category_id: 'k' },
    ],
    [{ ...POST }, { ...POST2 }, { ...CAT }],
  )
  const a = await confirmDuplicate({ cfg, repo, user: USER, id: id(31) })
  assert.deepEqual([a.structure, repo.db.items.get(POST.id).structure_override, !!a.candidate.duplicate_resolved_at, !!a.candidate.reviewed_at], ['single', 'single', true, true])
  const b = await confirmDuplicate({ cfg, repo, user: USER, id: id(32) })
  assert.equal(b.structure, 'multi')
  const c = await confirmDuplicate({ cfg, repo, user: USER, id: id(34) })
  assert.deepEqual([c.kept, repo.db.items.get(CAT.id).relevance_override, c.candidate.status, c.candidate.discard_reason], [true, 'keep', 'ready', null], 'una descartada se restaura al confirmarla')
})

const FABULAS = `📚 Fábulas de Animales y Fábulas de la Granja: dos hermosos libros que contienen encantadoras fábulas de animales de todas las formas y tamaños. 🐰🐄

✨Estos libros ayudarán a los niños a conocer los simpáticos animales.
✨Contienen ilustraciones a todo color.

✨Volumen en tapa dura acolchada mate
✨Tamaño: 17.5 x 25 cm.

Tienda virtual
Entregas en Cochabamba
Envíos a nivel nacional`

test('Punto 4: «Fábulas de Animales y Fábulas de la Granja: dos …» marcada «Varios productos» → 2 productos', () => {
  const media = Array.from({ length: 8 }, (_, i) => ({ id: `f${i}`, type: 'photo', src: 'x' }))
  const multi = detectProducts({ message: FABULAS, media }, { structure: 'multi' })
  assert.deepEqual(multi.candidates.map((c) => [c.name, c.width_cm, c.length_cm]), [
    ['Fábulas de Animales', 17.5, 25],
    ['Fábulas de la Granja', 17.5, 25],
  ])
  const auto = detectProducts({ message: FABULAS, media })
  assert.deepEqual(auto.candidates.map((c) => c.name), ['Fábulas de Animales y Fábulas de la Granja'], 'sin confirmar: 1 ficha con el nombre del título, no «Tienda virtual»')
  assert.deepEqual(titleList('Colección A, Colección B y Colección C: tres libros'), ['Colección A', 'Colección B', 'Colección C'])
  assert.equal(titleList('Sin dos puntos'), null)
})

import { normalizePostUrl } from '../netlify/lib/meta/importer.mjs'
test('Punto 4: enlace de la publicación puesto a mano (solo facebook.com, sin Marketplace)', () => {
  assert.equal(normalizePostUrl('https://web.facebook.com/327206857146318/posts/pfbid0abc?__cft__[0]=x&mibextid=y'), 'https://www.facebook.com/327206857146318/posts/pfbid0abc')
  assert.equal(normalizePostUrl('https://m.facebook.com/permalink.php?story_fbid=123&id=327206857146318&ref=z'), 'https://www.facebook.com/permalink.php?story_fbid=123&id=327206857146318')
  assert.equal(normalizePostUrl('https://www.facebook.com/photo/?fbid=99&set=a.1'), 'https://www.facebook.com/photo/?fbid=99&set=a.1')
  assert.equal(normalizePostUrl(''), null)
  for (const bad of ['http://facebook.com/x/posts/1', 'https://evil.com/posts/1', 'https://www.facebook.com/', 'https://www.facebook.com/marketplace/item/1234567/', 'javascript:alert(1)', 'https://user:p@facebook.com/x'])
    assert.equal(normalizePostUrl(bad), undefined, bad)
})

import { pinGroups, excludeFromGroup, includeInGroup, setDescriptionEmojis } from '../netlify/lib/meta/duplicates.mjs'
import { buildDescription, classifyLine } from '../netlify/lib/meta/detect.mjs'

test('M5d: fijar grupos, «No pertenece a este grupo», deshacer y emojis', async () => {
  const repo = repoWith(
    [
      { id: id(41), source_item_id: POST.id, source: 'post', status: 'ready', name: 'A', dup_excluded: [] },
      { id: id(42), source_item_id: CAT.id, source: 'catalog', status: 'ready', name: 'A', dup_excluded: [] },
      { id: id(43), source_item_id: POST2.id, source: 'post', status: 'ready', name: 'A', dup_excluded: ['G9'] },
    ],
    [POST, CAT, POST2],
  )
  repo.candidatesDupInfo = async (ids) => ids.map((x) => repo.db.cands.get(x)).filter(Boolean)
  repo.setDupGroup = async (ids, g) => ids.forEach((x) => (repo.db.cands.get(x).dup_group_id = g))
  const r = await pinGroups({ cfg, repo, groups: [[id(41), id(42), id(43)]], newId: () => 'G9' })
  assert.deepEqual([r.pinned, r.groups[0].group, r.groups[0].ids.length], [2, 'G9', 2], 'la sacada antes no vuelve a entrar')
  await assert.rejects(excludeFromGroup({ cfg, repo, id: id(42), group: 'G9' }), (e) => e.status === 400, 'el grupo debe ser un identificador válido')
  const G = id(77)
  await repo.setDupGroup([id(41), id(42)], G)
  const ex = await excludeFromGroup({ cfg, repo, id: id(42), group: G })
  assert.deepEqual([ex.candidate.dup_group_id, ex.candidate.dup_excluded], [null, [G]])
  const back = await includeInGroup({ cfg, repo, id: id(42), group: G })
  assert.deepEqual([back.candidate.dup_group_id, back.candidate.dup_excluded], [G, []])
  const em = await setDescriptionEmojis({ cfg, repo, id: id(41), value: false })
  assert.equal(em.candidate.description_emojis, false)
  await assert.rejects(setDescriptionEmojis({ cfg, repo, id: id(41), value: 'no' }), (e) => e.status === 400)
})

test('M5d: la descripción detectada conserva emojis, viñetas sueltas y párrafos', () => {
  const lines = 'Título ✨\n\n💖Línea uno.\n💖Línea dos\n\nEntregas en Cochabamba'.split('\n').map(classifyLine)
  assert.equal(buildDescription(lines, (l) => l.type !== 'delivery'), 'Título ✨\n\n💖Línea uno.\n💖Línea dos')
})

import { joinGroup } from '../netlify/lib/meta/duplicates.mjs'
test('M5e: «Agrupar a duplicados» → entrar a un grupo o crear uno con otra ficha', async () => {
  const repo = repoWith(
    [
      { id: id(51), source_item_id: POST.id, source: 'post', status: 'ready', name: 'Cami', dup_excluded: [id(90)], duplicate_resolved_at: 'x' },
      { id: id(52), source_item_id: CAT.id, source: 'catalog', status: 'ready', name: 'Libro troquelado', dup_excluded: [] },
      { id: id(53), source_item_id: POST2.id, source: 'post', status: 'ready', name: 'Otro', dup_group_id: id(91), dup_excluded: [] },
      { id: id(54), source_item_id: POST.id, source: 'post', status: 'ready', name: 'Misma publicación', dup_excluded: [] },
    ],
    [POST, CAT, POST2],
  )
  repo.candidatesDupInfo = async (ids) => ids.map((x) => repo.db.cands.get(x)).filter(Boolean)
  // entrar a un grupo existente (aunque antes se la hubiera sacado de él)
  const a = await joinGroup({ cfg, repo, id: id(51), group: id(90), newId: () => id(99) })
  assert.deepEqual([a.group, repo.db.cands.get(id(51)).dup_group_id, repo.db.cands.get(id(51)).dup_excluded, repo.db.cands.get(id(51)).duplicate_resolved_at], [id(90), id(90), [], null])
  // crear un grupo nuevo con otra ficha
  const b = await joinGroup({ cfg, repo, id: id(52), with: [id(51)], newId: () => id(99) })
  assert.deepEqual([b.group, repo.db.cands.get(id(52)).dup_group_id], [id(90), id(90)], 'la otra ficha ya tenía grupo: se usa ese')
  const c = await joinGroup({ cfg, repo, id: id(52), with: [id(53)], newId: () => id(99) })
  assert.equal(c.group, id(91))
  await assert.rejects(joinGroup({ cfg, repo, id: id(51), with: [id(54)], newId: () => id(99) }), (e) => e.status === 400, 'no con una ficha de la misma publicación')
  await assert.rejects(joinGroup({ cfg, repo, id: id(51), newId: () => id(99) }), (e) => e.status === 400)
})
