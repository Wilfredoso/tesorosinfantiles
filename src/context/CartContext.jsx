import React, { createContext, useContext, useEffect, useReducer } from 'react'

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

function cartKey(item) {
  return `${item.id}__${item.variant || 'sin-variante'}`
}

function reducer(state, action) {
  switch (action.type) {
    case 'ADD_ITEM': {
      const incoming = action.payload
      const key = cartKey(incoming)
      const existing = state.items.find((i) => cartKey(i) === key)

      if (existing) {
        const newQty = Math.min(existing.quantity + incoming.quantity, incoming.stock)
        return {
          items: state.items.map((i) =>
            cartKey(i) === key ? { ...i, quantity: newQty } : i
          ),
        }
      }
      return { items: [...state.items, incoming] }
    }
    case 'UPDATE_QUANTITY': {
      return {
        items: state.items.map((i) =>
          cartKey(i) === action.payload.key
            ? { ...i, quantity: Math.max(1, Math.min(action.payload.quantity, i.stock)) }
            : i
        ),
      }
    }
    case 'REMOVE_ITEM': {
      return { items: state.items.filter((i) => cartKey(i) !== action.payload.key) }
    }
    case 'CLEAR_CART': {
      return { items: [] }
    }
    default:
      return state
  }
}

export function CartProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadInitialState)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  const addItem = (product, quantity, variant) => {
    dispatch({
      type: 'ADD_ITEM',
      payload: {
        id: product.id,
        name: product.name,
        price: product.price,
        image: product.images?.[0] || null,
        stock: product.stock,
        variant: variant || null,
        condition: product.condition || null,
        quantity,
      },
    })
  }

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
