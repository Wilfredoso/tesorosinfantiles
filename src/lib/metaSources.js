// V7-M2 — Lectura (solo lectura, con la sesión del administrador y RLS) de lo que se trajo de Meta.
import { supabase } from './supabase.js'
import { productAgeRange } from './ageGroups.js'

export const ITEMS_PAGE_SIZE = 20
// = DETECTOR_VERSION de netlify/lib/meta/detect.mjs (lo detectado con una versión anterior cuenta como pendiente)
export const DETECTOR_VERSION = 5
export const SOURCE_TEXT = {
  post: { title: 'Publicaciones', one: 'publicación', many: 'publicaciones', action: 'Buscar publicaciones' },
  catalog: { title: 'Catálogo', one: 'producto del catálogo', many: 'productos del catálogo', action: 'Leer catálogo' },
}

// Filtros de estado relativos a la última lectura completa o parcial
export const ITEM_FILTERS = [
  { id: 'all', label: 'Todas' },
  { id: 'new', label: 'Nuevas' },
  { id: 'changed', label: 'Modificadas' },
  { id: 'missing', label: 'Ya no están en Facebook' },
]

export function mapRun(r) {
  if (!r) return null
  return {
    id: r.id,
    source: r.source,
    status: r.status,
    startedBy: r.started_by,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    pagesRead: r.pages_read,
    fetched: r.fetched,
    created: r.created_count,
    updated: r.updated_count,
    unchanged: r.unchanged_count,
    missing: r.missing_count,
    hasMore: !!r.cursor && r.status !== 'done',
    error: r.error,
  }
}

export async function latestRun(source, client = supabase) {
  const { data, error } = await client.from('meta_runs').select('*').eq('source', source).order('started_at', { ascending: false }).limit(1)
  if (error) throw error
  return mapRun(data?.[0])
}

// «%», «_» y «\» se buscan literalmente
export const likePattern = (q) => `%${String(q).trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`

export async function listSourceItems({ source, filter = 'all', q = '', page = 1, since = null, relevance = null, detected = 'any', confirmed = 'all', marketplace = 'all', dup = 'all', pageSize = ITEMS_PAGE_SIZE }, client = supabase) {
  let query = client
    .from('meta_source_items')
    .select('id,source,external_id,permalink,message,created_time,media,extra,status,first_seen,last_changed,candidate_count,relevance,relevance_reason,relevance_override,structure_override,structure_confirmed_by,structure_confirmed_at,marketplace_url,post_url,dup_discarded_count', { count: 'exact' })
    .eq('source', source)
  // V7-M3: catálogo por relevancia; publicaciones por cantidad de productos detectados
  if (relevance && relevance !== 'all') query = query.eq('relevance', relevance)
  // V7-M5b (punto 4): la estructura confirmada a mano manda sobre lo detectado
  if (DETECTED_OR[detected]) query = query.or(DETECTED_OR[detected])
  // V7-M5b (punto 1): publicaciones / productos con fichas descartadas por duplicado
  if (dup === 'discarded') query = query.gt('dup_discarded_count', 0)
  // V7-M4: estructura confirmada a mano
  if (confirmed === 'pending') query = query.is('structure_override', null)
  else if (confirmed === 'confirmed') query = query.not('structure_override', 'is', null)
  // V7-M5: enlace de Marketplace agregado a mano (catálogo)
  if (marketplace === 'yes') query = query.not('marketplace_url', 'is', null)
  else if (marketplace === 'no') query = query.is('marketplace_url', null)
  if (filter === 'missing') query = query.eq('status', 'missing')
  else if (filter !== 'all') query = query.eq('status', 'active')
  if (filter === 'new' && since) query = query.gte('first_seen', since)
  if (filter === 'changed' && since) query = query.gte('last_changed', since).lt('first_seen', since)
  if (q.trim()) query = query.ilike('message', likePattern(q))
  const from = (Math.max(1, page) - 1) * pageSize
  query = source === 'post' ? query.order('created_time', { ascending: false, nullsFirst: false }) : query.order('message', { ascending: true })
  const { data, error, count } = await query.order('external_id', { ascending: true }).range(from, from + pageSize - 1)
  if (error) throw error
  return { rows: data || [], count: count ?? 0, pages: Math.max(1, Math.ceil((count ?? 0) / pageSize)) }
}

// Repite «continuar» hasta terminar, detenerse o fallar. onProgress(run) tras cada lote.
export async function runFetchLoop({ source, resumeRunId = null, call, onProgress, shouldStop }) {
  let { run } = resumeRunId ? await call({ action: 'continue', runId: resumeRunId }) : await call({ action: 'start', source })
  onProgress?.(run)
  while (run.status === 'running' && run.hasMore) {
    if (shouldStop?.()) {
      ;({ run } = await call({ action: 'stop', runId: run.id }))
      onProgress?.(run)
      break
    }
    ;({ run } = await call({ action: 'continue', runId: run.id }))
    onProgress?.(run)
  }
  return run
}

// ---------------------------------------------------------------------------
// V7-M3 — Productos detectados (candidatos), conteos y reglas del catálogo
// ---------------------------------------------------------------------------
export const CANDIDATE_STATUS = {
  ready: { label: 'Lista', cls: 'bg-mint-100 text-[#2B7A5C]' },
  incomplete: { label: 'Incompleta', cls: 'bg-sun-100 text-ink' },
  ambiguous: { label: 'Con dudas', cls: 'bg-coral-100 text-coral-700' },
  needs_review: { label: 'Por revisar', cls: 'bg-ink/10 text-ink/70' },
  discarded: { label: 'Descartada', cls: 'bg-ink/10 text-ink/50' },
  imported: { label: 'Importada', cls: 'bg-navy-500 text-white' },
}

