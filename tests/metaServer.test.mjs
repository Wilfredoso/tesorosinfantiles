// V7-M1 — Servidor de Meta: cifrado, administradores, Graph API, OAuth completo y desconexión (Meta simulado).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { encryptSecret, decryptSecret, parseTokenKey, hashState, randomState } from '../netlify/lib/meta/crypto.mjs'
import { loadConfig, REQUIRED_SCOPES } from '../netlify/lib/meta/config.mjs'
import { requireAdmin, parseAdminEmails, HttpError } from '../netlify/lib/meta/auth.mjs'
import { createGraphClient, buildLoginDialogUrl, redactSecrets, appSecretProof, MetaGraphError } from '../netlify/lib/meta/graph.mjs'
import { startOAuth, completeOAuth, connectionStatus, disconnect } from '../netlify/lib/meta/service.mjs'

const KEY_B64 = randomBytes(32).toString('base64')
const PAGE_TOKEN = 'EAAPAGETOKEN' + 'x'.repeat(40)
const USER_TOKEN = 'EAAUSERTOKEN' + 'y'.repeat(40)
const ENV = {
  META_APP_ID: '1537072031809678', META_APP_SECRET: 'app-secret-de-prueba', META_CONFIG_ID: '1523800876625099',
  META_TOKEN_KEY: KEY_B64, META_PAGE_ID: '327206857146318', META_GRAPH_VERSION: 'v27.0',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-de-prueba', VITE_SUPABASE_URL: 'https://x.supabase.co',
  ADMIN_EMAILS: 'dw2.gflores@gmail.com, TesorosClaude@gmail.com;server.ing.inf@gmail.com', URL: 'https://tesorosinfantiles.netlify.app',
}
const ADMIN = { id: 'u-admin', email: 'tesorosclaude@gmail.com' }
const OTHER = { id: 'u-otro', email: 'otro@gmail.com' }

function memoryRepo() {
  const db = { states: new Map(), connections: [], secrets: new Map(), users: new Map([[ADMIN.id, ADMIN], [OTHER.id, OTHER]]) }
  return {
    db,
    getUserById: async (id) => db.users.get(id) || null,
    deleteExpiredStates: async (now) => { for (const [k, v] of db.states) if (v.expires_at < now) db.states.delete(k) },
    saveState: async ({ hash, userId, expiresAt }) => db.states.set(hash, { state_hash: hash, user_id: userId, expires_at: expiresAt }),
    consumeState: async (hash) => { const r = db.states.get(hash) || null; db.states.delete(hash); return r },
    getConnection: async (pageId) => db.connections.find((c) => !pageId || c.page_id === pageId) || null,
    upsertConnection: async (row) => {
      let c = db.connections.find((x) => x.page_id === row.page_id)
      if (c) Object.assign(c, row)
      else db.connections.push((c = { id: `c${db.connections.length + 1}`, ...row }))
      return { ...c }
    },
    updateConnection: async (id, patch) => { const c = db.connections.find((x) => x.id === id); Object.assign(c, patch); return { ...c } },
    saveSecrets: async (row) => db.secrets.set(row.connection_id, { ...row }),
    getSecrets: async (id) => db.secrets.get(id) || null,
    deleteSecrets: async (id) => db.secrets.delete(id),
  }
}

function fakeGraph({ pages = [{ id: '327206857146318', name: 'Tesoros infantiles Abby', access_token: PAGE_TOKEN }], scopes = [...REQUIRED_SCOPES, 'catalog_management'], pageValid = true } = {}) {
  const calls = []
  return {
    calls,
    exchangeCode: async (code, redirectUri) => { calls.push(['exchange', code, redirectUri]); if (code !== 'CODE-OK') throw new MetaGraphError({ code: 100, message: 'Invalid verification code format.' }); return { access_token: 'EAASHORT' + 'z'.repeat(40) } },
    longLivedUserToken: async () => { calls.push(['long']); return { access_token: USER_TOKEN, expires_in: 5184000 } },
    debugToken: async (t) => { calls.push(['debug', t === PAGE_TOKEN ? 'page' : 'user']); return t === PAGE_TOKEN ? { is_valid: pageValid, scopes, expires_at: 0 } : { is_valid: true, scopes, expires_at: 1790000000 } },
    pages: async () => { calls.push(['pages']); return pages },
    revokePermissions: async (t) => { calls.push(['revoke', t === USER_TOKEN]); return { success: true } },
  }
}

