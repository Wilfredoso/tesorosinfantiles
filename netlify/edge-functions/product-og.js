// Netlify Edge Function — Open Graph de las páginas públicas (/, /tienda, /producto/:id y, desde V7 · F7,
// el enlace corto /p/{8 primeros caracteres del id} de los mensajes de WhatsApp).
//
// La tienda es una SPA: los rastreadores (WhatsApp, Facebook, Telegram…) no ejecutan JavaScript,
// así que las meta tags puestas desde React no sirven. Esta función consulta Supabase
// (producto o configuración de la tienda) y reescribe el <head> del index.html ANTES de enviarlo.
//
// - Producto inexistente o inactivo, error o demora (>2,5 s): se devuelve el index.html
//   normal, con las etiquetas Open Graph por defecto (no se reescribe nada).
// - En / y /tienda, si no hay imagen OG configurada o falla la consulta, se usa el
//   og-default.png estático; el título y descripción por defecto siempre se aplican.
// - Favicon dinámico: si el administrador configuró uno, se inyecta en las tres rutas.
// - Variables (las mismas del build): VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY y,
//   opcionalmente, VITE_SITE_URL. Deben estar disponibles también en tiempo de ejecución.
// - Solo se usa la anon key y las políticas públicas de lectura (products, store_settings).
//
// WhatsApp decide si muestra la vista previa y la guarda en caché: esto prepara la página,
// pero no controla cómo ni cuándo se renderiza.
import { buildProductMeta, buildSiteMeta, injectMeta, DEFAULT_SITE_URL } from './lib/ogMeta.js'

export { escapeHtml, buildProductMeta, buildSiteMeta, injectMeta } from './lib/ogMeta.js'

const FETCH_TIMEOUT_MS = 2500
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SHORT_RE = /^[0-9a-f]{8}$/i
const PRODUCT_SELECT = 'id,name,description,condition,images,price,sale_price,sale_type,sale_duration_type,sale_end_at,promotion_type,promotion_discount_percent,promotion_description,promotion_duration_type,promotion_end_at'

function supabaseRest() {
  const base = globalThis.Netlify?.env?.get('VITE_SUPABASE_URL')
  const key = globalThis.Netlify?.env?.get('VITE_SUPABASE_ANON_KEY')
  if (!base || !key) return null
  return { base: base.replace(/\/+$/, ''), key }
}

async function supabaseGet(path) {
  const conf = supabaseRest()
  if (!conf) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(`${conf.base}${path}`, {
      headers: { apikey: conf.key, Authorization: `Bearer ${conf.key}`, Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function fetchActiveProduct(id) {
  const rows = await supabaseGet(
    `/rest/v1/products?id=eq.${id}&is_active=eq.true&select=${PRODUCT_SELECT}&limit=1`
  )
  return Array.isArray(rows) && rows[0] ? rows[0] : null
}

// V7 · F7: producto activo cuyo id empieza con el código corto (rango de uuid; el más antiguo si hubiera dos)
export function shortCodeQuery(code) {
  const c = String(code).toLowerCase()
  return `/rest/v1/products?id=gte.${c}-0000-0000-0000-000000000000&id=lte.${c}-ffff-ffff-ffff-ffffffffffff&is_active=eq.true&select=${PRODUCT_SELECT}&order=created_at.asc&limit=1`
}
async function fetchActiveProductByCode(code) {
  const rows = await supabaseGet(shortCodeQuery(code))
  return Array.isArray(rows) && rows[0] ? rows[0] : null
}

async function fetchSiteSettings() {
  const rows = await supabaseGet(
    `/rest/v1/store_settings?id=eq.1&select=site_og_image_url,site_favicon_url&limit=1`
  )
  return Array.isArray(rows) && rows[0] ? rows[0] : null
}

function isHtml(response) {
  return (response.headers.get('content-type') || '').includes('text/html')
}

export default async function handler(request, context) {
  if (request.method !== 'GET') return context.next()
  const { pathname } = new URL(request.url)

  const productMatch = /^\/producto\/([^/]+)\/?$/.exec(pathname)
  const shortMatch = /^\/p\/([^/]+)\/?$/.exec(pathname)
  const isSiteRoute = pathname === '/' || pathname === '/tienda' || pathname === '/tienda/'
  if (!productMatch && !shortMatch && !isSiteRoute) return context.next()
  if (productMatch && !UUID_RE.test(productMatch[1])) return context.next()
  if (shortMatch && !SHORT_RE.test(shortMatch[1])) return context.next()

  let response = await context.next()
  // Si la ruta SPA no devolvió HTML, pedir el index.html directamente
  if ((!response.ok || !isHtml(response)) && typeof context.rewrite === 'function') {
    response = await context.rewrite('/index.html')
  }
  if (!response.ok || !isHtml(response)) return response

  const siteUrl = (globalThis.Netlify?.env?.get('VITE_SITE_URL') || DEFAULT_SITE_URL).replace(/\/+$/, '')
  const settings = await fetchSiteSettings()

  let meta
  if (productMatch || shortMatch) {
    const product = productMatch ? await fetchActiveProduct(productMatch[1]) : await fetchActiveProductByCode(shortMatch[1])
    if (!product) return response // inexistente / inactivo / sin conexión: index.html por defecto
    meta = buildProductMeta(product, { siteUrl })
  } else {
    meta = buildSiteMeta(settings, { path: pathname === '/' ? '/' : '/tienda', siteUrl })
  }
  if (settings?.site_favicon_url) meta.favicon = settings.site_favicon_url

  const html = await response.text()
  const headers = new Headers(response.headers)
  headers.set('content-type', 'text/html; charset=utf-8')
  headers.delete('content-length')
  return new Response(injectMeta(html, meta), { status: 200, headers })
}
