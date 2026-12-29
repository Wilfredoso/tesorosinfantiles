// V7-3b — Regreso al catálogo conservando su estado (página, filtros, orden, búsqueda y precio).
// La Tienda guarda una «foto» de su estado en sessionStorage (por pestaña del navegador) cada vez que
// cambia. «← Regresar al catálogo» del detalle vuelve a esa misma dirección y la Tienda restaura la foto.
// El botón Atrás del navegador también la restaura. Entrar a la Tienda desde el menú empieza de cero.
const SNAPSHOT_KEY = 'tesoros-catalog-view'
const LAST_PRODUCT_KEY = 'tesoros-catalog-last-product'

function storage() {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null // navegación privada estricta, etc.
  }
}

const toPage = (v) => {
  const n = Math.trunc(Number(v))
  return Number.isFinite(n) && n >= 1 ? n : 1
}

// Normaliza la foto guardada; null si no existe o no es válida
export function normalizeSnapshot(raw) {
  if (!raw || typeof raw !== 'object') return null
  return {
    urlSearch: typeof raw.urlSearch === 'string' ? raw.urlSearch : '',
    search: typeof raw.search === 'string' ? raw.search : '',
    // V7 · FASE 1: filtro de edad en meses. Una foto guardada con el formato anterior (grupos) se ignora.
    age: raw.age && typeof raw.age === 'object' && ['min', 'range'].includes(raw.age.mode) ? { mode: raw.age.mode, min: raw.age.min ?? '', from: raw.age.from ?? '', to: raw.age.to ?? '' } : null,
    sort: typeof raw.sort === 'string' && raw.sort ? raw.sort : 'recientes',
    minPrice: typeof raw.minPrice === 'string' ? raw.minPrice : '',
    maxPrice: typeof raw.maxPrice === 'string' ? raw.maxPrice : '',
    page: toPage(raw.page),
    // V7 · FASE 2: cantidad por página (las fotos anteriores no la tienen: se usa la preferencia guardada)
    pageSize: [8, 12, 16, 24].includes(Number(raw.pageSize)) ? Number(raw.pageSize) : null,
  }
}

export function saveCatalogSnapshot(state) {
  try {
    storage()?.setItem(SNAPSHOT_KEY, JSON.stringify(normalizeSnapshot(state)))
  } catch {
    /* sin almacenamiento: el regreso usa /tienda */
  }
}

export function readCatalogSnapshot() {
  try {
    return normalizeSnapshot(JSON.parse(storage()?.getItem(SNAPSHOT_KEY) || 'null'))
  } catch {
    return null
  }
}

export function rememberOpenedProduct(id) {
  try {
    if (id) storage()?.setItem(LAST_PRODUCT_KEY, String(id))
  } catch {
    /* ignorar */
  }
}

export function readOpenedProduct() {
  try {
    return storage()?.getItem(LAST_PRODUCT_KEY) || null
  } catch {
    return null
  }
}

// Destino de «← Regresar al catálogo»: la misma dirección de la Tienda (categoría, búsqueda, oferta…)
// más el pedido de restaurar la foto y de volver a mostrar el producto que se abrió.
export function catalogReturnTarget(snapshot, productId) {
  return {
    to: { pathname: '/tienda', search: snapshot?.urlSearch || '' },
    state: { restoreCatalog: Boolean(snapshot), focusProduct: productId || null },
  }
}

// ¿Debe la Tienda restaurar la foto al montarse?
//   · se pidió desde «Regresar al catálogo» (state.restoreCatalog), o
//   · se llegó con Atrás/Adelante del navegador (POP),
// y la foto corresponde a la misma dirección (si la categoría o la búsqueda de la URL cambiaron, no).
export function shouldRestore(snapshot, { state, navigationType, search }) {
  if (!snapshot) return false
  if (!(state?.restoreCatalog || navigationType === 'POP')) return false
  return snapshot.urlSearch === (search || '')
}
