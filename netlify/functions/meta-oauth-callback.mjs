// V7-M1 — GET /.netlify/functions/meta-oauth-callback?code&state  (Redirect URI registrada en Meta)
// Valida el state de un solo uso, cambia el code por tokens SOLO aquí (con el App Secret), cifra el
// token de la página y vuelve al panel con /admin/facebook?meta=<resultado>. Nunca devuelve tokens.
import { loadConfig } from '../lib/meta/config.mjs'
import { createAdminClient, createRepo } from '../lib/meta/store.mjs'
import { createGraphClient } from '../lib/meta/graph.mjs'
import { completeOAuth } from '../lib/meta/service.mjs'
import { redirect, logError } from '../lib/meta/http.mjs'

export default async (req) => {
  const cfg = loadConfig()
  const back = (reason) => redirect(`${cfg.siteUrl}/admin/facebook?meta=${encodeURIComponent(reason)}`)
  if (req.method !== 'GET') return back('invalid_request')
  try {
    if (cfg.missing.length) return back('config_missing')
    const repo = createRepo(createAdminClient(cfg))
    const graph = createGraphClient({ version: cfg.graphVersion, appId: cfg.appId, appSecret: cfg.appSecret })
    const result = await completeOAuth({ cfg, params: new URL(req.url).searchParams, repo, graph })
    if (result.detail) logError('oauth-callback', { name: 'MetaGraphError', message: result.detail })
    return back(result.reason)
  } catch (e) {
    logError('oauth-callback', e)
    return back('internal')
  }
}