const NOW = Date.parse('2026-12-05T23:00:00Z')
const cfg = (over = {}) => loadConfig({ ...ENV, ...over })
const params = (o) => new URLSearchParams(o)
const reqWith = (auth) => new Request('https://x/.netlify/functions/meta-connection', { headers: auth ? { Authorization: auth } : {} })

test('Cifrado AES-256-GCM: ida y vuelta, IV distinto, manipulación y contexto rechazados', () => {
  const key = parseTokenKey(KEY_B64)
  const a = encryptSecret(PAGE_TOKEN, key, 'page-token:1')
  const b = encryptSecret(PAGE_TOKEN, key, 'page-token:1')
  assert.notEqual(a, b)
  assert.ok(a.startsWith('v1.') && !a.includes(PAGE_TOKEN))
  assert.equal(decryptSecret(a, key, 'page-token:1'), PAGE_TOKEN)
  assert.throws(() => decryptSecret(a, key, 'user-token:1'))
  const parts = a.split('.')
  parts[3] = Buffer.from('otro texto').toString('base64url')
  assert.throws(() => decryptSecret(parts.join('.'), key, 'page-token:1'))
  assert.throws(() => decryptSecret(a, parseTokenKey(randomBytes(32).toString('hex')), 'page-token:1'))
})

test('META_TOKEN_KEY: base64 o hex de 32 bytes; otras longitudes se rechazan', () => {
  assert.equal(parseTokenKey(randomBytes(32).toString('hex')).length, 32)
  assert.equal(parseTokenKey(randomBytes(32).toString('base64url')).length, 32)
  assert.throws(() => parseTokenKey(''), /no está configurada/)
  assert.throws(() => parseTokenKey(randomBytes(16).toString('base64')), /32 bytes/)
  assert.throws(() => parseTokenKey('mi-clave-secreta'), /32 bytes/)
})

test('state de OAuth: aleatorio y solo se guarda su hash', () => {
  const s = randomState()
  assert.ok(s.length >= 43 && s !== randomState())
  assert.match(hashState(s), /^[0-9a-f]{64}$/)
})

test('Configuración: detecta variables faltantes (solo nombres) y arma la Redirect URI fija', () => {
  const c = cfg()
  assert.deepEqual(c.missing, [])
  assert.equal(c.redirectUri, 'https://tesorosinfantiles.netlify.app/.netlify/functions/meta-oauth-callback')
  const m = loadConfig({ META_APP_ID: '1' })
  assert.ok(m.missing.includes('META_APP_SECRET') && m.missing.includes('SUPABASE_URL (o VITE_SUPABASE_URL)'))
  assert.equal(loadConfig({ ...ENV, META_GRAPH_VERSION: 'latest' }).graphVersion, 'v27.0')
})

test('Administradores: sin sesión 401, sesión inválida 401, correo fuera de ADMIN_EMAILS 403', async () => {
  assert.deepEqual(parseAdminEmails(ENV.ADMIN_EMAILS), ['dw2.gflores@gmail.com', 'tesorosclaude@gmail.com', 'server.ing.inf@gmail.com'])
  const verifyJwt = async (jwt) => (jwt === 'ok' ? { id: ADMIN.id, email: 'TesorosClaude@Gmail.com' } : jwt === 'otro' ? OTHER : null)
  const opts = { verifyJwt, adminEmails: ENV.ADMIN_EMAILS }
  await assert.rejects(requireAdmin(reqWith(), opts), (e) => e instanceof HttpError && e.status === 401)
  await assert.rejects(requireAdmin(reqWith('Bearer malo'), opts), (e) => e.status === 401)
  await assert.rejects(requireAdmin(reqWith('Bearer otro'), opts), (e) => e.status === 403 && e.code === 'not_allowed')
  assert.equal((await requireAdmin(reqWith('Bearer ok'), opts)).email, 'tesorosclaude@gmail.com')
  await assert.rejects(requireAdmin(reqWith('Bearer ok'), { verifyJwt, adminEmails: '' }), (e) => e.status === 503)
})

