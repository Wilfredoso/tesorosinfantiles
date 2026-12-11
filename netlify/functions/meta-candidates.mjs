// V7-M3 — POST /.netlify/functions/meta-candidates  (solo correos de ADMIN_EMAILS)
// Cuerpo JSON:
//   { action: 'detect', source: 'post' | 'catalog', force? }   → detecta productos (lotes de 300; repetir mientras hasMore)
//   { action: 'rules-preview', rules: { include[], exclude[] } } → conteos del catálogo con esas reglas (no guarda)
//   { action: 'rules-save', rules }                              → guarda y marca el catálogo para reclasificar
//   { action: 'override', items: [{ id, value: 'keep'|'discard'|null }] }
//   { action: 'override-query', relevance, q, value }           → mismo, para todo lo que muestra un filtro
// V7-M4 (revisión):
//   { action: 'structure', items: [{ id, value: 'multi'|'single'|'none'|null }] } → confirmar estructura (con Deshacer)
//   { action: 'structure-confirm-query', detected, q }           → «confirmar como están» las no confirmadas del filtro
//   { action: 'candidate-save', id, fields }                     → guardar la ficha revisada (reglas del formulario de Productos)
//   { action: 'candidate-discard', ids, discarded }              → descartar / restaurar
//   { action: 'candidate-create', sourceItemId }                 → agregar un producto a mano a una publicación
// No crea ni modifica productos de la tienda.
import { loadConfig } from '../lib/meta/config.mjs'
import { requireAdmin, HttpError } from '../lib/meta/auth.mjs'
import { createAdminClient, createRepo } from '../lib/meta/store.mjs'
import { detectBatch, previewRules, saveRules, setOverrides, overrideByQuery } from '../lib/meta/candidates.mjs'
import { setStructures, confirmStructuresByQuery, saveCandidate, discardCandidates, createCandidate } from '../lib/meta/review.mjs'
import { json, errorResponse } from '../lib/meta/http.mjs'

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
  try {
    const cfg = loadConfig()
    if (cfg.missing.length) return json(503, { error: 'config_missing', missing: cfg.missing })
    const repo = createRepo(createAdminClient(cfg))
    const user = await requireAdmin(req, { verifyJwt: repo.verifyJwt, adminEmails: cfg.adminEmails })
    const b = await req.json().catch(() => ({}))
    switch (b.action) {
      case 'detect':
        return json(200, await detectBatch({ cfg, repo, source: b.source, force: b.force === true }))
      case 'rules-preview':
        return json(200, await previewRules({ cfg, repo, rules: b.rules }))
      case 'rules-save':
        return json(200, await saveRules({ cfg, repo, user, rules: b.rules }))
      case 'override':
        return json(200, await setOverrides({ cfg, repo, items: b.items }))
      case 'override-query':
        return json(200, await overrideByQuery({ cfg, repo, relevance: b.relevance, q: b.q, value: b.value ?? null }))
      case 'structure':
        return json(200, await setStructures({ cfg, repo, user, items: b.items }))
      case 'structure-confirm-query':
        return json(200, await confirmStructuresByQuery({ cfg, repo, user, detected: b.detected, q: b.q }))
      case 'candidate-save':
        return json(200, { candidate: await saveCandidate({ cfg, repo, user, id: b.id, fields: b.fields }) })
      case 'candidate-discard':
        return json(200, await discardCandidates({ cfg, repo, user, ids: b.ids, discarded: b.discarded !== false }))
      case 'candidate-create':
        return json(200, { candidate: await createCandidate({ cfg, repo, user, sourceItemId: b.sourceItemId }) })
      default:
        throw new HttpError(400, 'bad_request', 'Acción no válida')
    }
  } catch (e) {
    return errorResponse('candidates', e)
  }
}
