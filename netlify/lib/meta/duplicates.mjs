// V7-M5b — Posibles duplicados (punto 1): «Descartar por duplicado», «Confirmar para importar» y «Restaurar».
// Los grupos se arman en el panel (mismo nombre normalizado en fichas de distintas publicaciones o del catálogo);
// aquí solo se aplican las decisiones, ficha por ficha, con las mismas reglas de la revisión.
import { HttpError } from './auth.mjs'
import { restoredStatus, structureFromCount } from './review.mjs'

const iso = (ms) => new Date(ms).toISOString()
const isUuid = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

async function activeConnection(repo, cfg) {
  const c = await repo.getConnection(cfg.pageId)
  if (!c || c.status === 'disconnected') throw new HttpError(409, 'not_connected', 'Primero conecta la página en la pestaña Conexión')
  return c
}

async function ownCandidate(repo, c, id) {
  if (!isUuid(id)) throw new HttpError(400, 'bad_request', 'Ficha no válida')
  const cand = await repo.getCandidate(id)
  if (!cand || (cand.connection_id && cand.connection_id !== c.id)) throw new HttpError(404, 'not_found', 'La ficha ya no existe')
  return cand
}

// La ficha pasa a «Descartados por duplicado» de su pestaña (Publicaciones o Catálogo). «of» = la ficha que se queda.
export async function discardAsDuplicate({ cfg, repo, user, id, of = null, now = Date.now() }) {
  const c = await activeConnection(repo, cfg)
  const cand = await ownCandidate(repo, c, id)
  if (cand.status === 'imported' && cand.product_id) throw new HttpError(409, 'imported', 'Ya se importó: si sobra, elimínalo en Productos')
  let keep = null
  if (of !== null && of !== undefined) {
    keep = await ownCandidate(repo, c, of)
    if (keep.id === cand.id || keep.source_item_id === cand.source_item_id) throw new HttpError(400, 'bad_request', 'Elige una ficha de otra publicación o del catálogo')
    if (keep.status === 'discarded') throw new HttpError(409, 'conflict', 'La ficha que se queda también está descartada')
  }
  const candidate = await repo.updateCandidate(cand.id, {
    status: 'discarded',
    selected: false,
    discard_reason: 'duplicate',
    duplicate_of: keep?.id ?? null,
    duplicate_resolved_at: iso(now),
    duplicate_resolved_by: user.email,
    reviewed_at: cand.reviewed_at || iso(now),
    reviewed_by: cand.reviewed_by || user.email,
    updated_at: iso(now),
  })
  return { candidate, keep: keep ? { id: keep.id, source: keep.source, name: keep.name } : null }
}

// «Confirmar para importar»: la ficha se queda (deja de figurar como posible duplicado) y su publicación queda
// confirmada (Un producto / Varios productos) o su producto del catálogo queda en «Relacionados».
export async function confirmDuplicate({ cfg, repo, user, id, now = Date.now() }) {
  const c = await activeConnection(repo, cfg)
  const cand = await ownCandidate(repo, c, id)
  const back = cand.status === 'discarded' ? restoredStatus(cand) : {}
  const candidate = await repo.updateCandidate(cand.id, {
    ...back,
    discard_reason: null,
    duplicate_of: null,
    duplicate_resolved_at: iso(now),
    duplicate_resolved_by: user.email,
    reviewed_at: cand.reviewed_at || iso(now), // para que «Volver a detectar» la conserve
    reviewed_by: cand.reviewed_by || user.email,
    updated_at: iso(now),
  })
  const item = await repo.getSourceItem(cand.source_item_id)
  let structure = null
  let kept = false
  if (item?.source === 'post' && !item.structure_override) {
    structure = structureFromCount(await repo.activeCandidateCount(item.id))
    // Sin volver a detectar: se confirma lo que ya está (las fichas revisadas no cambian)
    await repo.setStructure([item.id], structure, user.email, iso(now))
  } else if (item?.source === 'catalog' && item.relevance_override !== 'keep') {
    await repo.setOverride([item.id], 'keep') // «Mantener»: queda en Relacionados aunque cambien las reglas
    kept = true
  }
  return { candidate, structure, kept }
}

// Deshace «Descartar por duplicado»
export async function restoreDuplicate({ cfg, repo, user, id, now = Date.now() }) {
  const c = await activeConnection(repo, cfg)
  const cand = await ownCandidate(repo, c, id)
  if (cand.status !== 'discarded') return { candidate: cand }
  const candidate = await repo.updateCandidate(cand.id, {
    ...restoredStatus(cand),
    discard_reason: null,
    duplicate_of: null,
    duplicate_resolved_at: null,
    duplicate_resolved_by: null,
    reviewed_by: cand.reviewed_by || user.email,
    updated_at: iso(now),
  })
  return { candidate }
}

// ---------------------------------------------------------------------------
// V7-M5d — Grupos fijos (punto 3) y «No pertenece a este grupo» (punto 2)
// El panel arma los grupos por nombre; al mostrarlos en «Posibles duplicados» pide fijarlos («dup-pin»).
// Desde ahí, una ficha sigue en su grupo aunque cambie todo su nombre, hasta que se la saque a mano.
// ---------------------------------------------------------------------------
const MAX_GROUPS = 300
const MAX_GROUP_SIZE = 60

