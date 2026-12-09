// V7-M2 — Lectura (solo lectura, con la sesión del administrador y RLS) de lo que se trajo de Meta.
import { supabase } from './supabase.js'

export const ITEMS_PAGE_SIZE = 20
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

export async function listSourceItems({ source, filter = 'all', q = '', page = 1, since = null, relevance = null, detected = 'any', pageSize = ITEMS_PAGE_SIZE }, client = supabase) {
  let query = client
    .from('meta_source_items')
    .select('id,external_id,permalink,message,created_time,media,extra,status,first_seen,last_changed,candidate_count,relevance,relevance_reason,relevance_override', { count: 'exact' })
    .eq('source', source)
  // V7-M3: catálogo por relevancia; publicaciones por cantidad de productos detectados
  if (relevance && relevance !== 'all') query = query.eq('relevance', relevance)
  if (detected === '0') query = query.eq('candidate_count', 0)
  else if (detected === '1') query = query.eq('candidate_count', 1)
  else if (detected === 'many') query = query.gt('candidate_count', 1)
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
  ambiguous: { label: 'Ambigua', cls: 'bg-coral-100 text-coral-700' },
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
    .select('id,source_item_id,ordinal,kind,name,description,price,age_groups,width_cm,length_cm,category_hint,condition,variant,photo_ids,suggested_photo_ids,issues,status')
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
  const [pending, candidates, ready, incomplete, ambiguous, none, many] = await Promise.all([
    headCount(items().eq('needs_detection', true)),
    headCount(cands()),
    headCount(cands().eq('status', 'ready')),
    headCount(cands().eq('status', 'incomplete')),
    headCount(cands().eq('status', 'ambiguous')),
    headCount(items().eq('candidate_count', 0)),
    headCount(items().gt('candidate_count', 1)),
  ])
  return { pending, candidates, ready, incomplete, ambiguous, none, many }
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
