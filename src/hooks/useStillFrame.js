import { useEffect, useState } from 'react'

// Primer fotograma de un GIF como imagen fija, para «reducir movimiento».
// Los GIF no se pueden pausar con CSS. Se intenta con <canvas>; si el navegador lo impide
// (p. ej. CORS), devuelve null y el llamador decide el respaldo.
export function useStillFrame(url, enabled) {
  const [still, setStill] = useState(null)

  useEffect(() => {
    setStill(null)
    if (!enabled || !url || typeof Image === 'undefined') return undefined
    let cancelled = false
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth
        canvas.height = img.naturalHeight
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(img, 0, 0)
        const data = canvas.toDataURL('image/jpeg', 0.85)
        if (!cancelled) setStill(data)
      } catch {
        /* sin acceso al lienzo: se queda como estaba */
      }
    }
    img.src = url
    return () => {
      cancelled = true
    }
  }, [url, enabled])

  return still
}
