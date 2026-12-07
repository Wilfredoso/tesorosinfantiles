import { categorySlug } from './categories.js'
import { getPricing } from './pricing.js'

// Filtros y orden del catálogo (V5-7: extraídos de Store.jsx SIN cambios de comportamiento).
// Única fuente de verdad para la Tienda y para el catálogo PDF («Catálogo con filtros actuales»),
// así ambos devuelven exactamente los mismos productos.
//   filters: { search, category, ages, promoOnly, minPrice, maxPrice, sort }
export const EMPTY_FILTERS = { search: '', category: '', ages: [], promoOnly: false, minPrice: '', maxPrice: '', sort: 'recientes' }

export function filterCatalog(products, filters = EMPTY_FILTERS, now = Date.now()) {
  const { search, category, ages = [], promoOnly, minPrice, maxPrice, sort } = { ...EMPTY_FILTERS, ...filters }
  let list = [...(products || [])]

  if (search) {
    const q = search.toLowerCase()
    list = list.filter((p) => p.name.toLowerCase().includes(q))
  }
  if (category) {
    list = list.filter((p) => categorySlug(p.category) === category)
  }
  if (ages.length) {
    list = list.filter((p) => (p.age_groups || []).some((a) => ages.includes(a)))
  }
  // Solo ofertas/promociones VIGENTES (las vencidas no cuentan)
  if (promoOnly) list = list.filter((p) => getPricing(p, now).kind !== 'regular')

  // Rango y orden por el precio que realmente paga el cliente (con oferta/promoción vigente)
  const unit = (p) => getPricing(p, now).unitPrice
  if (minPrice) list = list.filter((p) => unit(p) >= Number(minPrice))
  if (maxPrice) list = list.filter((p) => unit(p) <= Number(maxPrice))

  if (sort === 'precio-asc') list.sort((a, b) => unit(a) - unit(b))
  if (sort === 'precio-desc') list.sort((a, b) => unit(b) - unit(a))

  return list
}

// ¿Hay algún filtro activo? (el orden no cuenta como filtro)
export const hasActiveFilters = (f = {}) =>
  Boolean(f.search || f.category || f.ages?.length || f.promoOnly || f.minPrice || f.maxPrice)
