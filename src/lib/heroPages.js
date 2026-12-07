// Páginas que pueden tener Hero y estados de publicación (V4, migración 011).
// Las claves son estables e independientes de los nombres visibles: 'inicio', 'promociones-ofertas'
// y el slug de cada categoría (categories.slug, migración 008).

export const HERO_KINDS = { BANNER: 'banner', HERO: 'hero' }

// V5-5: rutas de las páginas de edición (crear / editar) de un Hero o de un slide del banner
export const heroEditorPath = (kind, id = null) =>
  `${kind === HERO_KINDS.HERO ? '/admin/hero' : '/admin/hero/slides'}${id ? `/${id}/editar` : '/nuevo'}`

export const SYSTEM_PAGES = [
  { key: 'inicio', label: 'Inicio' },
  { key: 'promociones-ofertas', label: 'Promociones y Ofertas' },
]
export const PROMO_PAGE_KEY = 'promociones-ofertas'

export const STATUSES = [
  { value: 'draft', label: 'Borrador', help: 'Puede estar incompleto. Nunca se muestra al público.' },
  { value: 'ready', label: 'Preparado', help: 'Listo para publicar. Todavía no se muestra al público.' },
  { value: 'published', label: 'Publicado', help: 'Visible en la tienda si está activo y su fecha ya llegó.' },
]
export const STATUS_LABEL = Object.fromEntries(STATUSES.map((s) => [s.value, s.label]))

// Opciones de página para el editor: Inicio, Promociones y una por categoría (activa o no).
export function pageOptions(categories = []) {
  return [
    ...SYSTEM_PAGES,
    ...categories.map((c) => ({ key: c.slug, label: `Categoría: ${c.name}`, inactive: c.is_active === false })),
  ]
}

export function pageLabel(key, categories = []) {
  return pageOptions(categories).find((p) => p.key === key)?.label || key
}

// Página de la tienda a la que corresponde un Hero según la URL (/tienda?categoria=…|filtro=…)
export function storePageKey({ category, promoOnly }) {
  if (category) return category
  if (promoOnly) return PROMO_PAGE_KEY
  return null
}

// Estado que ve el administrador. «Programado» no existe en la base de datos: es Publicado + fecha futura.
export function displayStatus(slide, now = Date.now()) {
  if (slide.status === 'published' && slide.unpublish_at && new Date(slide.unpublish_at).getTime() <= now) return 'ended' // vence: pasa a Preparado
  if (slide.status === 'published' && slide.publish_at && new Date(slide.publish_at).getTime() > now) return 'scheduled'
  return slide.status
}

export const DISPLAY_STATUS_LABEL = { ...STATUS_LABEL, scheduled: 'Programado', ended: 'Finalizado' }

// Misma regla que public.v4_hero_is_public() en SQL. Devuelve { visible, reason } para explicar
// en administración por qué algo no se ve. (El público decide SIEMPRE el servidor, no esta función.)
export function visibility(slide, categories = [], now = Date.now()) {
  if (slide.status === 'draft') return { visible: false, reason: 'Es un borrador' }
  if (slide.status === 'ready') return { visible: false, reason: 'Está preparado, aún sin publicar' }
  if (!slide.is_active) return { visible: false, reason: 'Está desactivado' }
  if (slide.publish_at && new Date(slide.publish_at).getTime() > now) return { visible: false, reason: 'Programado: aún no llega su fecha' }
  if (slide.unpublish_at && new Date(slide.unpublish_at).getTime() <= now) return { visible: false, reason: 'Su fecha de fin ya pasó (pasa a Preparado)' }
  const cat = categories.find((c) => c.slug === slide.page_key)
  if (cat && cat.is_active === false) return { visible: false, reason: 'Su categoría está inactiva' }
  return { visible: true, reason: null }
}
