// V7-M1 — Estado y desconexión de Meta (solo correos de ADMIN_EMAILS).
//   GET    /.netlify/functions/meta-connection           → estado (sin tokens)
//   GET    /.netlify/functions/meta-connection?check=1   → además verifica los tokens contra Meta
//   DELETE /.netlify/functions/meta-connection           → desconectar (retira permisos y borra tokens)
import { loadConfig } from '../lib/meta/config.mjs'
import { requireAdmin } from '../lib/meta/auth.mjs'
import { createAdminClient, createRepo } from '../lib/meta/store.mjs'
import { createGraphClient } from '../lib/meta/graph.mjs'
import { connectionStatus, disconnect } from '../lib/meta/service.mjs'
import { json, errorResponse } from '../lib/meta/http.mjs'

export default async (req) => {
  if (req.method !== 'GET' && req.method !== 'DELETE') return json(405, { error: 'method_not_allowed' })
  try {
    const cfg = loadConfig()
    // Sin service role no se puede ni verificar la sesión: se informa qué falta (solo nombres)
    if (!cfg.serviceRoleKey || !cfg.supabaseUrl) return json(200, { configured: false, missing: cfg.missing, connection: null })
    const repo = createRepo(createAdminClient(cfg))
    await requireAdmin(req, { verifyJwt: repo.verifyJwt, adminEmails: cfg.adminEmails })
    const graph = createGraphClient({ version: cfg.graphVersion, appId: cfg.appId, appSecret: cfg.appSecret })
    if (req.method === 'DELETE') return json(200, await disconnect({ cfg, repo, graph }))
    const check = new URL(req.url).searchParams.get('check') === '1'
    return json(200, await connectionStatus({ cfg, repo, graph, check }))
  } catch (e) {
    return errorResponse('connection', e)
  }
}
