// V7 · FASE 4: Administración → Productos — filtros, orden, estado en la dirección de la página y consultas
// paginadas a Supabase. Funciones puras (salvo las que reciben el cliente) para poder probarlas.

export const ADMIN_PAGE_SIZES = [10, 20, 50, 100]
export const ADMIN_DEFAULT_PAGE_SIZE = 20
export const NO_CATEGORY = 'sin' // ?categoria=sin → productos sin categoría

export const ADMIN_SORTS = [
  { id: 'recientes', label: 'Más recientes', column: 'created_at', ascending: false },
  { id: 'nombre', label: 'Nombre A–Z', column: 'name', ascending: true },
  { id: 'precio-asc', label: 'Precio: menor a mayor', column: 'price', ascending: true },
  { id: 'precio-desc', label: 'Precio: mayor a menor', column: 'price', ascending: false },
  { id: 'stock', label: 'Stock: menor a mayor', column: 'stock', ascending: true },
]
export const ADMIN_STATUS = [
  { id: '', label: 'Todos' },
  { id: 'activos', label: 'Activos' },
  { id: 'inactivos', label: 'Inactivos' },
]
export const ADMIN_STOCK = [
  { id: '', label: 'Todo el stock' },
  { id: 'agotados', label: 'Agotados' },
  { id: 'bajo', label: 'Stock bajo' },
]
// Condiciones antiguas incluidas en cada filtro (mismo criterio que la migración 031)
const CONDITION_ALIASES = { 'En Oferta': ['En Oferta', 'Oferta Nuevo'], 'En Promoción': ['En Promoción', 'Oferta Usado'] }
export const conditionValues = (c) => CONDITION_ALIASES[c] || (c ? [c] : [])

// ---------- Estado ↔ dirección de la página ----------
const pick = (v, list, fallback = '') => (list.includes(v) ? v : fallback)
export function readAdminView(params, conditions = []) {
  const get = (k) => params.get(k) || ''
  const size = Number(get('por'))
  return {
    search: get('buscar'),
    category: get('categoria'),
    status: pick(get('estado'), ['activos', 'inactivos']),
    condition: pick(get('condicion'), conditions),
    stock: pick(get('stock'), ['agotados', 'bajo']),
    sort: pick(get('orden'), ADMIN_SORTS.map((s) => s.id), 'recientes'),
    page: Math.max(1, Math.trunc(Number(get('pagina'))) || 1),
    pageSize: ADMIN_PAGE_SIZES.includes(size) ? size : null,
  }
}

// Escribe la vista en la dirección (solo lo que no es el valor por defecto) y conserva lo demás (p. ej. ?tab=)
export function writeAdminView(params, view) {
  const next = new URLSearchParams(params)
  const set = (k, v, def = '') => (v && v !== def ? next.set(k, String(v)) : next.delete(k))
  set('buscar', view.search?.trim())
  set('categoria', view.category)
  set('estado', view.status)
  set('condicion', view.condition)
  set('stock', view.stock)
  set('orden', view.sort, 'recientes')
  set('pagina', view.page > 1 ? view.page : '')
  set('por', view.pageSize && view.pageSize !== ADMIN_DEFAULT_PAGE_SIZE ? view.pageSize : '')
  return next
}

// ---------- Consultas ----------
// «%» y «_» se buscan como texto (no como comodines)
export const escapeLike = (s) => String(s).replace(/[\\%_]/g, (m) => `\\${m}`)

// Aplica los filtros comunes (tabla y cantidades) a una consulta de Supabase
export function applyAdminFilters(query, view, lowMax) {
  let q = query
  const search = view.search?.trim()
  if (search) q = q.ilike('name', `%${escapeLike(search)}%`)
  if (view.status === 'activos') q = q.eq('is_active', true)
  if (view.status === 'inactivos') q = q.eq('is_active', false)
  const conds = conditionValues(view.condition)
  if (conds.length === 1) q = q.eq('condition', conds[0])
  else if (conds.length > 1) q = q.in('condition', conds)
  if (view.stock === 'agotados') q = q.lte('stock', 0)
  if (view.stock === 'bajo') q = q.gte('stock', 1).lte('stock', Math.max(1, Number(lowMax) || 3))
  return q
}

export function applyCategory(query, category) {
  if (!category) return query
  return category === NO_CATEGORY ? query.is('category_id', null) : query.eq('category_id', category)
}

export const sortOf = (id) => ADMIN_SORTS.find((s) => s.id === id) || ADMIN_SORTS[0]

// Cantidades por categoría a partir de filas { category_id, total } (función 031) o de filas sueltas { category_id }
export function countsFromRows(rows = []) {
  const byCategory = {}
  let all = 0
  for (const r of rows) {
    const key = r.category_id || NO_CATEGORY
    const n = r.total === undefined ? 1 : Number(r.total) || 0
    byCategory[key] = (byCategory[key] || 0) + n
    all += n
  }
  return { all, byCategory }
}

// Parámetros de la función 031 con la vista actual
export const countsArgs = (view, lowMax) => ({
  p_search: view.search?.trim() || null,
  p_active: view.status === 'activos' ? true : view.status === 'inactivos' ? false : null,
  p_condition: view.condition || null,
  p_stock: view.stock || null,
  p_low_max: Math.max(1, Number(lowMax) || 3),
})