export async function pinGroups({ cfg, repo, groups, newId }) {
  const c = await activeConnection(repo, cfg)
  if (!Array.isArray(groups) || groups.length > MAX_GROUPS) throw new HttpError(400, 'bad_request', 'Grupos no válidos')
  let pinned = 0
  const result = []
  for (const g of groups) {
    const ids = [...new Set((Array.isArray(g) ? g : []).filter(isUuid))].slice(0, MAX_GROUP_SIZE)
    if (ids.length < 2) continue
    const rows = (await repo.candidatesDupInfo(ids)).filter((r) => !r.connection_id || r.connection_id === c.id)
    const existing = [...new Set(rows.map((r) => r.dup_group_id).filter(Boolean))]
    const target = existing[0] || newId()
    // Solo se suman las que aún no tienen grupo y no fueron sacadas de este
    const add = rows.filter((r) => !r.dup_group_id && !(r.dup_excluded || []).includes(target)).map((r) => r.id)
    if (add.length) {
      await repo.setDupGroup(add, target)
      pinned += add.length
    }
    result.push({ group: target, ids: rows.filter((r) => r.dup_group_id === target || add.includes(r.id)).map((r) => r.id) })
  }
  return { pinned, groups: result }
}

// «No pertenece a este grupo»: sale del grupo y no vuelve a entrar en él (deshacer = includeInGroup)
export async function excludeFromGroup({ cfg, repo, id, group, now = Date.now() }) {
  const c = await activeConnection(repo, cfg)
  const cand = await ownCandidate(repo, c, id)
  if (!isUuid(group)) throw new HttpError(400, 'bad_request', 'Grupo no válido')
  const excluded = [...new Set([...(cand.dup_excluded || []), group])]
  const candidate = await repo.updateCandidate(cand.id, {
    dup_group_id: cand.dup_group_id === group ? null : cand.dup_group_id ?? null,
    dup_excluded: excluded,
    updated_at: iso(now),
  })
  return { candidate, group }
}

export async function includeInGroup({ cfg, repo, id, group, now = Date.now() }) {
  const c = await activeConnection(repo, cfg)
  const cand = await ownCandidate(repo, c, id)
  if (!isUuid(group)) throw new HttpError(400, 'bad_request', 'Grupo no válido')
  const candidate = await repo.updateCandidate(cand.id, {
    dup_group_id: group,
    dup_excluded: (cand.dup_excluded || []).filter((g) => g !== group),
    updated_at: iso(now),
  })
  return { candidate, group }
}

// Importar con o sin emojis en la descripción (punto 4)
export async function setDescriptionEmojis({ cfg, repo, id, value, now = Date.now() }) {
  const c = await activeConnection(repo, cfg)
  const cand = await ownCandidate(repo, c, id)
  if (typeof value !== 'boolean') throw new HttpError(400, 'bad_request', 'Valor no válido')
  if (cand.status === 'imported' && cand.product_id) throw new HttpError(409, 'imported', 'Ya se importó: cambia la descripción en Productos')
  const candidate = await repo.updateCandidate(cand.id, { description_emojis: value, updated_at: iso(now) })
  return { candidate }
}

// ---------------------------------------------------------------------------
// V7-M5e (punto 1) — «Agrupar a duplicados» desde Publicaciones o Catálogo:
//   group → la ficha entra en un grupo ya encontrado;   with → crea un grupo con otra(s) ficha(s) (o entra en el suyo).
// El filtro (Entre publicaciones y catálogo / Solo publicaciones / Solo catálogo) sale solo del origen de las fichas.
// ---------------------------------------------------------------------------
export async function joinGroup({ cfg, repo, id, group = null, with: withIds = [], newId, now = Date.now() }) {
  const c = await activeConnection(repo, cfg)
  const cand = await ownCandidate(repo, c, id)
  if (group !== null && !isUuid(group)) throw new HttpError(400, 'bad_request', 'Grupo no válido')
  const others = [...new Set((Array.isArray(withIds) ? withIds : []).filter((x) => isUuid(x) && x !== cand.id))].slice(0, MAX_GROUP_SIZE)
  if (!group && !others.length) throw new HttpError(400, 'bad_request', 'Elige un grupo o una ficha para agrupar')
  const rows = others.length ? (await repo.candidatesDupInfo(others)).filter((r) => !r.connection_id || r.connection_id === c.id) : []
  if (others.length && rows.length !== others.length) throw new HttpError(404, 'not_found', 'Alguna ficha ya no existe')
  if (rows.some((r) => r.source_item_id === cand.source_item_id)) throw new HttpError(400, 'bad_request', 'Elige una ficha de otra publicación o del catálogo')
  const target = group || rows.find((r) => r.dup_group_id)?.dup_group_id || newId()
  const patch = (r) => ({ dup_group_id: target, dup_excluded: (r.dup_excluded || []).filter((g) => g !== target), updated_at: iso(now) })
  await repo.updateCandidate(cand.id, { ...patch(cand), duplicate_resolved_at: null, duplicate_resolved_by: null })
  for (const r of rows) if (r.dup_group_id !== target) await repo.updateCandidate(r.id, patch(r))
  return { group: target, joined: 1 + rows.filter((r) => r.dup_group_id !== target).length }
}
