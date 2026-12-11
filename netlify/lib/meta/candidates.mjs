// V7-M3 — Servicio de detección y filtro del catálogo (sin red: usa repo y las funciones puras).
//   detectBatch   → procesa hasta 300 publicaciones/productos cuyo contenido cambió (o todos con force)
//   previewRules  → cuántos productos del catálogo quedarían relacionados / por revisar / descartados
//   saveRules     → guarda las reglas y marca el catálogo para reclasificar (el panel corre detectBatch)
//   setOverrides  → «Mantener» / «Descartar» a mano (devuelve los valores anteriores para Deshacer)
// Nunca se reemplaza un candidato ya revisado (reviewed_at) ni uno importado.
import { HttpError } from './auth.mjs'
import { detectProducts, detectCatalogProduct, DETECTOR_VERSION } from './detect.mjs'
import { compileRules, classifyRelevance, relevanceCounts, normalizeTerm, MAX_TERM } from './relevance.mjs'

export const DETECT_BATCH = 300
export const MAX_RULES = 200
export const MAX_OVERRIDES = 2000
const iso = (ms) => new Date(ms).toISOString()

async function activeConnection(repo, cfg) {
  const c = await repo.getConnection(cfg.pageId)
  if (!c || c.status === 'disconnected') throw new HttpError(409, 'not_connected', 'Primero conecta la página en la pestaña Conexión')
  return c
}

const checkSource = (s) => {
  if (s !== 'post' && s !== 'catalog') throw new HttpError(400, 'bad_source', 'Fuente no válida')
}

export async function detectBatch({ cfg, repo, source, force = false, now = Date.now() }) {
  checkSource(source)
  const c = await activeConnection(repo, cfg)
  if (force) await repo.resetDetection(c.id, source)
  const items = await repo.itemsNeedingDetection(c.id, source, DETECT_BATCH, DETECTOR_VERSION)
  const compiled = source === 'catalog' ? compileRules(await repo.getRules()) : null
  const ids = items.map((i) => i.id)
  const reviewed = ids.length ? await repo.reviewedFingerprints(ids) : new Set()
  if (ids.length) await repo.deleteAutoCandidates(ids)

  // V7-M4: la categoría sugerida se convierte en la categoría real si coincide con un nombre de la tienda;
  // «Lista» exige lo mismo que el formulario de Productos: nombre, categoría, precio y condición.
  const categories = items.length ? await repo.categoriesList() : []
  const catByName = new Map(categories.map((k) => [String(k.name).trim().toLowerCase(), k.id]))
  const withCategory = (cd) => {
    const category_id = cd.category_hint ? catByName.get(cd.category_hint.trim().toLowerCase()) || null : null
    const issues = category_id ? cd.issues : [...cd.issues, 'sin_categoria']
    const status = cd.status === 'ready' && !category_id ? 'incomplete' : cd.status
    return { ...cd, category_id, issues, status }
  }
  const rows = []
  const detection = []
  const counts = { items: items.length, candidates: 0, none: 0, multi: 0, excluded: 0 }
  for (const it of items) {
    let rel = null
    let result
    if (source === 'catalog') {
      rel = classifyRelevance(it, compiled)
      result = rel.relevance === 'relevant' ? detectCatalogProduct(it) : { candidates: [] }
      if (rel.relevance === 'excluded') counts.excluded++
    } else {
      result = detectProducts(it, { structure: it.structure_override || null })
    }
    const fresh = result.candidates.filter((cd) => !reviewed.has(`${it.id}:${cd.fingerprint}`))
    for (const cd of fresh.map(withCategory))
      rows.push({ ...cd, connection_id: c.id, source_item_id: it.id, source, detector_version: DETECTOR_VERSION, source_hash: it.content_hash, created_at: iso(now), updated_at: iso(now) })
    counts.candidates += result.candidates.length
    if (!result.candidates.length && source === 'post') counts.none++
    if (result.candidates.length > 1) counts.multi++
    detection.push({
      id: it.id,
      detected_hash: it.content_hash,
      detected_version: DETECTOR_VERSION,
      detected_at: iso(now),
      candidate_count: result.candidates.length,
      relevance: rel?.relevance ?? null,
      relevance_reason: rel?.reason ?? null,
    })
  }
  if (rows.length) await repo.insertCandidates(rows)
  if (detection.length) await repo.setDetection(detection)
  const remaining = await repo.countNeedingDetection(c.id, source, DETECTOR_VERSION)
  return { ...counts, remaining, hasMore: remaining > 0 }
}

