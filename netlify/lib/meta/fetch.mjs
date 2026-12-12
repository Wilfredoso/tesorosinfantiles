// V7-M2 — Lectura por lotes de publicaciones de la página y del catálogo (secundario).
// Cada llamada a la función lee unas pocas páginas de Meta (≈4,5 s y 3 páginas como máximo, por el límite de 10 s de las
// funciones de Netlify) y guarda el cursor: el panel repite «continuar» hasta terminar, y una lectura
// interrumpida se puede reanudar. Nada de esto crea ni modifica productos de la tienda.
import { decryptSecret, parseTokenKey } from './crypto.mjs'
import { MetaGraphError } from './graph.mjs'
import { HttpError } from './auth.mjs'
import { POST_FIELDS, CATALOG_FIELDS, CATALOG_FIELDS_BASIC, PHOTO_FIELDS, normalizePost, normalizeCatalogProduct, normalizePhoto, classifyBatch } from './normalize.mjs'

export const BUDGET_MS = 4500
export const LIMITS = { post: { pageSize: 25, maxPages: 3 }, catalog: { pageSize: 100, maxPages: 3 }, photo: { pageSize: 100, maxPages: 3 } }
const iso = (ms) => new Date(ms).toISOString()

// V7-M4: pide todas las fotos; si Meta rechaza algún campo nuevo («nonexisting field», código 100),
// reintenta con los campos de M2 para no cortar la lectura.
async function catalogPage(graph, catalogId, token, opts) {
  try {
    return await graph.catalogProducts(catalogId, token, { ...opts, fields: CATALOG_FIELDS })
  } catch (e) {
    if (e instanceof MetaGraphError && e.code === 100 && /field/i.test(e.message)) return graph.catalogProducts(catalogId, token, { ...opts, fields: CATALOG_FIELDS_BASIC })
    throw e
  }
}

export function publicRun(r) {
  if (!r) return null
  return {
    id: r.id,
    source: r.source,
    status: r.status,
    startedBy: r.started_by,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    pagesRead: r.pages_read,
    fetched: r.fetched,
    created: r.created_count,
    updated: r.updated_count,
    unchanged: r.unchanged_count,
    missing: r.missing_count,
    hasMore: !!r.cursor && r.status !== 'done',
    error: r.error,
  }
}

async function activeConnection(repo, cfg) {
  const c = await repo.getConnection(cfg.pageId)
  if (!c || c.status === 'disconnected') throw new HttpError(409, 'not_connected', 'Primero conecta la página en la pestaña Conexión')
  if (c.status === 'reconnect') throw new HttpError(409, 'reconnect', 'Facebook pide volver a conectar la página (pestaña Conexión)')
  return c
}

export async function startRun({ cfg, repo, user, source, now = Date.now() }) {
  if (!LIMITS[source]) throw new HttpError(400, 'bad_source', 'Fuente no válida')
  const c = await activeConnection(repo, cfg)
  if (source === 'catalog' && !cfg.catalogId) throw new HttpError(409, 'catalog_not_configured', 'Falta META_CATALOG_ID en Netlify')
  if (source !== 'catalog' && (c.missing_scopes || []).includes('pages_read_user_content'))
    throw new HttpError(409, 'missing_scope', 'Falta el permiso «Leer publicaciones y fotos»: vuelve a conectar aceptándolo')
  await repo.interruptRuns(c.id, source, iso(now))
  return repo.createRun({
    connection_id: c.id,
    source,
    status: 'running',
    started_by: user.email,
    started_at: iso(now),
    updated_at: iso(now),
    catalog_id: source === 'catalog' ? cfg.catalogId : null,
  })
}