export const ISSUE_LABELS = {
  sin_precio: 'Sin precio',
  sin_fotos: 'Sin fotos',
  fotos_por_asignar: 'Fotos por asignar',
  nombre_incierto: 'Revisar nombre',
  precio_compartido: 'Un precio para varios',
  varios_precios: 'Varios precios',
  conteo_no_coincide: 'El número de productos no coincide',
  puede_ser_coleccion: '¿Colección o por separado?',
  // V7-M4
  confirmar_estructura: '¿Un producto o varios? Confirma la publicación',
  lista_no_encontrada: 'Marcada «varios», pero no hay lista en el texto',
  sin_nombre: 'Sin nombre',
  sin_categoria: 'Sin categoría',
}

export const RELEVANCE_FILTERS = [
  { id: 'relevant', label: 'Relacionados' },
  { id: 'review', label: 'Por revisar' },
  { id: 'excluded', label: 'Descartados' },
]

// «Un producto», «Varios productos», «Sin productos»: lo confirmado a mano o, si no se confirmó, lo detectado
export const DETECTED_OR = {
  many: 'structure_override.eq.multi,and(structure_override.is.null,candidate_count.gt.1)',
  1: 'structure_override.eq.single,and(structure_override.is.null,candidate_count.eq.1)',
  0: 'structure_override.eq.none,and(structure_override.is.null,candidate_count.eq.0)',
}
export const structureOf = (item) => item?.structure_override || (item?.candidate_count > 1 ? 'multi' : item?.candidate_count === 1 ? 'single' : 'none')

export const DETECTED_FILTERS = [
  { id: 'any', label: 'Todas' },
  { id: 'many', label: 'Varios productos' },
  { id: '1', label: 'Un producto' },
  { id: '0', label: 'Sin productos' },
]

const CANDIDATE_FIELDS = 'id,source_item_id,source,ordinal,kind,name,description,price,age_groups,min_age_months,max_age_months,width_cm,length_cm,category_hint,category_id,stock,condition,condition_detail,variant,photo_ids,suggested_photo_ids,issues,status,reviewed_at,reviewed_by,origin'

// V7 · FASE 5: «Desc. Catálogo PDF» (migración 032). Se pide junto con la ficha; si la columna aún no existe
// la consulta se repite sin ella (el panel de Facebook sigue funcionando antes de ejecutar la 032).
let catalogDescColumn = true
export async function withCatalogDesc(build) {
  if (catalogDescColumn) {
    const res = await build(',catalog_description')
    if (!res.error || !['42703', 'PGRST204'].includes(res.error.code)) return res
    catalogDescColumn = false
  }
  return build('')
}

export async function candidatesFor(itemIds, client = supabase) {
  const map = new Map()
  if (!itemIds.length) return map
  const { data, error } = await withCatalogDesc((extra) =>
    client
      .from('meta_candidates')
      .select(`${CANDIDATE_FIELDS},discard_reason,duplicate_of,duplicate_resolved_at,product_id,dup_group_id,dup_excluded,description_emojis,imported_at${extra}`)
      .in('source_item_id', itemIds)
      .order('ordinal', { ascending: true }),
  )
  if (error) throw error
  for (const c of data || []) map.set(c.source_item_id, [...(map.get(c.source_item_id) || []), c])
  return map
}

const headCount = async (q) => {
  const { count, error } = await q
  if (error) throw error
  return count || 0
}

export async function detectionStats(source, client = supabase) {
  const items = () => client.from('meta_source_items').select('id', { count: 'exact', head: true }).eq('source', source)
  const cands = () => client.from('meta_candidates').select('id', { count: 'exact', head: true }).eq('source', source)
  const [pending, candidates, ready, incomplete, ambiguous, none, many, unconfirmed] = await Promise.all([
    headCount(items().or(`needs_detection.eq.true,detected_version.lt.${DETECTOR_VERSION}`)),
    headCount(cands()),
    headCount(cands().eq('status', 'ready')),
    headCount(cands().eq('status', 'incomplete')),
    headCount(cands().eq('status', 'ambiguous')),
    headCount(items().or(DETECTED_OR[0])),
    headCount(items().or(DETECTED_OR.many)),
    source === 'post' ? headCount(items().is('structure_override', null).not('candidate_count', 'is', null)) : 0,
  ])
  return { pending, candidates, ready, incomplete, ambiguous, none, many, unconfirmed }
}

// V7-M5b: publicaciones / productos con fichas descartadas por duplicado
export async function dupDiscardedCount(source, client = supabase) {
  return headCount(client.from('meta_source_items').select('id', { count: 'exact', head: true }).eq('source', source).gt('dup_discarded_count', 0))
}

export async function relevanceStats(client = supabase) {
  const q = () => client.from('meta_source_items').select('id', { count: 'exact', head: true }).eq('source', 'catalog')
  const [relevant, review, excluded] = await Promise.all([q().eq('relevance', 'relevant'), q().eq('relevance', 'review'), q().eq('relevance', 'excluded')].map(headCount))
  return { relevant, review, excluded }
}

export async function loadRules(client = supabase) {
  const { data, error } = await client.from('meta_keyword_rules').select('kind,term').order('term')
  if (error) throw error
  return { include: (data || []).filter((r) => r.kind === 'include').map((r) => r.term), exclude: (data || []).filter((r) => r.kind === 'exclude').map((r) => r.term) }
}

// Repite «detect» hasta que no queden pendientes (lotes de 300 en el servidor)
export async function runDetectLoop({ source, force = false, call, onProgress, maxRounds = 50 }) {
  let total = { items: 0, candidates: 0 }
  let r = await call({ action: 'detect', source, force })
  for (let i = 0; ; i++) {
    total = { items: total.items + r.items, candidates: total.candidates + r.candidates, remaining: r.remaining }
    onProgress?.(total)
    if (!r.hasMore || !r.items || i >= maxRounds) return total
    r = await call({ action: 'detect', source })
  }
}

