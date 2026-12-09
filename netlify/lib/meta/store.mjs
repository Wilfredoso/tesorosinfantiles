// V7-M1 — Acceso a la base para el módulo de Meta con la clave service role (SOLO servidor).
import { createClient } from '@supabase/supabase-js'

export function createAdminClient(cfg) {
  return createClient(cfg.supabaseUrl, cfg.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })
}

const must = ({ data, error }) => {
  if (error) throw new Error(`Supabase: ${error.code || ''} ${error.message || ''}`.trim())
  return data
}

export function createRepo(db) {
  return {
    verifyJwt: async (jwt) => {
      const { data, error } = await db.auth.getUser(jwt)
      return error || !data?.user ? null : { id: data.user.id, email: data.user.email }
    },
    getUserById: async (id) => {
      const { data, error } = await db.auth.admin.getUserById(id)
      return error || !data?.user ? null : { id: data.user.id, email: data.user.email }
    },
    deleteExpiredStates: async (nowIso) => must(await db.from('meta_oauth_states').delete().lt('expires_at', nowIso)),
    saveState: async ({ hash, userId, expiresAt }) => must(await db.from('meta_oauth_states').insert({ state_hash: hash, user_id: userId, expires_at: expiresAt })),
    consumeState: async (hash) => {
      const rows = must(await db.from('meta_oauth_states').delete().eq('state_hash', hash).select())
      return rows?.[0] || null
    },
    getConnection: async (pageId) => {
      let q = db.from('meta_connections').select('*')
      if (pageId) q = q.eq('page_id', pageId)
      const rows = must(await q.order('updated_at', { ascending: false }).limit(1))
      return rows?.[0] || null
    },
    upsertConnection: async (row) => must(await db.from('meta_connections').upsert(row, { onConflict: 'page_id' }).select().single()),
    updateConnection: async (id, patch) => must(await db.from('meta_connections').update(patch).eq('id', id).select().single()),
    saveSecrets: async (row) => must(await db.from('meta_secrets').upsert(row, { onConflict: 'connection_id' })),
    getSecrets: async (connectionId) => must(await db.from('meta_secrets').select('*').eq('connection_id', connectionId).maybeSingle()),
    // V7-M2: lecturas
    interruptRuns: async (connectionId, source, nowIso) =>
      must(await db.from('meta_runs').update({ status: 'partial', updated_at: nowIso, error: 'Interrumpida: se empezó una lectura nueva.' }).eq('connection_id', connectionId).eq('source', source).eq('status', 'running')),
    createRun: async (row) => must(await db.from('meta_runs').insert(row).select().single()),
    getRun: async (id) => must(await db.from('meta_runs').select('*').eq('id', id).maybeSingle()),
    updateRun: async (id, patch) => must(await db.from('meta_runs').update(patch).eq('id', id).select().single()),
    existingItems: async (connectionId, source, ids) => {
      const map = new Map()
      if (!ids.length) return map
      const rows = must(await db.from('meta_source_items').select('external_id,content_hash,first_seen,last_changed').eq('connection_id', connectionId).eq('source', source).in('external_id', ids))
      rows.forEach((r) => map.set(r.external_id, r))
      return map
    },
    upsertItems: async (rows) => must(await db.from('meta_source_items').upsert(rows, { onConflict: 'connection_id,source,external_id' })),
    markMissing: async (connectionId, source, runId) => {
      const rows = must(
        await db.from('meta_source_items').update({ status: 'missing' }).eq('connection_id', connectionId).eq('source', source).eq('status', 'active')
          .or(`last_run_id.is.null,last_run_id.neq.${runId}`).select('id'),
      )
      return rows?.length || 0
    },
    deleteSecrets: async (connectionId) => must(await db.from('meta_secrets').delete().eq('connection_id', connectionId)),
  }
}
