import React, { createContext, useContext, useEffect, useReducer } from 'react'
import { cartKey, cartReducer, toCartLine } from '../lib/cartReducer.js'

// V7-3b: toCartLine y cartReducer viven en lib/cartReducer.js (sin React); se reexportan por compatibilidad
export { cartReducer, toCartLine }

const CartContext = createContext(null)
const STORAGE_KEY = 'tesoros-infantiles-cart'

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw)
  } catch (err) {
    console.warn('No se pudo leer el carrito guardado', err)
  }
  return { items: [] }
}

export function CartProvider({ children }) {
  const [state, dispatch] = useReducer(cartReducer, undefined, loadInitialState)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  // La línea guarda el precio VIGENTE en este momento (oferta/promoción incluida) y, aparte, el
  // precio habitual y la nota de la oferta. Se vuelve a validar al abrir el carrito y al enviar.
  const addItem = (product, quantity, variant) => {
    dispatch({ type: 'ADD_ITEM', payload: toCartLine(product, quantity, variant) })
  }

  const replaceItems = (items) => dispatch({ type: 'REPLACE_ITEMS', payload: items })

  const updateQuantity = (item, quantity) =>
    dispatch({ type: 'UPDATE_QUANTITY', payload: { key: cartKey(item), quantity } })

  const removeItem = (item) =>
    dispatch({ type: 'REMOVE_ITEM', payload: { key: cartKey(item) } })

  const clearCart = () => dispatch({ type: 'CLEAR_CART' })

  const totalItems = state.items.reduce((sum, i) => sum + i.quantity, 0)
  const totalPrice = state.items.reduce((sum, i) => sum + i.quantity * i.price, 0)

  return (
    <CartContext.Provider
      value={{
        items: state.items,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        replaceItems,
        totalItems,
        totalPrice,
        cartKey,
      }}
    >
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart debe usarse dentro de CartProvider')
  return ctx
}
