// V7-M1 — Lógica de la conexión con Meta, separada de Netlify y de Supabase para poder probarla.
//   repo  → acceso a la base (en producción, store.mjs con el service role; en pruebas, memoria)
//   graph → cliente de la Graph API (graph.mjs; en pruebas, uno simulado)
// Ningún valor devuelto por estas funciones contiene tokens.
import { encryptSecret, decryptSecret, hashState, parseTokenKey, randomState } from './crypto.mjs'
import { buildLoginDialogUrl, MetaGraphError } from './graph.mjs'
import { REQUIRED_SCOPES, OPTIONAL_SCOPES } from './config.mjs'
import { isAdminEmail, parseAdminEmails, HttpError } from './auth.mjs'

export const STATE_TTL_MS = 10 * 60 * 1000
const ctxPage = (pageId) => `page-token:${pageId}`
const ctxUser = (pageId) => `user-token:${pageId}`
const iso = (ms) => new Date(ms).toISOString()

function requireConfigured(cfg) {
  if (cfg.missing.length) throw new HttpError(503, 'config_missing', `Faltan variables en Netlify: ${cfg.missing.join(', ')}`)
}

// 1) Conectar: genera un state de un solo uso ligado al administrador y devuelve la URL del diálogo de Meta.
export async function startOAuth({ cfg, user, repo, now = Date.now() }) {
  requireConfigured(cfg)
  await repo.deleteExpiredStates(iso(now))
  const state = randomState()
  await repo.saveState({ hash: hashState(state), userId: user.id, expiresAt: iso(now + STATE_TTL_MS) })
  return { url: buildLoginDialogUrl({ version: cfg.graphVersion, appId: cfg.appId, configId: cfg.configId, redirectUri: cfg.redirectUri, state }) }
}

// 2) Regreso desde Meta (?code&state o ?error). Devuelve { ok, reason } para redirigir al panel.
export async function completeOAuth({ cfg, params, repo, graph, now = Date.now() }) {
  if (cfg.missing.length) return { ok: false, reason: 'config_missing' }
  const state = params.get('state') || ''
  const code = params.get('code') || ''
  // El state se consume SIEMPRE (también si el usuario canceló), para que no se pueda reutilizar
  const row = state ? await repo.consumeState(hashState(state)) : null
  if (params.get('error')) return { ok: false, reason: params.get('error') === 'access_denied' ? 'denied' : 'meta_error' }
  if (!state || !code) return { ok: false, reason: 'invalid_request' }
  if (!row) return { ok: false, reason: 'state_invalid' }
  if (Date.parse(row.expires_at) < now) return { ok: false, reason: 'state_expired' }

  const user = await repo.getUserById(row.user_id)
  if (!user || !isAdminEmail(user.email, parseAdminEmails(cfg.adminEmails))) return { ok: false, reason: 'not_allowed' }

  const key = parseTokenKey(cfg.tokenKey)
  try {
    const short = await graph.exchangeCode(code, cfg.redirectUri)
    const long = await graph.longLivedUserToken(short.access_token)
    const userToken = long.access_token || short.access_token
    const expiresIn = Number(long.expires_in) || 0
    const info = await graph.debugToken(userToken)
    const granted = Array.isArray(info.scopes) ? info.scopes : []

    const pages = await graph.pages(userToken)
    let page = null
    if (cfg.pageId) page = pages.find((p) => String(p.id) === cfg.pageId)
    else if (pages.length === 1) page = pages[0]
    if (!page) return { ok: false, reason: cfg.pageId ? 'page_not_granted' : pages.length ? 'multiple_pages' : 'no_pages' }
    if (!page.access_token) return { ok: false, reason: 'page_token_missing' }

    const connection = await repo.upsertConnection({
      page_id: String(page.id),
      page_name: page.name || null,
      status: 'connected',
      granted_scopes: granted,
      missing_scopes: REQUIRED_SCOPES.filter((s) => !granted.includes(s)),
      user_token_expires_at: expiresIn ? iso(now + expiresIn * 1000) : info.expires_at ? iso(info.expires_at * 1000) : null,
      connected_by: user.id,
      connected_email: String(user.email).toLowerCase(),
      connected_at: iso(now),
      disconnected_at: null,
      last_checked_at: iso(now),
      last_error: null,
      updated_at: iso(now),
    })
    await repo.saveSecrets({
      connection_id: connection.id,
      page_token: encryptSecret(page.access_token, key, ctxPage(page.id)),
      user_token: encryptSecret(userToken, key, ctxUser(page.id)),
      updated_at: iso(now),
    })
    return { ok: true, reason: connection.missing_scopes.length ? 'connected_missing_scopes' : 'connected' }
  } catch (e) {
    if (e instanceof MetaGraphError) return { ok: false, reason: 'meta_error', detail: e.safeSummary }
    throw e
  }
}

