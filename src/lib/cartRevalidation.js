// Revalidación del carrito contra los productos actuales de la base de datos.
// El carrito guarda el precio del momento en que se agregó; una oferta puede haber empezado,
// cambiado o vencido desde entonces. Se ejecuta al abrir /carrito, al abrir /pedido y justo
// antes de enviar el pedido. El servidor valida de nuevo al guardarlo (trigger de la 009).
import { supabase } from './supabase.js'
import { toCartLine } from './cartReducer.js'
import { formatBs } from './whatsapp.js'
import { allocateStock } from './cartStock.js'

export async function fetchProductsByIds(ids) {
  if (!ids.length) return { data: [], error: null }
  // La RLS pública solo devuelve productos activos: los demás se consideran no disponibles.
  const { data, error } = await supabase.from('products').select('*').in('id', ids)
  return { data: data || [], error }
}

const sameMoney = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.005

// Devuelve { items, changes, blocked }.
//   changes: avisos para el cliente [{ key, name, kind: 'price'|'stock'|'unavailable', message }]
//   blocked: líneas que no se pueden comprar ahora (producto desactivado/eliminado o sin stock)
export function revalidateItems(items, freshProducts, now = Date.now()) {
  const byId = new Map(freshProducts.map((p) => [p.id, p]))
  // V7-3b: el stock se reparte entre todas las variantes del producto, en el orden del carrito
  const allowed = allocateStock(
    items.filter((i) => byId.has(i.id) && Number(byId.get(i.id).stock) > 0),
    new Map(freshProducts.map((p) => [p.id, p.stock])),
  )
  const linesOf = (id) => items.filter((i) => i.id === id).length
  const label = (item) => (item.variant ? `${item.name} (${item.variant})` : item.name)
  const changes = []
  const next = items.map((item) => {
    const key = `${item.id}__${item.variant || 'sin-variante'}`
    const product = byId.get(item.id)

    if (!product) {
      changes.push({ key, name: item.name, kind: 'unavailable', message: `«${item.name}» ya no está disponible.` })
      return { ...item, unavailable: true }
    }
    if (Number(product.stock) <= 0) {
      changes.push({ key, name: item.name, kind: 'unavailable', message: `«${item.name}» está agotado.` })
      return { ...item, ...toCartLine(product, item.quantity, item.variant, now), stock: 0, unavailable: true }
    }

    const shared = linesOf(item.id) > 1 // el mismo producto con varias variantes en el carrito
    const quantity = allowed.get(key) ?? Math.min(item.quantity, Number(product.stock))
    if (quantity < 1) {
      // Las variantes anteriores del carrito ya ocupan todo el stock del producto
      changes.push({
        key,
        name: item.name,
        kind: 'stock',
        message: `«${label(item)}»: el stock de este producto ya está en otras variantes de tu carrito. Quita esta línea o reduce las otras.`,
      })
      return { ...item, ...toCartLine(product, item.quantity, item.variant, now), unavailable: true }
    }
    const line = toCartLine(product, quantity, item.variant, now) // sin flag `unavailable`: queda disponible otra vez

    if (!sameMoney(item.price, line.price)) {
      changes.push({
        key,
        name: item.name,
        kind: 'price',
        message: `«${item.name}»: el precio cambió de ${formatBs(item.price)} a ${formatBs(line.price)}.`,
      })
    }
    if (quantity < item.quantity) {
      changes.push({
        key,
        name: item.name,
        kind: 'stock',
        message: shared
          ? `«${label(item)}»: el stock (${product.stock}) se comparte entre las variantes; para esta quedan ${quantity} ${quantity === 1 ? 'unidad' : 'unidades'}. Ajustamos tu cantidad.`
          : `«${item.name}»: solo hay ${quantity} ${quantity === 1 ? 'unidad' : 'unidades'}; ajustamos tu cantidad.`,
      })
    }
    return line
  })

  return { items: next, changes, blocked: next.filter((i) => i.unavailable) }
}

const itemsDiffer = (a, b) => JSON.stringify(a) !== JSON.stringify(b)
export { itemsDiffer }
