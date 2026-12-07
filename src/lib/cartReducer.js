// V7-3b — Líneas y reductor del carrito, sin React (antes vivían en CartContext.jsx).
// Se separaron para poder probarlos con node:test; CartContext.jsx los sigue exportando igual.
import { getPricing, offerSummary } from './pricing.js'
import { lineKey, productUnitsInCart } from './cartStock.js'

// Línea del carrito a partir de un producto (precio vigente según pricing.js)
export function toCartLine(product, quantity, variant, now = Date.now()) {
  const pricing = getPricing(product, now)
  const onOffer = pricing.kind !== 'regular'
  return {
    id: product.id,
    name: product.name,
    price: pricing.unitPrice,
    regularPrice: onOffer ? pricing.regularPrice : null,
    offer: onOffer
      ? { kind: pricing.kind, percent: pricing.discountPercent, note: offerSummary(pricing) }
      : null,
    image: product.images?.[0] || null,
    stock: product.stock,
    variant: variant || null,
    condition: pricing.badgeCondition || null,
    quantity,
  }
}

export const cartKey = lineKey

// V7-3b: el stock se comparte entre todas las variantes del producto (no es por línea)
const room = (items, line, stock) => Math.max(0, Math.trunc(Number(stock) || 0) - productUnitsInCart(items, line.id, cartKey(line)))

export function cartReducer(state, action) {
  switch (action.type) {
    case 'ADD_ITEM': {
      const incoming = action.payload
      const key = cartKey(incoming)
      const existing = state.items.find((i) => cartKey(i) === key)

      const max = room(state.items, incoming, incoming.stock)
      // El stock recién leído del producto se copia a todas sus líneas (todas las variantes)
      const syncStock = (i) => (i.id === incoming.id ? { ...i, stock: incoming.stock } : i)

      if (existing) {
        // Sin espacio (las otras variantes ocupan el resto del stock): no se agrega nada
        if (max <= existing.quantity) return { items: state.items.map(syncStock) }
        const newQty = Math.min(existing.quantity + incoming.quantity, max)
        return {
          items: state.items.map((i) => (cartKey(i) === key ? { ...incoming, quantity: newQty } : syncStock(i))),
        }
      }
      const qty = Math.min(incoming.quantity, max)
      if (qty < 1) return state // ya no queda stock para otra variante
      return { items: [...state.items.map(syncStock), { ...incoming, quantity: qty }] }
    }
    case 'UPDATE_QUANTITY': {
      return {
        items: state.items.map((i) =>
          cartKey(i) === action.payload.key
            ? { ...i, quantity: Math.max(1, Math.min(action.payload.quantity, room(state.items, i, i.stock))) }
            : i
        ),
      }
    }
    case 'REMOVE_ITEM': {
      return { items: state.items.filter((i) => cartKey(i) !== action.payload.key) }
    }
    case 'REPLACE_ITEMS': {
      // Resultado de la revalidación (precios, condición, stock): reemplaza las líneas por las actualizadas
      return { items: action.payload }
    }
    case 'CLEAR_CART': {
      return { items: [] }
    }
    default:
      return state
  }
}
