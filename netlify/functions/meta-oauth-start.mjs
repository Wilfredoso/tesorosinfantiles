// V7-M1 — POST /.netlify/functions/meta-oauth-start
// Requiere «Authorization: Bearer <JWT de Supabase>» de un correo de ADMIN_EMAILS.
// Devuelve { url } del diálogo de Facebook Login for Business; el navegador navega a esa URL.
import { loadConfig } from '../lib/meta/config.mjs'
import { requireAdmin } from '../lib/meta/auth.mjs'
import { createAdminClient, createRepo } from '../lib/meta/store.mjs'
import { startOAuth } from '../lib/meta/service.mjs'
import { json, errorResponse } from '../lib/meta/http.mjs'

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
  try {
    const cfg = loadConfig()
    if (cfg.missing.length) return json(503, { error: 'config_missing', missing: cfg.missing })
    const repo = createRepo(createAdminClient(cfg))
    const user = await requireAdmin(req, { verifyJwt: repo.verifyJwt, adminEmails: cfg.adminEmails })
    return json(200, await startOAuth({ cfg, user, repo }))
  } catch (e) {
    return errorResponse('oauth-start', e)
  }
}