export async function continueRun({ cfg, repo, graph, runId, clock = Date.now }) {
  const t0 = clock()
  let run = await repo.getRun(runId)
  if (!run) throw new HttpError(404, 'run_not_found', 'La lectura no existe')
  if (run.status === 'done' || run.status === 'error') return run
  const c = await activeConnection(repo, cfg)
  if (run.connection_id !== c.id) throw new HttpError(409, 'run_stale', 'La lectura es de una conexión anterior: empieza una nueva')

  const secrets = await repo.getSecrets(c.id)
  const key = parseTokenKey(cfg.tokenKey)
  const usesPage = run.source !== 'catalog' // publicaciones y galería: token de página; catálogo: de usuario
  const tokenBlob = usesPage ? secrets?.page_token : secrets?.user_token
  if (!tokenBlob) throw new HttpError(409, 'reconnect', 'No hay acceso guardado: vuelve a conectar la página')
  const token = decryptSecret(tokenBlob, key, `${usesPage ? 'page' : 'user'}-token:${c.page_id}`)

  const { pageSize, maxPages } = LIMITS[run.source]
  const state = { ...run, status: 'running', error: null }
  const save = async (patch = {}) => (run = await repo.updateRun(run.id, { ...pick(state), ...patch, updated_at: iso(clock()) }))
  let pages = 0
  let finished = false
  try {
    while (pages < maxPages && clock() - t0 < BUDGET_MS) {
      const res =
        run.source === 'post'
          ? await graph.pagePosts(c.page_id, token, { after: state.cursor, limit: pageSize, fields: POST_FIELDS })
          : run.source === 'photo'
            ? await graph.pagePhotos(c.page_id, token, { after: state.cursor, limit: pageSize, fields: PHOTO_FIELDS })
            : await catalogPage(graph, run.catalog_id, token, { after: state.cursor, limit: pageSize })
      const normalized = res.data.map(run.source === 'post' ? normalizePost : run.source === 'photo' ? normalizePhoto : normalizeCatalogProduct)
      const existing = await repo.existingItems(c.id, run.source, normalized.map((r) => r.external_id))
      const nowIso = iso(clock())
      const { rows, counts } = classifyBatch(normalized, existing, { now: nowIso, runId: run.id })
      if (rows.length) await repo.upsertItems(rows.map((r) => ({ ...r, connection_id: c.id, source: run.source })))
      state.pages_read += 1
      state.fetched += rows.length
      state.created_count += counts.created
      state.updated_count += counts.updated
      state.unchanged_count += counts.unchanged
      state.cursor = res.after
      pages++
      if (!res.after) {
        finished = true
        break
      }
      await save()
    }
    if (finished) {
      // Lectura completa: lo que no apareció ya no está en Meta (se marca, nunca se borra)
      state.missing_count = await repo.markMissing(c.id, run.source, run.id)
      state.status = 'done'
      return await save({ finished_at: iso(clock()), cursor: null })
    }
    return await save()
  } catch (e) {
    if (!(e instanceof MetaGraphError)) throw e
    if (e.isRateLimit) {
      state.status = 'partial'
      state.error = 'Facebook limitó temporalmente las consultas. Pulsa «Continuar» en unos minutos.'
    } else if (e.isTokenInvalid) {
      state.status = 'error'
      state.error = usesPage ? 'Facebook invalidó el acceso a la página: vuelve a conectar.' : 'El acceso al catálogo caducó o fue retirado: vuelve a conectar.'
      if (usesPage) await repo.updateConnection(c.id, { status: 'reconnect', last_error: state.error, updated_at: iso(clock()) })
    } else if (e.isPermission || e.code === 100) {
      state.status = 'error'
      state.error =
        run.source === 'catalog'
          ? `Meta no permite leer este catálogo con la app (${e.safeSummary}). Se puede usar el CSV del catálogo (entrega M8).`
          : `Meta rechazó la consulta por permisos (${e.safeSummary}).`
    } else {
      state.status = 'partial'
      state.error = `${e.safeSummary}. Pulsa «Continuar» para reintentar.`
    }
    return save()
  }
}

const pick = (s) => ({
  status: s.status,
  pages_read: s.pages_read,
  fetched: s.fetched,
  created_count: s.created_count,
  updated_count: s.updated_count,
  unchanged_count: s.unchanged_count,
  missing_count: s.missing_count,
  cursor: s.cursor,
  error: s.error,
})

export async function stopRun({ repo, runId, now = Date.now() }) {
  const run = await repo.getRun(runId)
  if (!run) throw new HttpError(404, 'run_not_found', 'La lectura no existe')
  if (run.status !== 'running') return run
  return repo.updateRun(run.id, { status: 'partial', updated_at: iso(now), error: 'Detenida por el administrador. Pulsa «Continuar» para seguir.' })
}