// ---------------------------------------------------------------------------
// V7-M4 — Revisión
// ---------------------------------------------------------------------------
export const STRUCTURE_OPTIONS = [
  { id: 'multi', label: 'Varios productos' },
  { id: 'single', label: 'Un producto' },
  { id: 'none', label: 'Sin productos' },
]
export const CONFIRMED_FILTERS = [
  { id: 'all', label: 'Todas' },
  { id: 'pending', label: 'Sin confirmar' },
  { id: 'confirmed', label: 'Confirmadas' },
]
export const REVIEW_FILTERS = [
  { id: 'ready', label: 'Listos para importar' },
  { id: 'incomplete', label: 'Por completar' },
  { id: 'ambiguous', label: 'Con dudas' },
  { id: 'discarded', label: 'Descartados' },
  { id: 'imported', label: 'Importados' }, // V7-M5
]

export async function loadCategories(client = supabase) {
  const { data, error } = await client.from('categories').select('id,name').order('name')
  if (error) throw error
  return data || []
}

export async function listCandidates({ status = 'incomplete', source = 'all', reviewed = 'all', q = '', page = 1, pageSize = ITEMS_PAGE_SIZE }, client = supabase) {
  const from = (Math.max(1, page) - 1) * pageSize
  const { data, error, count } = await withCatalogDesc((extra) => {
    let query = client
      .from('meta_candidates')
      .select(`id,source_item_id,source,ordinal,kind,name,description,price,age_groups,min_age_months,max_age_months,width_cm,length_cm,category_hint,category_id,stock,condition,condition_detail,variant,photo_ids,suggested_photo_ids,issues,status,reviewed_at,reviewed_by,origin,created_at,selected,product_id,imported_at,import_error,discard_reason,duplicate_of,duplicate_resolved_at,dup_group_id,dup_excluded,description_emojis${extra}`, { count: 'exact' })
      .eq('status', status)
    if (source !== 'all') query = query.eq('source', source)
    if (reviewed === 'yes') query = query.not('reviewed_at', 'is', null)
    else if (reviewed === 'no') query = query.is('reviewed_at', null)
    if (q.trim()) query = query.ilike('name', likePattern(q))
    return query.order('created_at', { ascending: false }).order('ordinal', { ascending: true }).order('id').range(from, from + pageSize - 1)
  })
  if (error) throw error
  const rows = data || []
  // Publicación o producto del catálogo de cada ficha (texto, fotos y enlace)
  const ids = [...new Set(rows.map((r) => r.source_item_id))]
  const items = new Map()
  if (ids.length) {
    const { data: its, error: e2 } = await client.from('meta_source_items').select('id,source,external_id,message,permalink,media,extra,created_time,first_seen,marketplace_url,post_url').in('id', ids)
    if (e2) throw e2
    ;(its || []).forEach((i) => items.set(i.id, i))
  }
  return { rows, items, count: count ?? 0, pages: Math.max(1, Math.ceil((count ?? 0) / pageSize)) }
}

export async function reviewCounts(client = supabase) {
  const q = (st) => client.from('meta_candidates').select('id', { count: 'exact', head: true }).eq('status', st)
  const [ready, incomplete, ambiguous, discarded, imported, selected] = await Promise.all([
    ...['ready', 'incomplete', 'ambiguous', 'discarded', 'imported'].map((st) => headCount(q(st))),
    headCount(client.from('meta_candidates').select('id', { count: 'exact', head: true }).eq('selected', true).eq('status', 'ready')),
  ])
  return { ready, incomplete, ambiguous, discarded, imported, selected }
}

// Nombre normalizado para comparar: sin tildes, mayúsculas, emojis ni signos
export const nameKey = (s) =>
  String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

// ---------------------------------------------------------------------------
// V7-M5c — Comparación de nombres para los posibles duplicados (puntos 2 y 3 de la aprobación de M5b)
// Dos fichas son el mismo producto si coincide su nombre completo o la parte antes del guion:
//   «Cuentos de la Granja», «Cuentos de la Granja - cientos clásicos», «Cuentos de la Granja – Cuentos»
//   → «cuentos de la granja».   Y si se corrige un nombre quitando « – Siente y Aprende», sigue en su grupo.
// No se usa la parte antes de «:» porque separa títulos de una misma colección («Mi primera biblioteca: Colores»).
// ---------------------------------------------------------------------------
const BASE_MIN_CHARS = 10
export function matchKeys(name) {
  const raw = String(name ?? '')
  const keys = []
  const full = nameKey(raw)
  if (full.length >= 4) keys.push(full)
  const parts = raw.split(/\s+-\s+|\s*[–—]\s*/)
  if (parts.length > 1) {
    const base = nameKey(parts[0])
    if (base.length >= BASE_MIN_CHARS && base.includes(' ') && !keys.includes(base)) keys.push(base)
  }
  return keys
}

// V7-M5d (punto 1): además de las claves, dos nombres son del mismo producto si comparten la mayor parte de
// sus palabras (todo el nombre cuenta; se ignoran artículos y preposiciones, tildes, signos y emojis):
//   «Baby Einstein - Allá Vamos! Libro interactivo con 10 botones con sonidos ¡Cronch! ¡Boing! ¡Riiiing!»
//   «Baby Einstein - Allá Vamos! Libro interactivo con 10 botones con sonidos»            → el mismo producto
//   «Mi primera biblioteca: Colores» / «Mi primera biblioteca: Animales»                    → distintos
const STOP_WORDS = new Set(['de', 'la', 'el', 'lo', 'los', 'las', 'y', 'e', 'o', 'u', 'con', 'para', 'por', 'en', 'un', 'una', 'unos', 'unas', 'del', 'al', 'mi', 'mis', 'tu', 'tus', 'su', 'sus', 'a'])
export function nameTokens(name) {
  return [
    ...new Set(
      nameKey(name)
        .split(' ')
        .map((w) => w.replace(/([a-z])\1{2,}/g, '$1')) // «riiiing» = «riiing»
        .filter((w) => w && !STOP_WORDS.has(w) && (w.length >= 2 || /\d/.test(w))),
    ),
  ]
}
export function similarTokens(a, b) {
  // V7-M5e: «b» puede ser un Set (sin .length): antes eso hacía que la comparación por palabras nunca se aplicara al agrupar
  const sb = b instanceof Set ? b : new Set(b || [])
  if (!a?.length || !sb.size) return false
  let shared = 0
  for (const w of a) if (sb.has(w)) shared++
  const min = Math.min(a.length, sb.size)
  const max = Math.max(a.length, sb.size)
  return (shared >= 3 && shared / min >= 0.8) || (shared >= 2 && shared / max >= 0.75)
}
export const similarNames = (x, y) => similarTokens(nameTokens(x), nameTokens(y))

