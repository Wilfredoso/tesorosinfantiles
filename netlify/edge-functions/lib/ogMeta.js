// Módulo puro de metadatos Open Graph — sin dependencias de Netlify/Deno, 100% testeable.
// Lo usa product-og.js (la edge function) para construir y inyectar las etiquetas <head>
// de las rutas públicas: inicio (/), catálogo (/tienda) y producto (/producto/:id).
import { getPricing, offerSummary } from '../../../src/lib/pricing.js'

export const SITE_NAME = 'Tesoros Infantiles'
export const DEFAULT_SITE_URL = 'https://tesorosinfantiles.netlify.app'
export const DEFAULT_OG_IMAGE_PATH = '/og-default.png'
export const DEFAULT_FAVICON_PATH = '/favicon.svg'

export const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

export const cleanText = (value, max) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

// Imagen siempre con URL absoluta y https:// (WhatsApp/Facebook no resuelven rutas
// relativas ni aceptan http:// en sus previsualizaciones).
export function absoluteImage(src, siteUrl, fallbackPath = DEFAULT_OG_IMAGE_PATH) {
  const value = String(src ?? '').trim()
  if (/^https:\/\//i.test(value)) return value
  if (/^http:\/\//i.test(value)) return `${siteUrl}${fallbackPath}` // nunca http:// en og:image
  if (value.startsWith('/')) return `${siteUrl}${value}`
  return `${siteUrl}${fallbackPath}`
}

// ---------------------------------------------------------------------------
// Metadatos de un producto. Usa getPricing (misma lógica que el precio vigente
// en la tienda) para describir correctamente ofertas/promociones vencidas:
// una «En Oferta» caducada ya no dice «En Oferta» en la descripción.
// ---------------------------------------------------------------------------
export function buildProductMeta(product, { siteUrl = DEFAULT_SITE_URL, now = Date.now() } = {}) {
  const name = cleanText(product.name, 90) || SITE_NAME
  const pricing = getPricing(product, now)
  const summary = offerSummary(pricing)
  const description =
    cleanText(product.description, 200) ||
    (summary
      ? `${name} — ${summary}. Juguetes, libros y aprendizaje para niños en ${SITE_NAME}.`
      : `${name}. Juguetes, libros y aprendizaje para niños en ${SITE_NAME}.`)
  return {
    title: `${name} | ${SITE_NAME}`,
    ogTitle: name,
    description,
    image: absoluteImage(product.images?.[0], siteUrl),
    imageAlt: name,
    url: `${siteUrl}/producto/${product.id}`,
    type: 'website',
  }
}

const SITE_DESCRIPTION =
  'Juguetes, libros, material escolar y experiencias de aprendizaje para acompañar a cada niño y niña en su desarrollo.'

// Metadatos de las páginas de sitio (inicio y catálogo), con la imagen OG
// configurada por el administrador si existe, o el og-default.png de respaldo.
export function buildSiteMeta(settings, { path = '/', siteUrl = DEFAULT_SITE_URL } = {}) {
  const isTienda = path === '/tienda'
  const title = isTienda ? `Catálogo | ${SITE_NAME}` : SITE_NAME
  const ogTitle = isTienda ? 'Catálogo' : SITE_NAME
  return {
    title,
    ogTitle,
    description: SITE_DESCRIPTION,
    image: absoluteImage(settings?.site_og_image_url, siteUrl),
    imageAlt: SITE_NAME,
    url: `${siteUrl}${isTienda ? '/tienda' : '/'}`,
    type: 'website',
  }
}

const OG_TAGS_RE = /<meta\s+[^>]*?(?:property|name)=["'](?:og:|twitter:)[^"']*["'][^>]*>\s*/gi
const CANONICAL_RE = /<link\s+[^>]*?rel=["']canonical["'][^>]*>\s*/gi
const FAVICON_RE = /<link\s+[^>]*?rel=["']icon["'][^>]*>\s*/gi

// Inyecta título, descripción, canonical, OG/Twitter y (opcionalmente) un favicon
// dinámico en el <head> del index.html. meta.favicon es opcional: sin valor se deja
// el favicon.svg estático que ya trae index.html.
export function injectMeta(html, meta) {
  if (!/<\/head>/i.test(html)) return html
  const e = escapeHtml
  const tags = [
    `<link rel="canonical" href="${e(meta.url)}" />`,
    `<meta property="og:type" content="${e(meta.type || 'website')}" />`,
    `<meta property="og:site_name" content="${e(SITE_NAME)}" />`,
    `<meta property="og:locale" content="es_LA" />`,
    `<meta property="og:title" content="${e(meta.ogTitle)}" />`,
    `<meta property="og:description" content="${e(meta.description)}" />`,
    `<meta property="og:image" content="${e(meta.image)}" />`,
    `<meta property="og:image:alt" content="${e(meta.imageAlt)}" />`,
    `<meta property="og:url" content="${e(meta.url)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${e(meta.ogTitle)}" />`,
    `<meta name="twitter:description" content="${e(meta.description)}" />`,
    `<meta name="twitter:image" content="${e(meta.image)}" />`,
  ]
  if (meta.favicon) {
    tags.push(`<link rel="icon" href="${e(meta.favicon)}" />`)
  }
  const tagsHtml = tags.join('\n    ')

  // Los reemplazos usan funciones: un valor con "$&" o "$1" no se interpreta como patrón.
  let out = html
    .replace(OG_TAGS_RE, () => '')
    .replace(CANONICAL_RE, () => '')
    .replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${e(meta.title)}</title>`)
    .replace(/<meta\s+name=["']description["'][^>]*>/i, () => `<meta name="description" content="${e(meta.description)}" />`)
  if (meta.favicon) {
    out = out.replace(FAVICON_RE, () => '')
  }
  return out.replace(/<\/head>/i, () => `    ${tagsHtml}\n  </head>`)
}
