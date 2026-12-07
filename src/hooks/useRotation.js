import { useCallback, useEffect, useState } from 'react'

// Índice que avanza solo cada `intervalMs` mientras `enabled`. Cualquier cambio de índice
// (incluso manual) reinicia el temporizador, así el usuario nunca pierde el slide que eligió.
export function useRotation({ count, intervalMs, enabled }) {
  const [rawIndex, setIndex] = useState(0)
  const index = count > 0 ? rawIndex % count : 0

  useEffect(() => {
    if (!enabled || count < 2) return undefined
    const timer = setTimeout(() => setIndex((i) => (i + 1) % count), intervalMs)
    return () => clearTimeout(timer)
  }, [enabled, count, intervalMs, index])

  const goTo = useCallback((i) => setIndex(count ? ((i % count) + count) % count : 0), [count])
  const next = useCallback(() => goTo(index + 1), [goTo, index])
  const prev = useCallback(() => goTo(index - 1), [goTo, index])

  return { index, goTo, next, prev }
}
