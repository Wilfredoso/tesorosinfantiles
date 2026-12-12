// V7-M1 — Cliente del navegador para las funciones de Meta en Netlify.
// El navegador solo envía el JWT de su sesión de Supabase: nunca ve tokens de Meta ni secretos.
import { supabase } from './supabase.js'

export const FUNCTIONS_BASE = '/.netlify/functions'

export class MetaApiError extends Error {
  constructor(code, message, extra = {}) {
    super(message)
    this.code = code
    Object.assign(this, extra)
  }
}

// Respuesta de una función → datos o MetaApiError. Si la respuesta no es JSON (p. ej. `npm run dev`
// sin Netlify devuelve el index.html), las funciones no están disponibles en ese entorno.
export async function parseFunctionResponse(res) {
  let body = null
  try {
    body = await res.json()
  } catch {
    throw new MetaApiError('functions_unavailable', 'Las funciones del servidor no están disponibles en este entorno')
  }
  if (!res.ok) throw new MetaApiError(body?.error || `http_${res.status}`, body?.message || `Error ${res.status}`, { status: res.status, missing: body?.missing, errors: body?.errors })
  return body
}

export async function callMetaFunction(name, { method = 'GET', query = '', body } = {}, { client = supabase, fetchImpl = globalThis.fetch } = {}) {
  const { data } = await client.auth.getSession()
  const jwt = data?.session?.access_token
  if (!jwt) throw new MetaApiError('no_session', 'Inicia sesión en el panel')
  let res
  try {
    res = await fetchImpl(`${FUNCTIONS_BASE}/${name}${query ? `?${query}` : ''}`, {
      method,
      headers: { Authorization: `Bearer ${jwt}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      cache: 'no-store',
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw new MetaApiError('network', 'No hay conexión con el servidor')
  }
  return parseFunctionResponse(res)
}

export const getMetaStatus = (check = false) => callMetaFunction('meta-connection', { query: check ? 'check=1' : '' })
export const startMetaConnect = () => callMetaFunction('meta-oauth-start', { method: 'POST' })
export const disconnectMeta = () => callMetaFunction('meta-connection', { method: 'DELETE' })
// V7-M2: lectura por lotes de publicaciones o catálogo
export const metaFetch = (body) => callMetaFunction('meta-fetch', { method: 'POST', body })
// V7-M3: detección de productos, reglas del catálogo y decisiones manuales
export const metaCandidates = (body) => callMetaFunction('meta-candidates', { method: 'POST', body })
// V7-M5: importar como borradores y actualizar fotos del catálogo
export const metaImport = (body) => callMetaFunction('meta-import', { method: 'POST', body })

// Resultado que trae ?meta=<código> al volver de Meta
const RESULTS = {
  connected: ['success', 'Página de Facebook conectada.'],
  connected_missing_scopes: ['warning', 'Página conectada, pero faltan permisos: revisa la lista y vuelve a conectar aceptándolos todos.'],
  denied: ['warning', 'Cancelaste la autorización en Facebook. No se conectó nada.'],
  state_invalid: ['error', 'El enlace de conexión no es válido o ya se usó. Vuelve a pulsar «Conectar con Facebook».'],
  state_expired: ['error', 'Pasaron más de 10 minutos desde que pulsaste «Conectar». Vuelve a intentarlo.'],
  invalid_request: ['error', 'Facebook no devolvió los datos esperados. Vuelve a intentarlo.'],
  not_allowed: ['error', 'Tu cuenta no está en la lista de administradores autorizados (ADMIN_EMAILS).'],
  page_not_granted: ['error', 'No autorizaste la página «Tesoros infantiles Abby». Vuelve a conectar y márcala en la lista de páginas.'],
  multiple_pages: ['error', 'Autorizaste varias páginas: configura META_PAGE_ID en Netlify para indicar cuál usar.'],
  no_pages: ['error', 'Facebook no devolvió ninguna página. Vuelve a conectar y marca la página de la tienda.'],
  page_token_missing: ['error', 'Tu cuenta no tiene permiso completo sobre la página (rol insuficiente).'],
  config_missing: ['error', 'Faltan variables de configuración en Netlify.'],
  meta_error: ['error', 'Facebook devolvió un error al conectar. Vuelve a intentarlo en unos minutos.'],
  internal: ['error', 'Error interno al conectar. Revisa el registro de funciones en Netlify.'],
}

export function metaResultMessage(code) {
  const r = RESULTS[code]
  return r ? { type: r[0], text: r[1] } : code ? { type: 'error', text: 'Resultado desconocido al conectar con Facebook.' } : null
}

export const SCOPE_LABELS = {
  pages_show_list: 'Ver la lista de tus páginas',
  pages_read_engagement: 'Leer el contenido de la página',
  pages_read_user_content: 'Leer publicaciones y fotos de la página',
  catalog_management: 'Leer el catálogo (opcional)',
  business_management: 'Portafolio comercial (opcional)',
}

export function connectionView(status) {
  if (!status) return { key: 'loading' }
  if (!status.configured) return { key: 'not_configured' }
  const c = status.connection
  if (!c || c.status === 'disconnected') return { key: 'disconnected' }
  if (c.status === 'reconnect') return { key: 'reconnect' }
  return { key: c.missingScopes?.length ? 'partial' : 'connected' }
}
