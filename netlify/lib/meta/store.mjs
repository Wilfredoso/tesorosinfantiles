// V7-M1 — Acceso a la base para el módulo de Meta con la clave service role (SOLO servidor).
import { createClient } from '@supabase/supabase-js'

export function createAdminClient(cfg) {
  return createClient(cfg.supabaseUrl, cfg.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })
}

// Listas largas de ids se parten para no exceder el largo de URL de PostgREST
const BUCKET = 'product-images' // el mismo bucket que usa el formulario de Productos
const chunks = (arr, n = 100) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n))
const termKey = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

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
    // V7-M3: detección y reglas del catálogo
    resetDetection: async (connectionId, source, ids = null) => {
      if (!ids) return must(await db.from('meta_source_items').update({ detected_hash: null }).eq('connection_id', connectionId).eq('source', source))
      for (const part of chunks(ids)) must(await db.from('meta_source_items').update({ detected_hash: null }).eq('connection_id', connectionId).in('id', part))
    },
    itemsNeedingDetection: async (connectionId, source, limit, version = 1) =>
      must(
        await db.from('meta_source_items').select('id,source,external_id,message,media,extra,content_hash,relevance_override,structure_override,status')
          .eq('connection_id', connectionId).eq('source', source).or(`needs_detection.eq.true,detected_version.lt.${Number(version)}`).order('external_id').limit(limit),
      ),
    countNeedingDetection: async (connectionId, source, version = 1) => {
      const { count, error } = await db.from('meta_source_items').select('id', { count: 'exact', head: true }).eq('connection_id', connectionId).eq('source', source).or(`needs_detection.eq.true,detected_version.lt.${Number(version)}`)
      if (error) throw new Error(`Supabase: ${error.code || ''} ${error.message || ''}`.trim())
      return count || 0
    },
    reviewedFingerprints: async (itemIds) => {
      const set = new Set()
      for (const part of chunks(itemIds)) {
        const rows = must(await db.from('meta_candidates').select('source_item_id,fingerprint').in('source_item_id', part).not('reviewed_at', 'is', null))
        rows.forEach((r) => set.add(`${r.source_item_id}:${r.fingerprint}`))
      }
      return set
    },
    deleteAutoCandidates: async (itemIds) => {
      for (const part of chunks(itemIds)) must(await db.from('meta_candidates').delete().in('source_item_id', part).is('reviewed_at', null).neq('status', 'imported'))
    },
    insertCandidates: async (rows, { returning = false } = {}) => {
      const out = []
      for (const part of chunks(rows, 200)) {
        const q = db.from('meta_candidates').insert(part)
        if (returning) out.push(...must(await q.select()))
        else must(await q)
      }
      return out
    },
    // V7-M4: revisión
    getStructures: async (ids, connectionId) => {
      const map = new Map()
      for (const part of chunks(ids)) {
        const rows = must(await db.from('meta_source_items').select('id,structure_override').eq('connection_id', connectionId).eq('source', 'post').in('id', part))
        rows.forEach((r) => map.set(r.id, { value: r.structure_override }))
      }
      return map
    },
    setStructure: async (ids, value, email, at) => {
      for (const part of chunks(ids)) must(await db.from('meta_source_items').update({ structure_override: value, structure_confirmed_by: email, structure_confirmed_at: at }).in('id', part))
    },
    findUnconfirmedPosts: async (connectionId, { detected, q }, cap) => {
      const out = []
      for (let from = 0; from < cap; from += 1000) {
        let query = db.from('meta_source_items').select('id,candidate_count').eq('connection_id', connectionId).eq('source', 'post').is('structure_override', null).not('candidate_count', 'is', null)
        if (detected === '0') query = query.eq('candidate_count', 0)
        else if (detected === '1') query = query.eq('candidate_count', 1)
        else if (detected === 'many') query = query.gt('candidate_count', 1)
        if (q.trim()) query = query.ilike('message', `%${q.trim().replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`)
        const rows = must(await query.order('id').range(from, Math.min(from + 999, cap - 1)))
        out.push(...rows)
        if (rows.length < 1000) break
      }
      return out
    },
    getCandidate: async (id) => must(await db.from('meta_candidates').select('*').eq('id', id).maybeSingle()),
    getCandidates: async (ids) => {
      const out = []
      for (const part of chunks(ids)) out.push(...must(await db.from('meta_candidates').select('*').in('id', part)))
      return out
    },
    updateCandidate: async (id, patch) => must(await db.from('meta_candidates').update(patch).eq('id', id).select().single()),
    getSourceItem: async (id) => must(await db.from('meta_source_items').select('id,connection_id,source,external_id,media,content_hash,permalink,marketplace_url,structure_override,relevance,relevance_override').eq('id', id).maybeSingle()),
    // V7-M5b
    activeCandidateCount: async (itemId) => {
      const { count, error } = await db.from('meta_candidates').select('id', { count: 'exact', head: true }).eq('source_item_id', itemId).or('status.neq.discarded,discard_reason.eq.duplicate')
      if (error) throw new Error(error.message)
      return count || 0
    },
    maxOrdinal: async (itemId) => {
      const rows = must(await db.from('meta_candidates').select('ordinal').eq('source_item_id', itemId).order('ordinal', { ascending: false }).limit(1))
      return rows?.[0]?.ordinal || 0
    },
    categoryIds: async () => must(await db.from('categories').select('id')).map((r) => r.id),
    categoriesList: async () => must(await db.from('categories').select('id,name')),
    // V7-M5: importación
    getGalleryItems: async (ids) => {
      const out = []
      for (const part of chunks(ids)) out.push(...must(await db.from('meta_source_items').select('id,external_id,media').eq('source', 'photo').in('id', part)))
      return out
    },
    getMediaImage: async (itemId, mediaId) => {
      const link = must(await db.from('meta_media_images').select('sha256').eq('source_item_id', itemId).eq('media_id', mediaId).maybeSingle())
      if (!link) return null
      return must(await db.from('meta_images').select('*').eq('sha256', link.sha256).maybeSingle())
    },
    // V7-M5e: ¿sigue el archivo en el Storage? (al volver a importar un producto eliminado)
    storageHas: async (path) => {
      const i = path.lastIndexOf('/')
      const { data, error } = await db.storage.from(BUCKET).list(path.slice(0, i), { search: path.slice(i + 1), limit: 10 })
      if (error) return true // ante la duda, no se vuelve a subir
      return (data || []).some((f) => f.name === path.slice(i + 1))
    },
    reuploadImage: async (path, buf, mime) => {
      const { error } = await db.storage.from(BUCKET).upload(path, buf, { contentType: mime, upsert: true, cacheControl: '31536000' })
      if (error) throw new Error(`Storage: ${error.message}`)
    },
    getImage: async (sha) => must(await db.from('meta_images').select('*').eq('sha256', sha).maybeSingle()),
    // true = subido; false = ya hay un archivo con ese nombre (V7-M5b: el nombre es el del producto, se prueba otro)
    uploadImage: async (path, buf, mime) => {
      const { error } = await db.storage.from(BUCKET).upload(path, buf, { contentType: mime, upsert: false, cacheControl: '31536000' })
      if (!error) return true
      if (/exist|duplicate|409/i.test(`${error.message} ${error.statusCode || ''}`)) return false
      throw new Error(`Storage: ${error.message}`)
    },
    publicUrl: (path) => db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl,
    insertImage: async (row) => {
      must(await db.from('meta_images').upsert(row, { onConflict: 'sha256', ignoreDuplicates: true }))
      return must(await db.from('meta_images').select('*').eq('sha256', row.sha256).single())
    },
    linkMediaImage: async (itemId, mediaId, sha) => must(await db.from('meta_media_images').upsert({ source_item_id: itemId, media_id: mediaId, sha256: sha }, { onConflict: 'source_item_id,media_id' })),
    importCandidate: async (candidateId, images, email, descriptionPlain = null) => {
      const { data, error } = await db.rpc('meta_import_candidate', { p_candidate_id: candidateId, p_images: images, p_user: email, p_description_plain: descriptionPlain })
      if (error) throw new Error(error.message || 'import')
      return data
    },
    relevantCatalogItems: async (connectionId, after, limit) => {
      let q = db.from('meta_source_items').select('id,external_id,media,extra').eq('connection_id', connectionId).eq('source', 'catalog').eq('relevance', 'relevant')
      if (after) q = q.gt('id', after)
      return must(await q.order('id').limit(limit))
    },
    updateItemPhotos: async (id, patch, changed) => must(await db.from('meta_source_items').update({ ...patch, ...(changed ? { detected_hash: null } : {}) }).eq('id', id)),
    setSelected: async (ids, selected, at) => {
      let n = 0
      for (const part of chunks(ids)) {
        let q = db.from('meta_candidates').update({ selected, selected_at: at }).in('id', part)
        if (selected) q = q.eq('status', 'ready') // solo las listas se pueden seleccionar
        n += must(await q.select('id')).length
      }
      return n
    },
    findReadyCandidateIds: async ({ source, reviewed, q }, cap) => {
      const out = []
      for (let from = 0; from < cap; from += 1000) {
        let query = db.from('meta_candidates').select('id').eq('status', 'ready')
        if (source !== 'all') query = query.eq('source', source)
        if (reviewed === 'yes') query = query.not('reviewed_at', 'is', null)
        else if (reviewed === 'no') query = query.is('reviewed_at', null)
        if (q.trim()) query = query.ilike('name', `%${q.trim().replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`)
        const rows = must(await query.order('id').range(from, Math.min(from + 999, cap - 1)))
        out.push(...rows.map((r) => r.id))
        if (rows.length < 1000) break
      }
      return out
    },
    setMarketplaceUrl: async (itemId, url) => must(await db.from('meta_source_items').update({ marketplace_url: url }).eq('id', itemId)),
    // V7-M5d — grupos de duplicados fijos
    candidatesDupInfo: async (ids) => {
      const out = []
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error } = await db.from('meta_candidates').select('id,connection_id,source_item_id,dup_group_id,dup_excluded').in('id', ids.slice(i, i + 100))
        if (error) throw new Error(error.message)
        out.push(...(data || []))
      }
      return out
    },
    setDupGroup: async (ids, groupId) => must(await db.from('meta_candidates').update({ dup_group_id: groupId }).in('id', ids)),
    setPostUrl: async (itemId, url) => must(await db.from('meta_source_items').update({ post_url: url }).eq('id', itemId)), // V7-M5c
    galleryRefsExist: async (ids) => {
      const set = new Set()
      for (const part of chunks(ids)) must(await db.from('meta_source_items').select('id').eq('source', 'photo').in('id', part)).forEach((r) => set.add(r.id))
      return set
    },
    setDetection: async (rows) => must(await db.rpc('meta_set_item_detection', { p_rows: rows })),
    getRules: async () => {
      const rows = must(await db.from('meta_keyword_rules').select('kind,term').order('term'))
      return { include: rows.filter((r) => r.kind === 'include').map((r) => r.term), exclude: rows.filter((r) => r.kind === 'exclude').map((r) => r.term) }
    },
    replaceRules: async (rules, email) => {
      must(await db.from('meta_keyword_rules').delete().not('id', 'is', null))
      const rows = ['include', 'exclude'].flatMap((kind) => rules[kind].map((term) => ({ kind, term, term_key: termKey(term), created_by: email })))
      if (rows.length) must(await db.from('meta_keyword_rules').insert(rows))
    },
    allCatalogItems: async (connectionId) => {
      const out = []
      for (let from = 0; from < 20000; from += 1000) {
        const rows = must(await db.from('meta_source_items').select('id,message,extra,relevance_override').eq('connection_id', connectionId).eq('source', 'catalog').order('id').range(from, from + 999))
        out.push(...rows)
        if (rows.length < 1000) break
      }
      return out
    },
    getOverrides: async (ids, connectionId) => {
      const map = new Map()
      for (const part of chunks(ids)) {
        const rows = must(await db.from('meta_source_items').select('id,relevance_override').eq('connection_id', connectionId).eq('source', 'catalog').in('id', part))
        rows.forEach((r) => map.set(r.id, r.relevance_override))
      }
      return map
    },
    setOverride: async (ids, value) => {
      for (const part of chunks(ids)) must(await db.from('meta_source_items').update({ relevance_override: value }).in('id', part))
    },
    findCatalogItemIds: async (connectionId, { relevance, q }, cap) => {
      const out = []
      for (let from = 0; from < cap; from += 1000) {
        let query = db.from('meta_source_items').select('id').eq('connection_id', connectionId).eq('source', 'catalog')
        if (relevance !== 'all') query = query.eq('relevance', relevance)
        if (q.trim()) query = query.ilike('message', `%${q.trim().replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`)
        const rows = must(await query.order('id').range(from, Math.min(from + 999, cap - 1)))
        out.push(...rows.map((r) => r.id))
        if (rows.length < 1000) break
      }
      return out
    },
    deleteSecrets: async (connectionId) => must(await db.from('meta_secrets').delete().eq('connection_id', connectionId)),
  }
}
