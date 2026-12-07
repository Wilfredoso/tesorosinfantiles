// Utilidades de categorías. El slug estable vive en categories.slug (migración 008);
// el nombre visible puede cambiar sin romper las URLs.

// Slugs antiguos (calculados desde el nombre en V3) que aún pueden existir en enlaces
// compartidos, favoritos o mensajes. Se redirigen al slug actual.
export const LEGACY_SLUG_ALIASES = {
  'aprendizaje-y-desarrollo': 'aprendizaje-desarrollo',
}

const ACCENTS = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u', ñ: 'n' }

// Mismo criterio que public.v4_slugify() en SQL (solo se usa como respaldo si la fila no trae slug).
export function slugifyName(name = '') {
  const base = String(name)
    .trim()
    .toLowerCase()
    .replace(/[áéíóúüñ]/g, (c) => ACCENTS[c])
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (base === 'aprendizaje-y-desarrollo') return 'aprendizaje-desarrollo'
  return base
}

export function categorySlug(category) {
  if (!category) return ''
  return category.slug || slugifyName(category.name)
}

export function resolveCategorySlug(slug) {
  const clean = String(slug || '').trim().toLowerCase()
  return LEGACY_SLUG_ALIASES[clean] || clean
}

export const CATEGORY_BADGE_COLORS = {
  juguetes: 'bg-coral-100 text-coral-700',
  libros: 'bg-sky-100 text-sky-700',
  'material-escolar': 'bg-sun-100 text-sun-600',
  'aprendizaje-desarrollo': 'bg-mint-100 text-mint-600',
}
