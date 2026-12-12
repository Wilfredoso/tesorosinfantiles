// V7-M5 — POST /.netlify/functions/meta-import  (solo correos de ADMIN_EMAILS)
// Cuerpo JSON:
//   { action: 'import', ids: [...] }        → importa fichas listas como productos BORRADOR (inactivos); copia al
//                                            Storage solo sus imágenes elegidas. ~4,5 s por llamada; devuelve
//                                            { results, remaining } y el panel repite con «remaining».
//   { action: 'catalog-photos', after? }    → vuelve a pedir todas las fotos de los productos RELACIONADOS del
//                                            catálogo y quita las rotas (no copia nada al Storage).
import { loadConfig } from '../lib/meta/config.mjs'
import { requireAdmin, HttpError } from '../lib/meta/auth.mjs'
import { createAdminClient, createRepo } from '../lib/meta/store.mjs'
import { createGraphClient } from '../lib/meta/graph.mjs'
import { importCandidates, refreshCatalogPhotos } from '../lib/meta/importer.mjs'
import { json, errorResponse } from '../lib/meta/http.mjs'

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
  try {
    const cfg = loadConfig()
    if (cfg.missing.length) return json(503, { error: 'config_missing', missing: cfg.missing })
    const repo = createRepo(createAdminClient(cfg))
    const user = await requireAdmin(req, { verifyJwt: repo.verifyJwt, adminEmails: cfg.adminEmails })
    const b = await req.json().catch(() => ({}))
    const graph = createGraphClient({ version: cfg.graphVersion, appId: cfg.appId, appSecret: cfg.appSecret })
    if (b.action === 'import') return json(200, await importCandidates({ cfg, repo, graph, user, ids: b.ids }))
    if (b.action === 'catalog-photos') return json(200, await refreshCatalogPhotos({ cfg, repo, graph, after: typeof b.after === 'string' ? b.after : null }))
    throw new HttpError(400, 'bad_request', 'Acción no válida')
  } catch (e) {
    return errorResponse('import', e)
  }
}
