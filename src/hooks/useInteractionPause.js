import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

// Pausa los carruseles / barras rotativas mientras el usuario interactúa:
//  - mouse encima (solo punteros "mouse": en táctil el "hover" se queda pegado tras un toque);
//  - foco por teclado dentro (:focus-visible). Un clic con el mouse NO deja el carrusel pausado.
// Mouse y foco son estados separados: salir con el mouse no reanuda si el foco sigue dentro.
//
// V5-4 — idleResumeMs (opcional): si el cursor se queda QUIETO encima durante ese tiempo, deja de
// contar como interacción y la rotación puede reanudarse aunque siga encima. Cualquier movimiento
// real, clic, rueda o tecla dentro vuelve a pausar y reinicia la cuenta. Sin la opción (PromoBar),
// el comportamiento es exactamente el de V4. El foco de teclado no caduca nunca.
export default function useInteractionPause({ idleResumeMs = null } = {}) {
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [idle, setIdle] = useState(false)
  const timer = useRef(null)
  const last = useRef(null)

  const stop = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = null
  }, [])
  // Reinicia la cuenta de inactividad del cursor
  const arm = useCallback(() => {
    stop()
    setIdle(false)
    if (idleResumeMs) timer.current = setTimeout(() => setIdle(true), idleResumeMs)
  }, [idleResumeMs, stop])

  useEffect(() => stop, [stop])

  const handlers = useMemo(
    () => ({
      onPointerEnter: (e) => {
        if (e.pointerType !== 'mouse') return
        setHovered(true)
        last.current = { x: e.clientX, y: e.clientY }
        arm()
      },
      onPointerLeave: (e) => {
        if (e.pointerType !== 'mouse') return
        setHovered(false)
        stop()
        setIdle(false)
      },
      ...(idleResumeMs
        ? {
            // Solo cuenta el movimiento REAL (algunos navegadores emiten movimientos sintéticos de 0 px
            // cuando el contenido cambia bajo un cursor quieto, p. ej. al pasar de slide)
            onPointerMove: (e) => {
              if (e.pointerType !== 'mouse') return
              const p = last.current
              if (p && p.x === e.clientX && p.y === e.clientY) return
              last.current = { x: e.clientX, y: e.clientY }
              setHovered(true)
              arm()
            },
            onPointerDownCapture: (e) => e.pointerType === 'mouse' && arm(),
            onWheelCapture: () => arm(),
            onKeyDownCapture: () => arm(),
          }
        : {}),
      onFocusCapture: (e) => {
        let visible = true
        try {
          visible = e.target.matches(':focus-visible')
        } catch {
          /* selector no soportado: se asume foco de teclado */
        }
        setFocused(visible)
      },
      onBlurCapture: (e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false)
      },
    }),
    [arm, stop, idleResumeMs]
  )

  return { interacting: (hovered && !idle) || focused, idle, handlers }
}
