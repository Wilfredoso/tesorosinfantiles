import toast from 'react-hot-toast'
import { useCart } from '../context/CartContext.jsx'
import { productUnitsInCart, unitsToAdd } from '../lib/cartStock.js'

// Agregar 1 unidad desde el catálogo. Respeta stock y la cantidad que ya hay en el carrito
// y avisa en vez de agregar en silencio.
// V7-3b: el stock se comparte entre todas las variantes del producto (antes era por línea).
// V7 · FASE 3: cantidad opcional (por defecto 1, como antes): el detalle agrega la «Cantidad de pedido».
export function useAddToCart() {
  const { items, addItem } = useCart()

  return function addFromCatalog(product, variant = null, quantity = 1) {
    if (product.stock <= 0) {
      toast.error('Sin stock disponible')
      return false
    }
    const inCart = productUnitsInCart(items, product.id) // todas las variantes
    if (inCart >= product.stock) {
      toast.error('Ya tienes en el carrito todo el stock disponible')
      return false
    }
    addItem(product, unitsToAdd(product.stock, inCart, quantity), variant)
    toast.success(`${product.name} agregado al carrito`)
    return true
  }
}