// Une en grupos (unión-búsqueda). V7-M5d: respeta los grupos fijados (pin) y las fichas sacadas a mano (excl):
// dos grupos fijados distintos nunca se juntan y una ficha sacada de un grupo no vuelve a entrar en él.
// V7-M5e (punto 1): además del nombre, la descripción y las fotos.
//   · Descripción casi idéntica (≥ 90 % de palabras en común, 15 o más palabras), o parecida (≥ 70 %) con 2 palabras
//     del nombre en común, siempre que el nombre más corto esté contenido en el otro («Cami el camaleón» y
//     «El camaleón Cami colorido troquelado»).
//   · La misma foto (huella SHA-256): solo se conoce para las fotos ya copiadas al Storage (productos importados).
const DESC_MAX_CHARS = 1500
export function descriptionMatch(da, db, na, nb) {
  if (da.size < 8 || db.size < 8) return false
  let inter = 0
  for (const w of da) if (db.has(w)) inter++
  const jac = inter / (da.size + db.size - inter)
  let shared = 0
  for (const w of na) if (nb.has(w)) shared++
  const nameShare = Math.min(na.size, nb.size) ? shared / Math.min(na.size, nb.size) : 0
  // Con la misma plantilla de texto, dos títulos de una colección («… la granja» / «… unicornios») tienen cada uno una
  // palabra propia: no se juntan. Solo si uno de los nombres está contenido en el otro.
  const contained = shared === Math.min(na.size, nb.size)
  return (jac >= 0.9 && da.size >= 15 && db.size >= 15 && nameShare >= 0.5 && contained) || (jac >= 0.7 && shared >= 2 && nameShare >= 0.75 && contained)
}

export function clusterNodes(nodes, { nameOf, pinOf = () => null, exclOf = () => [], descOf = null, imagesOf = null }) {
  const parent = nodes.map((_, i) => i)
  const meta = nodes.map((n) => ({ pins: new Set(pinOf(n) ? [pinOf(n)] : []), excl: new Set(exclOf(n) || []) }))
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  const conflict = (x, y) =>
    (x.pins.size && y.pins.size && ![...x.pins].some((p) => y.pins.has(p))) || [...x.pins].some((p) => y.excl.has(p)) || [...y.pins].some((p) => x.excl.has(p))
  const union = (i, j) => {
    const a = find(i)
    const b = find(j)
    if (a === b || conflict(meta[a], meta[b])) return
    parent[b] = a
    meta[b].pins.forEach((p) => meta[a].pins.add(p))
    meta[b].excl.forEach((p) => meta[a].excl.add(p))
  }
  // 1) grupos fijados  2) misma clave (nombre o parte antes del guion)  3) nombres parecidos
  const byPin = new Map()
  nodes.forEach((n, i) => {
    const p = pinOf(n)
    if (!p) return
    if (byPin.has(p)) union(byPin.get(p), i)
    else byPin.set(p, i)
  })
  const firstByKey = new Map()
  const toks = nodes.map((n) => nameTokens(nameOf(n)))
  const sets = toks.map((t) => new Set(t))
  nodes.forEach((n, i) =>
    matchKeys(nameOf(n)).forEach((k) => {
      if (firstByKey.has(k)) union(i, firstByKey.get(k))
      else firstByKey.set(k, i)
    }),
  )
  const descs = nodes.map((n) => new Set(descOf ? nameTokens(String(descOf(n) ?? '').slice(0, DESC_MAX_CHARS)) : []))
  const imgs = nodes.map((n) => new Set(imagesOf ? imagesOf(n) || [] : []))
  const shareImage = (i, j) => imgs[i].size > 0 && [...imgs[i]].some((x) => imgs[j].has(x))
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++)
      if (find(i) !== find(j) && (similarTokens(toks[i], sets[j]) || shareImage(i, j) || descriptionMatch(descs[i], descs[j], sets[i], sets[j]))) union(i, j)
  const groups = new Map()
  nodes.forEach((n, i) => {
    const r = find(i)
    groups.set(r, [...(groups.get(r) || []), n])
  })
  return [...groups.entries()].map(([r, members]) => Object.assign(members, { pins: [...meta[r].pins] }))
}
// Compatibilidad (M5c)
export const clusterByKeys = (nodes, keysOf) => clusterNodes(nodes, { nameOf: (n) => n.name, keysOf })

