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
    deleteSecrets: async (connectionId) => must(await db.from('meta_secrets').delete().eq('connection_id', connectionId)),
  }
}