// Reglas: valida y limpia (2–40 caracteres, sin duplicados sin tildes, ≤ 200 por tipo)
export function sanitizeRules(input) {
  const out = {}
  for (const kind of ['include', 'exclude']) {
    const arr = Array.isArray(input?.[kind]) ? input[kind] : []
    const seen = new Map()
    for (const raw of arr) {
      const term = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TERM)
      const key = normalizeTerm(term)
      if (term.length >= 2 && key.length >= 2 && !seen.has(key)) seen.set(key, term)
    }
    if (seen.size > MAX_RULES) throw new HttpError(400, 'too_many_rules', `Máximo ${MAX_RULES} palabras por lista`)
    out[kind] = [...seen.values()]
  }
  return out
}

export async function previewRules({ cfg, repo, rules }) {
  const c = await activeConnection(repo, cfg)
  const items = await repo.allCatalogItems(c.id)
  const draft = sanitizeRules(rules)
  return { total: items.length, current: relevanceCounts(items, compileRules(await repo.getRules())), draft: relevanceCounts(items, compileRules(draft)), rules: draft }
}

export async function saveRules({ cfg, repo, user, rules }) {
  const c = await activeConnection(repo, cfg)
  const clean = sanitizeRules(rules)
  await repo.replaceRules(clean, user.email)
  await repo.resetDetection(c.id, 'catalog') // se reclasifica todo el catálogo con las reglas nuevas
  return { rules: clean, pending: await repo.countNeedingDetection(c.id, 'catalog', DETECTOR_VERSION) }
}

// items: [{ id, value: 'keep' | 'discard' | null }]. Devuelve los valores anteriores para «Deshacer».
export async function setOverrides({ cfg, repo, items }) {
  const c = await activeConnection(repo, cfg)
  const list = (Array.isArray(items) ? items : []).filter((x) => typeof x?.id === 'string' && /^[0-9a-f-]{36}$/i.test(x.id) && [null, 'keep', 'discard'].includes(x.value ?? null))
  if (!list.length) throw new HttpError(400, 'bad_request', 'No hay productos para cambiar')
  if (list.length > MAX_OVERRIDES) throw new HttpError(400, 'too_many', `Máximo ${MAX_OVERRIDES} productos por vez`)
  const prev = await repo.getOverrides(list.map((x) => x.id), c.id)
  const byValue = new Map()
  for (const x of list) {
    if (!prev.has(x.id)) continue // de otra conexión o inexistente
    const v = x.value ?? null
    byValue.set(v, [...(byValue.get(v) || []), x.id])
  }
  for (const [value, ids] of byValue) await repo.setOverride(ids, value)
  const changed = [...byValue.values()].flat()
  if (changed.length) await repo.resetDetection(c.id, 'catalog', changed)
  return { changed: changed.length, previous: changed.map((id) => ({ id, value: prev.get(id) ?? null })) }
}

// «Descartar / Mantener todos los que muestra este filtro» (relevancia + búsqueda)
export async function overrideByQuery({ cfg, repo, relevance, q, value }) {
  const c = await activeConnection(repo, cfg)
  if (!['relevant', 'review', 'excluded', 'all'].includes(relevance)) throw new HttpError(400, 'bad_request', 'Filtro no válido')
  const ids = await repo.findCatalogItemIds(c.id, { relevance, q: String(q ?? '').slice(0, 100) }, MAX_OVERRIDES + 1)
  if (ids.length > MAX_OVERRIDES) throw new HttpError(400, 'too_many', `El filtro abarca más de ${MAX_OVERRIDES} productos: afínalo con la búsqueda`)
  if (!ids.length) return { changed: 0, previous: [] }
  return setOverrides({ cfg, repo, items: ids.map((id) => ({ id, value })) })
}
