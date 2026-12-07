// V7-3 — Cantidad del detalle de producto. Funciones puras (sin React): se prueban con node:test.

// Unidades que todavía se pueden agregar a la misma línea del carrito (producto + variante).
// Es el mismo límite que aplica CartContext (por línea, hasta el stock del producto).
export function availableToAdd(stock, inCart = 0) {
  const s = Math.max(0, Math.trunc(Number(stock) || 0))
  const c = Math.max(0, Math.trunc(Number(inCart) || 0))
  return Math.max(0, s - c)
}

// Valor escrito → entero válido entre 1 y `available`.
// Vacío, 0, negativo o texto → 1; decimales → parte entera; mayor que lo disponible → lo disponible.
// Con available = 0 devuelve 0 (no se puede agregar nada).
export function clampQuantity(raw, available) {
  const max = Math.max(0, Math.trunc(Number(available) || 0))
  if (max === 0) return 0
  const n = Math.trunc(Number(String(raw ?? '').trim().replace(',', '.')))
  if (!Number.isFinite(n) || n < 1) return 1
  return Math.min(n, max)
}
