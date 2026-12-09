// V7-M1 — Configuración del módulo de Meta desde variables de entorno de Netlify (solo servidor).
// Ninguna de estas variables lleva el prefijo VITE_: nunca se incluyen en el código del navegador.
export const DEFAULT_SITE_URL = 'https://tesorosinfantiles.netlify.app'
export const DEFAULT_GRAPH_VERSION = 'v27.0'
export const CALLBACK_PATH = '/.netlify/functions/meta-oauth-callback'

// Permisos que pide la configuración «Importar productos Abby» (Facebook Login for Business)
export const REQUIRED_SCOPES = ['pages_show_list', 'pages_read_engagement', 'pages_read_user_content']
export const OPTIONAL_SCOPES = ['catalog_management', 'business_management']

// Variables obligatorias para conectar (solo nombres: los valores nunca salen del servidor)
export const REQUIRED_ENV = ['META_APP_ID', 'META_APP_SECRET', 'META_CONFIG_ID', 'META_TOKEN_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'ADMIN_EMAILS']

const read = (env, name) => {
  const v = env?.[name]
  return typeof v === 'string' ? v.trim() : ''
}

export function loadConfig(env = process.env) {
  const site = (read(env, 'META_SITE_URL') || read(env, 'URL') || read(env, 'VITE_SITE_URL') || DEFAULT_SITE_URL).replace(/\/+$/, '')
  const version = read(env, 'META_GRAPH_VERSION') || DEFAULT_GRAPH_VERSION
  const missing = REQUIRED_ENV.filter((n) => !read(env, n))
  if (!read(env, 'SUPABASE_URL') && !read(env, 'VITE_SUPABASE_URL')) missing.push('SUPABASE_URL (o VITE_SUPABASE_URL)')
  return {
    appId: read(env, 'META_APP_ID'),
    appSecret: read(env, 'META_APP_SECRET'),
    configId: read(env, 'META_CONFIG_ID'),
    tokenKey: read(env, 'META_TOKEN_KEY'),
    pageId: read(env, 'META_PAGE_ID'),
    catalogId: read(env, 'META_CATALOG_ID'), // V7-M2: catálogo secundario (opcional)
    graphVersion: /^v\d+\.\d+$/.test(version) ? version : DEFAULT_GRAPH_VERSION,
    redirectUri: read(env, 'META_REDIRECT_URI') || `${site}${CALLBACK_PATH}`,
    siteUrl: site,
    supabaseUrl: read(env, 'SUPABASE_URL') || read(env, 'VITE_SUPABASE_URL'),
    serviceRoleKey: read(env, 'SUPABASE_SERVICE_ROLE_KEY'),
    adminEmails: read(env, 'ADMIN_EMAILS'),
    missing,
  }
}