// Índice: ficha → su grupo (otras fichas con el mismo producto y productos de la tienda con ese nombre)
// Huellas de las fotos ya copiadas: (publicación|foto) → sha y dirección pública → sha
export async function loadImageIndex(client = supabase) {
  const byMedia = new Map()
  const byUrl = new Map()
  try {
    for (let from = 0; from < 50000; from += 1000) {
      const { data, error } = await client.from('meta_media_images').select('source_item_id,media_id,sha256').order('sha256').range(from, from + 999)
      if (error) throw error
      ;(data || []).forEach((r) => byMedia.set(`${r.source_item_id}|${r.media_id}`, r.sha256))
      if (!data || data.length < 1000) break
    }
    for (let from = 0; from < 50000; from += 1000) {
      const { data, error } = await client.from('meta_images').select('sha256,public_url').order('sha256').range(from, from + 999)
      if (error) throw error
      ;(data || []).forEach((r) => byUrl.set(r.public_url, r.sha256))
      if (!data || data.length < 1000) break
    }
  } catch {
    // sin la 024 o sin permiso: se compara sin fotos
  }
  return { byMedia, byUrl }
}
export const candidateImageKeys = (images, c) => (c?.photo_ids || []).map((pid) => images?.byMedia?.get(`${c.source_item_id}|${pid}`)).filter(Boolean)
export const productImageKeys = (images, p) => (p?.images || []).map((u) => images?.byUrl?.get(u)).filter(Boolean)

export function buildDuplicateIndex(cands, products = [], postItems = [], images = null) {
  const nodes = [...(cands || []).map((c) => ({ t: 'c', v: c })), ...(products || []).map((p) => ({ t: 'p', v: p }))]
  const byCand = new Map()
  const byKey = new Map()
  for (const g of clusterNodes(nodes, {
    nameOf: (n) => n.v.name,
    pinOf: (n) => (n.t === 'c' ? n.v.dup_group_id : null),
    exclOf: (n) => (n.t === 'c' ? n.v.dup_excluded : []),
    descOf: (n) => n.v.description,
    imagesOf: (n) => (n.t === 'c' ? candidateImageKeys(images, n.v) : productImageKeys(images, n.v)),
  })) {
    const cluster = { candidates: g.filter((n) => n.t === 'c').map((n) => n.v), products: g.filter((n) => n.t === 'p').map((n) => n.v.name) }
    g.forEach((n) => {
      if (n.t === 'c') byCand.set(n.v.id, cluster)
      matchKeys(n.v.name).forEach((k) => byKey.set(k, cluster))
    })
  }
  return { byCand, byKey, permalinks: new Map((postItems || []).map((it) => [it.id, it.permalink])) }
}

function clusterOf(index, cand) {
  if (!index || !cand) return null
  return index.byCand?.get(cand.id) || matchKeys(cand.name).map((k) => index.byKey?.get(k)).find(Boolean) || null
}

export async function loadDuplicateIndex(client = supabase) {
  const cands = []
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await client.from('meta_candidates').select('id,name,description,photo_ids,source_item_id,source,status,dup_group_id,dup_excluded').neq('status', 'discarded').order('id').range(from, from + 999)
    if (error) throw error
    cands.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  const { data: prods, error: e2 } = await client.from('products').select('id,name,description,images')
  if (e2) throw e2
  const posts = []
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await client.from('meta_source_items').select('id,permalink').eq('source', 'post').order('id').range(from, from + 999)
    if (error) throw error
    posts.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return buildDuplicateIndex(cands, prods || [], posts, await loadImageIndex(client))
}

export function duplicateInfo(index, cand) {
  if (!cand || cand.status === 'discarded' || cand.duplicate_resolved_at) return null // ya decidido (V7-M5b)
  const e = clusterOf(index, cand)
  if (!e) return null
  const others = e.candidates.filter((c) => c.id !== cand.id && c.source_item_id !== cand.source_item_id)
  if (!others.length && !e.products.length) return null
  return { otherCandidates: others.length, inStore: e.products.length > 0, key: nameKey(cand.name), name: cand.name }
}

// V7-M5c (punto 1): ¿la ficha ya está en la tienda?  imported = se importó · same_name = hay un producto con ese nombre
export function storeStatusOf(index, cand) {
  if (!cand || cand.status === 'discarded') return null
  if (cand.status === 'imported' && cand.product_id) return 'imported'
  return clusterOf(index, cand)?.products.length ? 'same_name' : 'missing'
}
export function itemStoreStatus(index, cands) {
  const st = (cands || []).map((c) => storeStatusOf(index, c)).filter(Boolean)
  if (!st.length) return null
  const inStore = st.filter((x) => x !== 'missing').length
  return { total: st.length, inStore, imported: st.filter((x) => x === 'imported').length }
}

