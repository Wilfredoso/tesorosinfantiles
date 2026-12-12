// V7-M1 — Cliente mínimo de la Graph API de Meta (solo servidor, fetch nativo de Node 18+).
// - Cada llamada con token lleva appsecret_proof (HMAC-SHA256 del token con el App Secret).
// - Los errores se sanean: nunca contienen tokens, el App Secret ni el «code» de OAuth.
import { createHmac } from 'node:crypto'

export const GRAPH_HOST = 'https://graph.facebook.com'
export const DIALOG_HOST = 'https://www.facebook.com'
const TIMEOUT_MS = 15000

export const appSecretProof = (token, appSecret) => createHmac('sha256', appSecret).update(token).digest('hex')

// Quita de un texto cualquier valor sensible: parámetros de URL y cadenas con forma de token.
export function redactSecrets(text) {
  return String(text ?? '')
    .replace(/((?:access_token|input_token|client_secret|code|appsecret_proof|fb_exchange_token)=)[^&\s"']+/gi, '$1[oculto]')
    .replace(/\bEA[A-Za-z0-9]{20,}\b/g, '[token oculto]') // tokens de Meta (empiezan por EA…)
    .replace(/\b[A-Za-z0-9_-]{60,}\b/g, '[valor oculto]')
    .slice(0, 300)
}

export class MetaGraphError extends Error {
  constructor({ status = 0, code = null, subcode = null, type = '', message = '', traceId = '' } = {}) {
    super(redactSecrets(message) || 'Error de la Graph API')
    this.name = 'MetaGraphError'
    this.status = status
    this.code = code // 190 = token no válido o caducado; 10/200 = permiso; 4/17/32/613 = límite
    this.subcode = subcode
    this.type = redactSecrets(type)
    this.traceId = String(traceId || '').slice(0, 40)
  }
  get isTokenInvalid() {
    return this.code === 190 || this.code === 102
  }
  get isRateLimit() {
    return [4, 17, 32, 613, 80001, 80004, 80014].includes(this.code)
  }
  get isPermission() {
    return this.code === 10 || (this.code >= 200 && this.code <= 299)
  }
  // Texto apto para guardar en la base o mostrar en el panel
  get safeSummary() {
    return redactSecrets(`Meta ${this.code ?? this.status}${this.subcode ? `/${this.subcode}` : ''}: ${this.message}`)
  }
}

export function graphUrl(version, path, params = {}) {
  const u = new URL(`${GRAPH_HOST}/${version}/${String(path).replace(/^\/+/, '')}`)
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v))
  return u
}

// Diálogo de Facebook Login for Business (flujo manual con config_id y response_type=code)
export function buildLoginDialogUrl({ version, appId, configId, redirectUri, state }) {
  const u = new URL(`${DIALOG_HOST}/${version}/dialog/oauth`)
  u.searchParams.set('client_id', appId)
  u.searchParams.set('redirect_uri', redirectUri)
  u.searchParams.set('state', state)
  u.searchParams.set('config_id', configId)
  u.searchParams.set('response_type', 'code')
  return u.toString()
}

export function createGraphClient({ version, appId, appSecret, fetchImpl = globalThis.fetch }) {
  async function request(path, { token, params = {}, method = 'GET', proof = true } = {}) {
    const all = { ...params }
    if (token) {
      all.access_token = token
      if (proof) all.appsecret_proof = appSecretProof(token, appSecret)
    }
    const url = graphUrl(version, path, method === 'GET' || method === 'DELETE' ? all : {})
    const init = { method, headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' }
    if (method === 'POST') {
      init.headers['Content-Type'] = 'application/x-www-form-urlencoded'
      init.body = new URLSearchParams(all).toString()
    }
    let res
    try {
      res = await fetchImpl(url, init)
    } catch (e) {
      throw new MetaGraphError({ message: e?.name === 'TimeoutError' ? 'Meta no respondió a tiempo' : 'No se pudo contactar con Meta' })
    }
    let body = null
    try {
      body = await res.json()
    } catch {
      body = null
    }
    if (!res.ok || body?.error) {
      const e = body?.error || {}
      throw new MetaGraphError({ status: res.status, code: e.code ?? null, subcode: e.error_subcode ?? null, type: e.type, message: e.message || `HTTP ${res.status}`, traceId: e.fbtrace_id })
    }
    return body
  }

  return {
    request,
    // code → token de usuario de corta duración (intercambio solo en el servidor, con el App Secret)
    exchangeCode: (code, redirectUri) =>
      request('oauth/access_token', { params: { client_id: appId, client_secret: appSecret, redirect_uri: redirectUri, code } }),
    // token corto → token de usuario de larga duración (~60 días)
    longLivedUserToken: (shortToken) =>
      request('oauth/access_token', { params: { grant_type: 'fb_exchange_token', client_id: appId, client_secret: appSecret, fb_exchange_token: shortToken } }),
    // Validez, permisos y caducidad de un token (con el token de la app «APP_ID|APP_SECRET»)
    debugToken: async (inputToken) =>
      (await request('debug_token', { params: { input_token: inputToken, access_token: `${appId}|${appSecret}` } })).data || {},
    // Páginas que el usuario autorizó, con su token de página (no caduca si viene de un token largo)
    pages: async (userToken) => {
      const out = []
      let after = null
      for (let i = 0; i < 10; i++) {
        const r = await request('me/accounts', { token: userToken, params: { fields: 'id,name,access_token,tasks', limit: 100, after } })
        out.push(...(r.data || []))
        after = r.paging?.cursors?.after
        if (!r.paging?.next || !after) break
      }
      return out
    },
    page: (pageId, pageToken) => request(pageId, { token: pageToken, params: { fields: 'id,name' } }),
    // V7-M2: una página de publicaciones (cursor «after»)
    pagePosts: async (pageId, pageToken, { after = null, limit = 25, fields } = {}) => {
      const r = await request(`${pageId}/published_posts`, { token: pageToken, params: { fields, limit, after } })
      return { data: r.data || [], after: r.paging?.next ? r.paging?.cursors?.after || null : null }
    },
    // V7-M2: una página de productos de un catálogo (token de usuario con catalog_management)
    catalogProducts: async (catalogId, userToken, { after = null, limit = 100, fields } = {}) => {
      const r = await request(`${catalogId}/products`, { token: userToken, params: { fields, limit, after } })
      return { data: r.data || [], after: r.paging?.next ? r.paging?.cursors?.after || null : null }
    },
    // V7-M5: galería de fotos subidas de la página (solo datos y dirección; nada se copia al Storage aquí)
    pagePhotos: async (pageId, pageToken, { after = null, limit = 100, fields } = {}) => {
      const r = await request(`${pageId}/photos`, { token: pageToken, params: { type: 'uploaded', fields, limit, after } })
      return { data: r.data || [], after: r.paging?.next ? r.paging?.cursors?.after || null : null }
    },
    // V7-M5: dirección vigente de la versión más grande de una foto (las del CDN caducan con los días)
    photoImages: async (photoId, pageToken) => {
      const r = await request(String(photoId), { token: pageToken, params: { fields: 'images' } })
      const best = [...(r.images || [])].sort((a, b) => (b.width || 0) - (a.width || 0))[0]
      return best ? { src: best.source, width: best.width || null, height: best.height || null } : null
    },
    // V7-M5: un producto del catálogo, para volver a pedir todas sus fotos
    product: (productId, userToken, fields) => request(String(productId), { token: userToken, params: { fields } }),
    // Retira la autorización de la app para el usuario (Desconectar)
    revokePermissions: (userToken) => request('me/permissions', { token: userToken, method: 'DELETE' }),
  }
}
