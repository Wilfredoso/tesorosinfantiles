// V7 · FASE 2: lógica de paginación (Tienda y, en la FASE 4, Productos del panel). Funciones puras.

export const STORE_PAGE_SIZES = [8, 12, 16, 24]
export const STORE_DEFAULT_PAGE_SIZE = 8

export const totalPagesFor = (total, size) => Math.max(1, Math.ceil(Math.max(0, total) / Math.max(1, size)))
export const clampPage = (page, totalPages) => Math.min(Math.max(1, Math.trunc(Number(page)) || 1), Math.max(1, totalPages))

// Números a mostrar con «…»: siempre la primera y la última, y las vecinas de la actual.
// pageItems(7, 15) → [1, '…', 5, 6, 7, 8, 9, '…', 15]
export function pageItems(current, totalPages, siblings = 2) {
  const total = Math.max(1, totalPages)
  const cur = clampPage(current, total)
  // Si caben todas (primera + última + vecinas + 2 «…»), se muestran todas
  if (total <= siblings * 2 + 5) return Array.from({ length: total }, (_, i) => i + 1)
  let start = Math.max(2, cur - siblings)
  let end = Math.min(total - 1, cur + siblings)
  // Mantener siempre la misma cantidad de botones (sin saltos al acercarse a los extremos)
  const span = siblings * 2
  if (cur - siblings <= 3) {
    start = 2
    end = Math.min(total - 1, 3 + span)
  }
  if (cur + siblings >= total - 2) {
    end = total - 1
    start = Math.max(2, total - 2 - span)
  }
  const out = [1]
  if (start > 2) out.push('…')
  for (let p = start; p <= end; p++) out.push(p)
  if (end < total - 1) out.push('…')
  out.push(total)
  return out
}

// { from, to, total, page, totalPages } → «Mostrando 9–16 de 114 productos»
export function pageRange(total, page, size) {
  const totalPages = totalPagesFor(total, size)
  const p = clampPage(page, totalPages)
  if (total <= 0) return { from: 0, to: 0, total: 0, page: 1, totalPages: 1 }
  const from = (p - 1) * size + 1
  return { from, to: Math.min(total, p * size), total, page: p, totalPages }
}

// Al cambiar la cantidad por página se mantiene a la vista el primer producto que se estaba viendo
export function pageKeepingFirst(page, oldSize, newSize) {
  const firstIndex = (Math.max(1, page) - 1) * oldSize // índice 0 del primer producto visible
  return Math.floor(firstIndex / newSize) + 1
}

export const validPageSize = (v, sizes = STORE_PAGE_SIZES, fallback = sizes[0]) => (sizes.includes(Number(v)) ? Number(v) : fallback)

// Preferencia de cantidad por página (se recuerda entre visitas; si no hay almacenamiento, no pasa nada)
export function readPageSizePref(key, sizes = STORE_PAGE_SIZES, fallback = sizes[0]) {
  try {
    return validPageSize(window.localStorage.getItem(key), sizes, fallback)
  } catch {
    return fallback
  }
}
export function savePageSizePref(key, size) {
  try {
    window.localStorage.setItem(key, String(size))
  } catch {
    /* sin almacenamiento */
  }
}