test('Graph: URL del diálogo con config_id y response_type=code; appsecret_proof; errores saneados', async () => {
  const url = new URL(buildLoginDialogUrl({ version: 'v27.0', appId: '1', configId: '2', redirectUri: 'https://s/cb', state: 'S' }))
  assert.equal(url.origin + url.pathname, 'https://www.facebook.com/v27.0/dialog/oauth')
  assert.deepEqual(Object.fromEntries(url.searchParams), { client_id: '1', redirect_uri: 'https://s/cb', state: 'S', config_id: '2', response_type: 'code' })
  let seen = null
  const fetchImpl = async (u) => {
    seen = u
    return new Response(JSON.stringify({ error: { code: 190, type: 'OAuthException', message: `Error validating access token: ${PAGE_TOKEN} access_token=${PAGE_TOKEN}`, fbtrace_id: 'T1' } }), { status: 400 })
  }
  const g = createGraphClient({ version: 'v27.0', appId: '1', appSecret: 'sec', fetchImpl })
  const err = await g.page('327', PAGE_TOKEN).catch((e) => e)
  assert.ok(err instanceof MetaGraphError && err.isTokenInvalid)
  assert.equal(seen.searchParams.get('appsecret_proof'), appSecretProof(PAGE_TOKEN, 'sec'))
  assert.ok(!err.message.includes(PAGE_TOKEN) && !err.safeSummary.includes(PAGE_TOKEN))
  assert.equal(redactSecrets('https://g/x?code=ABC&client_secret=S3&access_token=EAAxyz'), 'https://g/x?code=[oculto]&client_secret=[oculto]&access_token=[oculto]')
})

test('OAuth completo: conectar guarda el token de página CIFRADO y la conexión sin tokens', async () => {
  const repo = memoryRepo()
  const graph = fakeGraph()
  const { url } = await startOAuth({ cfg: cfg(), user: ADMIN, repo, now: NOW })
  const state = new URL(url).searchParams.get('state')
  assert.equal(repo.db.states.size, 1)
  assert.ok(!repo.db.states.has(state), 'el state en claro no se guarda')
  const r = await completeOAuth({ cfg: cfg(), params: params({ code: 'CODE-OK', state }), repo, graph, now: NOW + 1000 })
  assert.deepEqual(r, { ok: true, reason: 'connected' })
  assert.equal(repo.db.states.size, 0, 'state consumido')
  const conn = repo.db.connections[0]
  assert.equal(conn.page_id, '327206857146318')
  assert.equal(conn.connected_email, 'tesorosclaude@gmail.com')
  assert.deepEqual(conn.missing_scopes, [])
  assert.equal(conn.user_token_expires_at, new Date(NOW + 1000 + 5184000 * 1000).toISOString())
  const sec = repo.db.secrets.get(conn.id)
  const everything = JSON.stringify([repo.db.connections, [...repo.db.secrets.values()]])
  assert.ok(!everything.includes(PAGE_TOKEN) && !everything.includes(USER_TOKEN), 'ningún token en claro en la base')
  assert.equal(decryptSecret(sec.page_token, parseTokenKey(KEY_B64), 'page-token:327206857146318'), PAGE_TOKEN)
  assert.deepEqual(graph.calls[0], ['exchange', 'CODE-OK', 'https://tesorosinfantiles.netlify.app/.netlify/functions/meta-oauth-callback'])
  // El mismo state no sirve dos veces
  assert.equal((await completeOAuth({ cfg: cfg(), params: params({ code: 'CODE-OK', state }), repo, graph, now: NOW })).reason, 'state_invalid')
})

