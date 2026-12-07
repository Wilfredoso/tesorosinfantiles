import toast from 'react-hot-toast'
import { useCart } from '../context/CartContext.jsx'
import { productUnitsInCart } from '../lib/cartStock.js'

// Agregar 1 unidad desde el catálogo. Respeta stock y la cantidad que ya hay en el carrito
// y avisa en vez de agregar en silencio.
// V7-3b: el stock se comparte entre todas las variantes del producto (antes era por línea).
export function useAddToCart() {
  const { items, addItem } = useCart()

  return function addFromCatalog(product, variant = null) {
    if (product.stock <= 0) {
      toast.error('Sin stock disponible')
      return false
    }
    const inCart = productUnitsInCart(items, product.id) // todas las variantes
    if (inCart >= product.stock) {
      toast.error('Ya tienes en el carrito todo el stock disponible')
      return false
    }
    addItem(product, 1, variant)
    toast.success(`${product.name} agregado al carrito`)
    return true
  }
}