// V7-M5c (punto 4): «Ver en Facebook» de un producto del catálogo, tomado de la publicación con el mismo producto
export function autoPostLinks(index, cands) {
  const out = []
  for (const c of cands || []) {
    if (c.status === 'discarded') continue
    for (const o of clusterOf(index, c)?.candidates || []) {
      const url = o.source === 'post' ? index.permalinks?.get(o.source_item_id) : null
      if (url && !out.includes(url)) out.push(url)
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// V7-M5b — Posibles duplicados (punto 1): fichas con el mismo nombre en distintas publicaciones o en el catálogo
// ---------------------------------------------------------------------------
export const DUP_STATES = [
  { id: 'pending', label: 'Por decidir' },
  { id: 'done', label: 'Resueltos' },
]
export const DUP_SCOPES = [
  { id: 'all', label: 'Todos' },
  { id: 'mixed', label: 'Entre publicaciones y catálogo' },
  { id: 'post', label: 'Solo publicaciones' },
  { id: 'catalog', label: 'Solo catálogo' },
]
export const DUP_PAGE_SIZE = 6
export const SOURCE_LABEL = { post: 'Publicación', catalog: 'Catálogo' }

const DUP_LIGHT = 'id,name,description,photo_ids,source,source_item_id,status,discard_reason,duplicate_of,duplicate_resolved_at,dup_group_id,dup_excluded'

// Arma los grupos a partir de filas livianas (función pura: se prueba sin base de datos)
export function groupDuplicates(rows, { scope = 'all', state = 'pending', q = '', images = null } = {}) {
  const usable = (rows || []).filter((r) => !(r.status === 'discarded' && r.discard_reason !== 'duplicate') && matchKeys(r.name).length)
  const qk = nameKey(q)
  const groups = []
  for (const members of clusterNodes(usable, { nameOf: (r) => r.name, pinOf: (r) => r.dup_group_id, exclOf: (r) => r.dup_excluded, descOf: (r) => r.description, imagesOf: (r) => candidateImageKeys(images, r) })) {
    if (new Set(members.map((m) => m.source_item_id)).size < 2) continue // mismo nombre dentro de la misma publicación: no es duplicado
    const active = members.filter((m) => m.status !== 'discarded')
    const pending = active.length >= 2 && active.some((m) => !m.duplicate_resolved_at && m.status !== 'imported')
    if (!pending && !members.some((m) => m.discard_reason === 'duplicate' || m.duplicate_resolved_at)) continue // nunca se decidió y ya no hay dos
    if ((state === 'pending') !== pending) continue
    const sources = new Set(members.map((m) => m.source))
    if (scope === 'mixed' && !(sources.has('post') && sources.has('catalog'))) continue
    if ((scope === 'post' || scope === 'catalog') && (sources.size !== 1 || !sources.has(scope))) continue
    const keys = [...new Set(members.flatMap((m) => matchKeys(m.name)))]
    if (qk && !keys.some((k) => k.includes(qk) || qk.includes(k)) && !members.some((m) => similarNames(m.name, q))) continue
    const key = [...keys].sort((x, y) => x.length - y.length || x.localeCompare(y))[0] // la más corta: la parte común
    groups.push({ key, members, sources: [...sources], groupId: members.pins?.[0] || null })
  }
  groups.sort((a, b) => a.key.localeCompare(b.key))
  return groups
}

// Qué tan completa está cada ficha: fotos, datos del formulario y fecha (para elegir cuál importar)
export const SCORE_FIELDS = [
  ['price', 'precio'],
  ['category_id', 'categoría'],
  ['description', 'descripción'],
  ['dimensions', 'dimensiones'],
  ['age_groups', 'edad'],
]
export function fichaScore(c, item) {
  const photos = c?.photo_ids?.length || c?.suggested_photo_ids?.length || (item?.media || []).filter((m) => m.type === 'photo').length || 0
  const has = {
    price: c?.price != null,
    category_id: !!c?.category_id,
    description: !!String(c?.description || '').trim(),
    dimensions: c?.width_cm != null && c?.length_cm != null,
    age_groups: productAgeRange(c).min !== null, // V7 · FASE 1: edad en meses (o grupos antiguos)
  }
  const filled = SCORE_FIELDS.filter(([k]) => has[k]).length
  const date = item?.source === 'post' ? item?.created_time || item?.first_seen : item?.first_seen || null
  return { photos, filled, total: SCORE_FIELDS.length, missing: SCORE_FIELDS.filter(([k]) => !has[k]).map(([, l]) => l), date, reviewed: !!c?.reviewed_at }
}
// La recomendada: más datos, luego más fotos, luego revisada, luego la más reciente
export function recommendFicha(members) {
  const cand = members.filter((m) => m.c.status !== 'discarded')
  if (!cand.length) return null
  return [...cand].sort(
    (a, b) =>
      b.score.filled - a.score.filled ||
      b.score.photos - a.score.photos ||
      Number(b.score.reviewed) - Number(a.score.reviewed) ||
      String(b.score.date || '').localeCompare(String(a.score.date || '')),
  )[0].c.id
}

async function allLight(client) {
  const out = []
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await client.from('meta_candidates').select(DUP_LIGHT).order('id').range(from, from + 999)
    if (error) throw error
    out.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return out
}

const ITEM_FIELDS_DUP = 'id,source,external_id,permalink,message,created_time,first_seen,last_changed,media,extra,status,candidate_count,relevance,relevance_reason,relevance_override,structure_override,structure_confirmed_by,structure_confirmed_at,marketplace_url,post_url,dup_discarded_count'

export async function loadDuplicateGroups({ scope = 'all', state = 'pending', q = '', page = 1, pageSize = DUP_PAGE_SIZE } = {}, client = supabase) {
  const light = await allLight(client)
  const images = await loadImageIndex(client)
  const all = groupDuplicates(light, { scope, state: 'pending', images })
  const done = groupDuplicates(light, { scope, state: 'done', images })
  const list = groupDuplicates(light, { scope, state, q, images })
  const pages = Math.max(1, Math.ceil(list.length / pageSize))
  const slice = list.slice((Math.max(1, page) - 1) * pageSize, Math.max(1, page) * pageSize)
  const ids = slice.flatMap((g) => g.members.map((m) => m.id))
  const cands = new Map()
  const items = new Map()
  for (let i = 0; i < ids.length; i += 100) {
    const part = ids.slice(i, i + 100)
    const { data, error } = await withCatalogDesc((extra) => client.from('meta_candidates').select(`${CANDIDATE_FIELDS},discard_reason,duplicate_of,duplicate_resolved_at,product_id,dup_group_id,dup_excluded,description_emojis${extra}`).in('id', part))
    if (error) throw error
    ;(data || []).forEach((c) => cands.set(c.id, c))
  }
  const itemIds = [...new Set([...cands.values()].map((c) => c.source_item_id))]
  for (let i = 0; i < itemIds.length; i += 100) {
    const { data, error } = await client.from('meta_source_items').select(ITEM_FIELDS_DUP).in('id', itemIds.slice(i, i + 100))
    if (error) throw error
    ;(data || []).forEach((it) => items.set(it.id, it))
  }
  // ¿Ya hay un producto con ese nombre en la tienda?
  const inStore = new Set()
  const prodTokens = []
  if (slice.length) {
    const { data: prods, error } = await client.from('products').select('name')
    if (error) throw error
    ;(prods || []).forEach((p) => {
      matchKeys(p.name).forEach((k) => inStore.add(k))
      prodTokens.push(nameTokens(p.name))
    })
  }
  const groups = slice.map((g) => {
    const members = g.members
      .map((m) => cands.get(m.id))
      .filter(Boolean)
      .map((c) => ({ c, item: items.get(c.source_item_id) || null, score: fichaScore(c, items.get(c.source_item_id)) }))
    const recommended = recommendFicha(members)
    members.sort((a, b) => Number(b.c.id === recommended) - Number(a.c.id === recommended) || Number(a.c.status === 'discarded') - Number(b.c.status === 'discarded'))
    const inStoreNow = members.some((m) => matchKeys(m.c.name).some((k) => inStore.has(k)) || prodTokens.some((t) => similarTokens(nameTokens(m.c.name), t)))
    return { key: g.key, groupId: g.groupId, name: members[0]?.c.name || g.key, sources: g.sources, members, recommended, inStore: inStoreNow }
  })
  // V7-M5d (punto 3): grupos por decidir que aún tienen fichas sin fijar → el panel los fija en el servidor
  const toPin = all
    .filter((g) => g.members.some((m) => !m.dup_group_id && !(g.groupId && (m.dup_excluded || []).includes(g.groupId))))
    .map((g) => g.members.filter((m) => !(g.groupId && (m.dup_excluded || []).includes(g.groupId))).map((m) => m.id))
  return { groups, count: list.length, pages, totals: { pending: all.length, done: done.length }, toPin }
}

// V7-M5e — Datos para «Agrupar a duplicados»: los grupos ya encontrados (por decidir y resueltos) y las fichas sueltas
export function scopeOfSources(sources) {
  const s = new Set(sources)
  return s.has('post') && s.has('catalog') ? 'mixed' : s.has('catalog') ? 'catalog' : 'post'
}
export const SCOPE_LABEL = { mixed: 'Entre publicaciones y catálogo', post: 'Solo publicaciones', catalog: 'Solo catálogo' }
export async function loadGroupPicker(cand, client = supabase) {
  const light = await allLight(client)
  const images = await loadImageIndex(client)
  const groups = [...groupDuplicates(light, { state: 'pending', images }), ...groupDuplicates(light, { state: 'done', images })].map((g) => ({
    key: g.key,
    groupId: g.groupId,
    name: g.members[0]?.name || g.key,
    names: [...new Set(g.members.map((m) => m.name))].slice(0, 4),
    memberIds: g.members.map((m) => m.id),
    count: g.members.length,
    sources: g.sources,
    scope: scopeOfSources(g.sources),
    hasCand: g.members.some((m) => m.id === cand.id),
  }))
  const grouped = new Set(groups.flatMap((g) => g.memberIds))
  const singles = light.filter((r) => r.id !== cand.id && r.source_item_id !== cand.source_item_id && r.status !== 'discarded' && !grouped.has(r.id) && r.name)
  return { groups, singles }
}
// Orden por parecido con la ficha (para sugerir primero lo más probable)
export function rankByName(name, list, nameOf = (x) => x.name) {
  const t = new Set(nameTokens(name))
  const score = (x) => {
    const o = nameTokens(nameOf(x))
    return o.filter((w) => t.has(w)).length / Math.max(1, Math.min(o.length, t.size))
  }
  return [...list].map((x) => ({ x, s: score(x) })).sort((a, b) => b.s - a.s).map((e) => e.x)
}

// Ficha a la que apunta «Descartar por duplicado»: la confirmada del grupo, o la recomendada
export function keepTargetFor(group, candId) {
  const others = group.members.filter((m) => m.c.id !== candId && m.c.status !== 'discarded' && m.item?.id !== group.members.find((x) => x.c.id === candId)?.item?.id)
  return (others.find((m) => m.c.duplicate_resolved_at) || others.find((m) => m.c.id === group.recommended) || others[0])?.c.id || null
}

// Enlaces de una ficha (puntos 1, 6 y 7): su publicación, su Marketplace y los de las fichas descartadas como
// duplicado de ella (si se eligió el producto del catálogo, se toma «Ver publicación» de la publicación descartada).
export async function loadRelatedLinks(candIds, client = supabase) {
  const map = new Map()
  const ids = [...new Set((candIds || []).filter(Boolean))]
  if (!ids.length) return map
  const dups = []
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await client.from('meta_candidates').select('id,duplicate_of,source_item_id,source').in('duplicate_of', ids.slice(i, i + 100))
    if (error) throw error
    dups.push(...(data || []))
  }
  const itemIds = [...new Set(dups.map((d) => d.source_item_id))]
  const items = new Map()
  for (let i = 0; i < itemIds.length; i += 100) {
    const { data, error } = await client.from('meta_source_items').select('id,source,permalink,marketplace_url').in('id', itemIds.slice(i, i + 100))
    if (error) throw error
    ;(data || []).forEach((it) => items.set(it.id, it))
  }
  for (const d of dups) {
    const it = items.get(d.source_item_id)
    if (!it) continue
    const e = map.get(d.duplicate_of) || { posts: [], marketplace: [] }
    if (it.source === 'post' && it.permalink && !e.posts.includes(it.permalink)) e.posts.push(it.permalink)
    if (it.marketplace_url && !e.marketplace.includes(it.marketplace_url)) e.marketplace.push(it.marketplace_url)
    map.set(d.duplicate_of, e)
  }
  return map
}

export async function loadDuplicateTargets(ids, client = supabase) {
  const map = new Map()
  const list = [...new Set((ids || []).filter(Boolean))]
  for (let i = 0; i < list.length; i += 100) {
    const { data, error } = await client.from('meta_candidates').select('id,name,source').in('id', list.slice(i, i + 100))
    if (error) throw error
    ;(data || []).forEach((c) => map.set(c.id, c))
  }
  return map
}

const isFacebook = (u) => /^https?:\/\/([a-z0-9-]+\.)?facebook\.com(\/|$)/i.test(u || '')
// «Ver en Facebook»: la publicación propia; en el catálogo, el enlace puesto a mano (post_url), el de la publicación
// descartada como duplicado y, si no hay, el de la publicación con el mismo producto (autoPosts) — V7-M5c punto 4.
export function fichaLinks(item, related = null, autoPosts = []) {
  const links = []
  const seen = new Set()
  const add = (href, label) => {
    if (!href || seen.has(href)) return
    seen.add(href)
    links.push({ href, label })
  }
  const fb = []
  if (item?.source === 'post') fb.push(item.permalink)
  else fb.push(item?.post_url, ...(related?.posts || []), ...(autoPosts || []))
  fb.filter(Boolean)
    .filter((u, i, a) => a.indexOf(u) === i)
    .slice(0, 3)
    .forEach((u, i) => add(u, i ? `Ver en Facebook (${i + 1})` : 'Ver en Facebook'))
  add(item?.marketplace_url || related?.marketplace?.[0], 'Ver en Marketplace')
  if (item?.source === 'catalog' && /^https?:\/\//.test(item?.permalink || '') && !isFacebook(item.permalink)) add(item.permalink, 'Enlace del catálogo')
  return links
}

// Enlaces de un producto del catálogo (V7-M5, puntos 5 y 6). Probado por la propietaria: ni la ficha de
// «commerce/products» ni el enlace que trae el catálogo llevan a la publicación (abren el perfil). Meta no entrega
// por la API el enlace de Marketplace ni indica si un producto está publicado ahí: se agrega a mano.
export function catalogLinks(item) {
  const links = []
  if (item?.marketplace_url) links.push({ href: item.marketplace_url, label: 'Ver en Marketplace' })
  const url = item?.permalink || ''
  // El enlace del catálogo solo si NO es de Facebook (a Facebook siempre lleva al perfil, no a la publicación)
  if (/^https?:\/\//.test(url) && !/^https?:\/\/([a-z0-9-]+\.)?facebook\.com(\/|$)/i.test(url)) links.push({ href: url, label: 'Enlace del catálogo' })
  return links
}

// ---------------------------------------------------------------------------
// V7-M5 — Importación, galería de la página y espacio usado
// ---------------------------------------------------------------------------
export const MARKETPLACE_FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'yes', label: 'Con enlace de Marketplace' },
  { id: 'no', label: 'Sin enlace' },
]
export const GALLERY_PAGE_SIZE = 30

export async function selectedReadyIds(client = supabase) {
  const out = []
  for (let from = 0; from < 5000; from += 1000) {
    const { data, error } = await client.from('meta_candidates').select('id').eq('selected', true).eq('status', 'ready').order('id').range(from, from + 999)
    if (error) throw error
    out.push(...(data || []).map((r) => r.id))
    if (!data || data.length < 1000) break
  }
  return out
}

// Espacio usado en el Storage por las imágenes importadas desde Facebook (una vez por foto)
export async function storageUsage(client = supabase) {
  let bytes = 0
  let count = 0
  for (let from = 0; from < 100000; from += 1000) {
    const { data, error } = await client.from('meta_images').select('bytes').order('sha256').range(from, from + 999)
    if (error) throw error
    ;(data || []).forEach((r) => {
      bytes += r.bytes || 0
      count++
    })
    if (!data || data.length < 1000) break
  }
  return { bytes, count }
}
export const formatMB = (bytes) => `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`

export async function listGallery({ page = 1, pageSize = GALLERY_PAGE_SIZE } = {}, client = supabase) {
  const from = (Math.max(1, page) - 1) * pageSize
  const { data, error, count } = await client
    .from('meta_source_items')
    .select('id,external_id,message,created_time,media', { count: 'exact' })
    .eq('source', 'photo')
    .eq('status', 'active')
    .order('created_time', { ascending: false, nullsFirst: false })
    .order('id')
    .range(from, from + pageSize - 1)
  if (error) throw error
  return { rows: data || [], count: count ?? 0, pages: Math.max(1, Math.ceil((count ?? 0) / pageSize)) }
}

export async function galleryItemsByIds(ids, client = supabase) {
  if (!ids.length) return []
  const { data, error } = await client.from('meta_source_items').select('id,external_id,media').eq('source', 'photo').in('id', ids)
  if (error) throw error
  return data || []
}

// Repite «import» con las que faltan hasta terminar. onProgress({ done, total, ok, failed })
export async function runImportLoop({ ids, call, onProgress, shouldStop }) {
  const all = []
  let pending = [...ids]
  while (pending.length) {
    if (shouldStop?.()) break
    const r = await call({ action: 'import', ids: pending.slice(0, 50) })
    all.push(...r.results)
    pending = [...r.remaining, ...pending.slice(50)]
    onProgress?.({ done: all.length, total: ids.length, ok: all.filter((x) => x.ok).length, failed: all.filter((x) => !x.ok).length })
    if (!r.results.length) break
  }
  return { results: all, pending }
}

// «Actualizar fotos de los relacionados»: lotes de 10 hasta terminar
export async function runCatalogPhotosLoop({ call, onProgress, maxRounds = 500 }) {
  const total = { processed: 0, photos: 0, broken: 0, external: 0, onlyOne: 0, fields: {} }
  let after = null
  for (let i = 0; i < maxRounds; i++) {
    const r = await call({ action: 'catalog-photos', after })
    for (const k of ['processed', 'photos', 'broken', 'external', 'onlyOne']) total[k] += r[k] || 0
    for (const [f, n] of Object.entries(r.fields || {})) total.fields[f] = (total.fields[f] || 0) + n
    onProgress?.(total)
    if (r.done || !r.next) break
    after = r.next
  }
  return total
}
