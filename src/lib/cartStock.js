// V7-3b — El stock de un producto se reparte entre TODAS sus variantes en el carrito.
// Antes (V6) el límite era por línea (producto + variante): con stock 3 se podían poner 3 «Rojo» y 3 «Azul».
// Funciones puras (sin React): las usan CartContext, la revalidación, el detalle y las tarjetas.

export const lineKey = (item) => `${item.id}__${item.variant || 'sin-variante'}`

const toInt = (v) => Math.max(0, Math.trunc(Number(v) || 0))

// Unidades del producto que ya hay en el carrito (todas sus variantes), opcionalmente sin contar una línea
export function productUnitsInCart(items = [], productId, exceptKey = null) {
  return items.reduce((sum, i) => (i.id === productId && lineKey(i) !== exceptKey ? sum + toInt(i.quantity) : sum), 0)
}

// Máximo que puede tener una línea concreta = stock − lo que ocupan las OTRAS variantes del mismo producto
export function maxForLine(items = [], item, stock = item?.stock) {
  return Math.max(0, toInt(stock) - productUnitsInCart(items, item.id, lineKey(item)))
}

// Unidades que todavía se pueden agregar del producto (sea cual sea la variante)
export function remainingForProduct(items = [], productId, stock) {
  return Math.max(0, toInt(stock) - productUnitsInCart(items, productId))
}

// Reparte el stock entre las líneas de un mismo producto en el orden del carrito (la primera agregada
// conserva su cantidad). Devuelve un Map lineKey → cantidad permitida (puede ser 0).
export function allocateStock(items = [], stockById = new Map()) {
  const left = new Map()
  const out = new Map()
  for (const item of items) {
    if (!stockById.has(item.id)) continue
    if (!left.has(item.id)) left.set(item.id, toInt(stockById.get(item.id)))
    const allowed = Math.min(toInt(item.quantity), left.get(item.id))
    out.set(lineKey(item), allowed)
    left.set(item.id, left.get(item.id) - allowed)
  }
  return out
}

// V7 · FASE 3: unidades a agregar desde el catálogo o el detalle (mínimo 1, sin pasar el stock que queda).
export const unitsToAdd = (stock, inCart, quantity = 1) => Math.max(1, Math.min(Math.trunc(Number(quantity)) || 1, Number(stock) - Number(inCart)))
