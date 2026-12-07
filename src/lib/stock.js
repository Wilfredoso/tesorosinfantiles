// V7-1 — Umbral de «Stock bajo» (fuente única). Sin React ni Supabase: se puede probar con node:test.
//   «Stock 0»    = stock exactamente 0.
//   «Stock bajo» = stock entero de 1 a N, donde N = store_settings.low_stock_max (1–99, por defecto 2).
// Lo usan el Dashboard (lista, conteo, etiqueta y disponibilidad) y StockBadge («¡Últimas N!»).
export const LOW_STOCK_DEFAULT = 2
export const LOW_STOCK_LIMITS = Object.freeze({ min: 1, max: 99 })

// Valor guardado → entero válido. Cualquier cosa inválida (vacío, decimal, fuera de rango) vuelve al defecto.
export function normalizeLowStockMax(value) {
  if (value === null || value === undefined || value === '') return LOW_STOCK_DEFAULT
  const n = Number(value)
  if (!Number.isInteger(n) || n < LOW_STOCK_LIMITS.min || n > LOW_STOCK_LIMITS.max) return LOW_STOCK_DEFAULT
  return n
}

// Validación del campo del formulario: devuelve el entero o null si no es aceptable (no se corrige en silencio).
export function parseLowStockInput(raw) {
  const text = String(raw ?? '').trim()
  if (!/^\d{1,2}$/.test(text)) return null
  const n = Number(text)
  return n >= LOW_STOCK_LIMITS.min && n <= LOW_STOCK_LIMITS.max ? n : null
}

const stockInt = (stock) => Math.trunc(Number(stock) || 0)

export function isLowStock(stock, max = LOW_STOCK_DEFAULT) {
  const s = stockInt(stock)
  return s >= 1 && s <= normalizeLowStockMax(max)
}

// «1 a 2», «1 a 1», «1 a 10» (el mismo formato de rango que muestra el campo «Stock bajo»)
export function lowStockRangeLabel(max = LOW_STOCK_DEFAULT) {
  return `1 a ${normalizeLowStockMax(max)}`
}
