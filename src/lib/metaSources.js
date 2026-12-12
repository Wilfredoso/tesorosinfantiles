// V7-M2 — Lectura (solo lectura, con la sesión del administrador y RLS) de lo que se trajo de Meta.
import { supabase } from './supabase.js'

export const ITEMS_PAGE_SIZE = 20
// = DETECTOR_VERSION de netlify/lib/meta/detect.mjs (lo detectado con una versión anterior cuenta como pendiente)
export const DETECTOR_VERSION = 3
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

export async function listSourceItems({ source, filter = 'all', q = '', page = 1, since = null, relevance = null, detected = 'any', confirmed = 'all', marketplace = 'all', pageSize = ITEMS_PAGE_SIZE }, client = supabase) {
  let query = client
    .from('meta_source_items')
    .select('id,external_id,permalink,message,created_time,media,extra,status,first_seen,last_changed,candidate_count,relevance,relevance_reason,relevance_override,structure_override,structure_confirmed_by,structure_confirmed_at,marketplace_url', { count: 'exact' })
    .eq('source', source)
  // V7-M3: catálogo por relevancia; publicaciones por cantidad de productos detectados
  if (relevance && relevance !== 'all') query = query.eq('relevance', relevance)
  if (detected === '0') query = query.eq('candidate_count', 0)
  else if (detected === '1') query = query.eq('candidate_count', 1)
  else if (detected === 'many') query = query.gt('candidate_count', 1)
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

export const DETECTED_FILTERS = [
  { id: 'any', label: 'Todas' },
  { id: 'many', label: 'Varios productos' },
  { id: '1', label: 'Un producto' },
  { id: '0', label: 'Sin productos' },
]

export async function candidatesFor(itemIds, client = supabase) {
  const map = new Map()
  if (!itemIds.length) return map
  const { data, error } = await client
    .from('meta_candidates')
    .select('id,source_item_id,source,ordinal,kind,name,description,price,age_groups,width_cm,length_cm,category_hint,category_id,stock,condition,condition_detail,variant,photo_ids,suggested_photo_ids,issues,status,reviewed_at,reviewed_by,origin')
    .in('source_item_id', itemIds)
    .order('ordinal', { ascending: true })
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
    headCount(items().eq('candidate_count', 0)),
    headCount(items().gt('candidate_count', 1)),
    source === 'post' ? headCount(items().is('structure_override', null).not('candidate_count', 'is', null)) : 0,
  ])
  return { pending, candidates, ready, incomplete, ambiguous, none, many, unconfirmed }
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
  let query = client
    .from('meta_candidates')
    .select('id,source_item_id,source,ordinal,kind,name,description,price,age_groups,width_cm,length_cm,category_hint,category_id,stock,condition,condition_detail,variant,photo_ids,suggested_photo_ids,issues,status,reviewed_at,reviewed_by,origin,created_at,selected,product_id,imported_at,import_error', { count: 'exact' })
    .eq('status', status)
  if (source !== 'all') query = query.eq('source', source)
  if (reviewed === 'yes') query = query.not('reviewed_at', 'is', null)
  else if (reviewed === 'no') query = query.is('reviewed_at', null)
  if (q.trim()) query = query.ilike('name', likePattern(q))
  const from = (Math.max(1, page) - 1) * pageSize
  const { data, error, count } = await query.order('created_at', { ascending: false }).order('ordinal', { ascending: true }).order('id').range(from, from + pageSize - 1)
  if (error) throw error
  const rows = data || []
  // Publicación o producto del catálogo de cada ficha (texto, fotos y enlace)
  const ids = [...new Set(rows.map((r) => r.source_item_id))]
  const items = new Map()
  if (ids.length) {
    const { data: its, error: e2 } = await client.from('meta_source_items').select('id,source,external_id,message,permalink,media,extra,created_time').in('id', ids)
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

// Posibles duplicados: mismo nombre en otra ficha (de otra publicación o del catálogo) o en un producto de la tienda
export async function loadDuplicateIndex(client = supabase) {
  const index = new Map() // nameKey → { candidates: [{ id, source_item_id, source }], products: [name] }
  const add = (k, field, v) => {
    if (!k || k.length < 4) return
    const e = index.get(k) || { candidates: [], products: [] }
    e[field].push(v)
    index.set(k, e)
  }
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await client.from('meta_candidates').select('id,name,source_item_id,source,status').neq('status', 'discarded').order('id').range(from, from + 999)
    if (error) throw error
    ;(data || []).forEach((c) => add(nameKey(c.name), 'candidates', c))
    if (!data || data.length < 1000) break
  }
  const { data: prods, error: e2 } = await client.from('products').select('id,name')
  if (e2) throw e2
  ;(prods || []).forEach((p) => add(nameKey(p.name), 'products', p.name))
  return index
}

export function duplicateInfo(index, cand) {
  const e = index?.get(nameKey(cand?.name))
  if (!e) return null
  const others = e.candidates.filter((c) => c.id !== cand.id && c.source_item_id !== cand.source_item_id)
  if (!others.length && !e.products.length) return null
  return { otherCandidates: others.length, inStore: e.products.length > 0 }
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
