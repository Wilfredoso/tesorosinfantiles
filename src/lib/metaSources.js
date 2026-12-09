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

export async function listSourceItems({ source, filter = 'all', q = '', page = 1, since = null, pageSize = ITEMS_PAGE_SIZE }, client = supabase) {
  let query = client
    .from('meta_source_items')
    .select('id,external_id,permalink,message,created_time,media,extra,status,first_seen,last_changed', { count: 'exact' })
    .eq('source', source)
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