// Vista pública de la conexión (sin tokens)
export function publicConnection(c) {
  if (!c) return null
  return {
    pageId: c.page_id,
    pageName: c.page_name,
    status: c.status,
    grantedScopes: c.granted_scopes || [],
    missingScopes: c.missing_scopes || [],
    userTokenExpiresAt: c.user_token_expires_at,
    connectedEmail: c.connected_email,
    connectedAt: c.connected_at,
    disconnectedAt: c.disconnected_at,
    lastCheckedAt: c.last_checked_at,
    lastError: c.last_error,
  }
}

// 3) Estado (y, con check, verificación real de los tokens contra Meta)
export async function connectionStatus({ cfg, repo, graph, check = false, now = Date.now() }) {
  const base = {
    configured: cfg.missing.length === 0,
    missing: cfg.missing,
    requiredScopes: REQUIRED_SCOPES,
    optionalScopes: OPTIONAL_SCOPES,
    redirectUri: cfg.redirectUri,
    graphVersion: cfg.graphVersion,
    pageIdConfigured: cfg.pageId || null,
    catalogConfigured: !!cfg.catalogId, // V7-M2
  }
  if (!base.configured) return { ...base, connection: null }
  let c = await repo.getConnection(cfg.pageId)
  if (check && c && c.status !== 'disconnected') c = await verifyConnection({ cfg, repo, graph, connection: c, now })
  return { ...base, connection: publicConnection(c) }
}

async function verifyConnection({ cfg, repo, graph, connection, now }) {
  const secrets = await repo.getSecrets(connection.id)
  const patch = { last_checked_at: iso(now), updated_at: iso(now) }
  if (!secrets?.page_token) {
    Object.assign(patch, { status: 'reconnect', last_error: 'No hay token guardado: vuelve a conectar' })
    return repo.updateConnection(connection.id, patch)
  }
  try {
    const key = parseTokenKey(cfg.tokenKey)
    const pageToken = decryptSecret(secrets.page_token, key, ctxPage(connection.page_id))
    const pageInfo = await graph.debugToken(pageToken)
    if (!pageInfo.is_valid) {
      Object.assign(patch, { status: 'reconnect', last_error: 'Meta invalidó el acceso a la página (contraseña, rol o permisos cambiados): vuelve a conectar' })
    } else {
      const granted = Array.isArray(pageInfo.scopes) ? pageInfo.scopes : connection.granted_scopes || []
      Object.assign(patch, { status: 'connected', last_error: null, granted_scopes: granted, missing_scopes: REQUIRED_SCOPES.filter((s) => !granted.includes(s)) })
      if (secrets.user_token) {
        const userInfo = await graph.debugToken(decryptSecret(secrets.user_token, key, ctxUser(connection.page_id))).catch(() => null)
        if (userInfo) patch.user_token_expires_at = userInfo.is_valid && userInfo.expires_at ? iso(userInfo.expires_at * 1000) : userInfo.is_valid ? null : iso(now)
      }
    }
  } catch (e) {
    if (e instanceof MetaGraphError) {
      patch.last_error = e.safeSummary
      if (e.isTokenInvalid) patch.status = 'reconnect'
    } else {
      patch.status = 'reconnect'
      patch.last_error = 'No se pudo descifrar el token (¿cambió META_TOKEN_KEY?): vuelve a conectar'
    }
  }
  return repo.updateConnection(connection.id, patch)
}

// 4) Desconectar: retira la autorización en Meta (si se puede) y BORRA los tokens.
// No toca productos, categorías ni nada importado.
export async function disconnect({ cfg, repo, graph, now = Date.now() }) {
  requireConfigured(cfg)
  const c = await repo.getConnection(cfg.pageId)
  if (!c) return { revoked: false, connection: null }
  const secrets = await repo.getSecrets(c.id)
  let revoked = false
  if (secrets?.user_token) {
    try {
      const token = decryptSecret(secrets.user_token, parseTokenKey(cfg.tokenKey), ctxUser(c.page_id))
      const r = await graph.revokePermissions(token)
      revoked = r?.success !== false
    } catch {
      revoked = false // token caducado o clave cambiada: igual se borra el token local
    }
  }
  await repo.deleteSecrets(c.id)
  const updated = await repo.updateConnection(c.id, { status: 'disconnected', disconnected_at: iso(now), updated_at: iso(now), last_error: null })
  return { revoked, connection: publicConnection(updated) }
}
