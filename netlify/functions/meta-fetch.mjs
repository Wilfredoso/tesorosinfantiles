// V7-M2 — POST /.netlify/functions/meta-fetch  (solo correos de ADMIN_EMAILS)
// Cuerpo JSON: { action: 'start', source: 'post' | 'catalog' }  → crea la lectura y lee el primer lote
//              { action: 'continue', runId }                    → lee el siguiente lote
//              { action: 'stop', runId }                        → la deja «detenida» (se puede continuar)
// Devuelve { run } con conteos; nunca tokens. No crea ni modifica productos de la tienda.
import { loadConfig } from '../lib/meta/config.mjs'
import { requireAdmin, HttpError } from '../lib/meta/auth.mjs'
import { createAdminClient, createRepo } from '../lib/meta/store.mjs'
import { createGraphClient } from '../lib/meta/graph.mjs'
import { startRun, continueRun, stopRun, publicRun } from '../lib/meta/fetch.mjs'
import { json, errorResponse } from '../lib/meta/http.mjs'

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
  try {
    const cfg = loadConfig()
    if (cfg.missing.length) return json(503, { error: 'config_missing', missing: cfg.missing })
    const repo = createRepo(createAdminClient(cfg))
    const user = await requireAdmin(req, { verifyJwt: repo.verifyJwt, adminEmails: cfg.adminEmails })
    const body = await req.json().catch(() => ({}))
    const graph = createGraphClient({ version: cfg.graphVersion, appId: cfg.appId, appSecret: cfg.appSecret })
    if (body.action === 'start') {
      const run = await startRun({ cfg, repo, user, source: body.source })
      return json(200, { run: publicRun(await continueRun({ cfg, repo, graph, runId: run.id })) })
    }
    if (typeof body.runId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.runId)) throw new HttpError(400, 'bad_request', 'Falta runId')
    if (body.action === 'continue') return json(200, { run: publicRun(await continueRun({ cfg, repo, graph, runId: body.runId })) })
    if (body.action === 'stop') return json(200, { run: publicRun(await stopRun({ repo, runId: body.runId })) })
    throw new HttpError(400, 'bad_request', 'Acción no válida')
  } catch (e) {
    return errorResponse('fetch', e)
  }
}
