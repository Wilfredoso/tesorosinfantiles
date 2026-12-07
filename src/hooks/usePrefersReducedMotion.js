import { useEffect, useState } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'
const read = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches

// true si el usuario pidió menos movimiento en su sistema operativo
export default function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(read)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined
    const mq = window.matchMedia(QUERY)
    const onChange = () => setReduced(mq.matches)
    onChange()
    if (mq.addEventListener) mq.addEventListener('change', onChange)
    else mq.addListener?.(onChange) // Safari antiguo
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange)
      else mq.removeListener?.(onChange)
    }
  }, [])

  return reduced
}