test('OAuth: cancelado, state caducado, sin state, usuario no autorizado, página no concedida y error de Meta', async () => {
  const go = async ({ user = ADMIN, code = 'CODE-OK', extra = {}, graph = fakeGraph(), at = NOW + 1000, conf = cfg() } = {}) => {
    const repo = memoryRepo()
    const { url } = await startOAuth({ cfg: conf, user, repo, now: NOW })
    const state = new URL(url).searchParams.get('state')
    const r = await completeOAuth({ cfg: conf, params: params({ state, ...(code ? { code } : {}), ...extra }), repo, graph, now: at })
    return { r, repo }
  }
  const denied = await go({ code: '', extra: { error: 'access_denied' } })
  assert.equal(denied.r.reason, 'denied')
  assert.equal(denied.repo.db.states.size, 0, 'también se consume al cancelar')
  assert.equal((await go({ at: NOW + 11 * 60 * 1000 })).r.reason, 'state_expired')
  assert.equal((await completeOAuth({ cfg: cfg(), params: params({ code: 'CODE-OK' }), repo: memoryRepo(), graph: fakeGraph(), now: NOW })).reason, 'invalid_request')
  assert.equal((await go({ user: OTHER })).r.reason, 'not_allowed')
  assert.equal((await go({ graph: fakeGraph({ pages: [{ id: '999', name: 'Otra', access_token: 'EAAx' }] }) })).r.reason, 'page_not_granted')
  assert.equal((await go({ graph: fakeGraph({ pages: [] }), conf: cfg({ META_PAGE_ID: '' }) })).r.reason, 'no_pages')
  const bad = await go({ code: 'CODE-MALO' })
  assert.equal(bad.r.reason, 'meta_error')
  assert.equal(bad.repo.db.connections.length, 0)
  const partial = await go({ graph: fakeGraph({ scopes: ['pages_show_list'] }) })
  assert.equal(partial.r.reason, 'connected_missing_scopes')
  assert.deepEqual(partial.repo.db.connections[0].missing_scopes, ['pages_read_engagement', 'pages_read_user_content'])
  assert.equal((await completeOAuth({ cfg: loadConfig({}), params: params({}), repo: memoryRepo(), graph: fakeGraph() })).reason, 'config_missing')
})

test('Estado, verificación y desconexión: tokens borrados, nada más se toca', async () => {
  const repo = memoryRepo()
  const graph = fakeGraph()
  const { url } = await startOAuth({ cfg: cfg(), user: ADMIN, repo, now: NOW })
  await completeOAuth({ cfg: cfg(), params: params({ code: 'CODE-OK', state: new URL(url).searchParams.get('state') }), repo, graph, now: NOW })
  const st = await connectionStatus({ cfg: cfg(), repo, graph, now: NOW })
  assert.equal(st.configured, true)
  assert.equal(st.connection.status, 'connected')
  assert.ok(!JSON.stringify(st).includes('EAA'), 'el estado no lleva tokens')
  // Meta invalida el token (p. ej. cambio de contraseña) → «reconnect»
  const invalid = fakeGraph({ pageValid: false })
  const checked = await connectionStatus({ cfg: cfg(), repo, graph: invalid, check: true, now: NOW + 5000 })
  assert.equal(checked.connection.status, 'reconnect')
  assert.match(checked.connection.lastError, /vuelve a conectar/)
  // Con otra clave el token no se puede descifrar → «reconnect» con aviso claro
  const otherKey = cfg({ META_TOKEN_KEY: randomBytes(32).toString('base64') })
  assert.match((await connectionStatus({ cfg: otherKey, repo, graph, check: true, now: NOW })).connection.lastError, /META_TOKEN_KEY/)
  // Desconectar
  const d = await disconnect({ cfg: cfg(), repo, graph, now: NOW + 9000 })
  assert.equal(d.revoked, true)
  assert.ok(graph.calls.some((c) => c[0] === 'revoke' && c[1] === true))
  assert.equal(repo.db.secrets.size, 0)
  assert.equal(d.connection.status, 'disconnected')
  // Sin configuración: informa los nombres que faltan
  const none = await connectionStatus({ cfg: loadConfig({}), repo, graph })
  assert.equal(none.configured, false)
  assert.ok(none.missing.includes('META_APP_SECRET'))
})

test('Ningún secreto llega al navegador: src/ no usa variables de servidor y .env.example no trae valores', () => {
  const files = []
  const walk = (d) => readdirSync(d).forEach((f) => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.(jsx?|mjs)$/.test(f) && files.push(p) })
  walk('src')
  const forbidden = /META_APP_SECRET|META_TOKEN_KEY|SERVICE_ROLE|service_role|VITE_META_|process\.env/
  for (const f of files) assert.ok(!forbidden.test(readFileSync(f, 'utf8')), f)
  const example = readFileSync('.env.example', 'utf8')
  for (const name of ['META_APP_SECRET', 'META_TOKEN_KEY', 'SUPABASE_SERVICE_ROLE_KEY']) assert.match(example, new RegExp(`^# ?${name}=\\s*$`, 'm'), name)
})
