import { useCallback, useEffect, useRef, useState } from 'react'
import { useCart } from '../context/CartContext.jsx'
import { fetchProductsByIds, revalidateItems, itemsDiffer } from '../lib/cartRevalidation.js'

// auto = true: valida al montar la página (abrir /carrito o /pedido).
// revalidate() también se llama justo antes de enviar el pedido.
export function useCartRevalidation({ auto = false } = {}) {
  const { items, replaceItems } = useCart()
  const itemsRef = useRef(items)
  itemsRef.current = items
  const [checking, setChecking] = useState(false)
  const [changes, setChanges] = useState([])
  const [verifyFailed, setVerifyFailed] = useState(false)

  const revalidate = useCallback(async () => {
    const initial = itemsRef.current
    if (!initial.length) return { ok: true, items: initial, changes: [], blocked: [] }
    setChecking(true)
    const ids = [...new Set(initial.map((i) => i.id))]
    const { data, error } = await fetchProductsByIds(ids)
    setChecking(false)
    if (error) {
      // Sin conexión: no se puede verificar. El servidor volverá a validar al guardar el pedido.
      console.warn('No se pudo revalidar el carrito:', error)
      setVerifyFailed(true)
      return { ok: false, items: initial, changes: [], blocked: [] }
    }
    setVerifyFailed(false)
    const result = revalidateItems(itemsRef.current, data) // con las líneas más recientes
    if (itemsDiffer(itemsRef.current, result.items)) replaceItems(result.items)
    if (result.changes.length) setChanges((prev) => [...prev, ...result.changes])
    return { ok: true, ...result }
  }, [replaceItems])

  useEffect(() => {
    if (auto) revalidate()
    // solo al montar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const dismiss = useCallback(() => setChanges([]), [])
  const blocked = items.filter((i) => i.unavailable)

  return { revalidate, checking, changes, dismiss, blocked, verifyFailed }
}
