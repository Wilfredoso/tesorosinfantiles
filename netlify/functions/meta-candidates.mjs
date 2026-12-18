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
// V7-M5 (importación):
//   { action: 'select', ids, selected }                          → marcar / desmarcar para importar (solo listas)
//   { action: 'select-query', source, reviewed, q, selected }    → todas las listas de un filtro
//   { action: 'marketplace', itemId, url }                       → enlace de Marketplace agregado a mano (o null)
// No crea ni modifica productos de la tienda.
import { loadConfig } from '../lib/meta/config.mjs'
import { requireAdmin, HttpError } from '../lib/meta/auth.mjs'
import { createAdminClient, createRepo } from '../lib/meta/store.mjs'
import { detectBatch, previewRules, saveRules, setOverrides, overrideByQuery } from '../lib/meta/candidates.mjs'
import { setStructures, confirmStructuresByQuery, saveCandidate, discardCandidates, createCandidate } from '../lib/meta/review.mjs'
import { setSelection, selectByQuery, setMarketplaceUrl, setPostUrl } from '../lib/meta/importer.mjs'
import { json, errorResponse } from '../lib/meta/http.mjs'
import { discardAsDuplicate, confirmDuplicate, restoreDuplicate, pinGroups, excludeFromGroup, includeInGroup, setDescriptionEmojis, joinGroup } from '../lib/meta/duplicates.mjs'
import { randomUUID } from 'node:crypto'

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
      case 'select':
        return json(200, await setSelection({ cfg, repo, ids: b.ids, selected: b.selected !== false }))
      case 'select-query':
        return json(200, await selectByQuery({ cfg, repo, source: b.source, reviewed: b.reviewed, q: b.q, selected: b.selected !== false }))
      case 'marketplace':
        return json(200, await setMarketplaceUrl({ cfg, repo, itemId: b.itemId, url: b.url }))
      case 'post-link': // V7-M5c
        return json(200, await setPostUrl({ cfg, repo, itemId: b.itemId, url: b.url }))
      // V7-M5b — posibles duplicados
      case 'duplicate-discard':
        return json(200, await discardAsDuplicate({ cfg, repo, user, id: b.id, of: b.of ?? null }))
      case 'duplicate-confirm':
        return json(200, await confirmDuplicate({ cfg, repo, user, id: b.id }))
      case 'duplicate-restore':
        return json(200, await restoreDuplicate({ cfg, repo, user, id: b.id }))
      // V7-M5d
      case 'dup-pin':
        return json(200, await pinGroups({ cfg, repo, groups: b.groups, newId: randomUUID }))
      case 'dup-exclude':
        return json(200, await excludeFromGroup({ cfg, repo, id: b.id, group: b.group }))
      case 'dup-include':
        return json(200, await includeInGroup({ cfg, repo, id: b.id, group: b.group }))
      case 'dup-join': // V7-M5e
        return json(200, await joinGroup({ cfg, repo, id: b.id, group: b.group ?? null, with: b.with || [], newId: randomUUID }))
      case 'candidate-emojis':
        return json(200, await setDescriptionEmojis({ cfg, repo, id: b.id, value: b.value }))
      default:
        throw new HttpError(400, 'bad_request', 'Acción no válida')
    }
  } catch (e) {
    return errorResponse('candidates', e)
  }
}
