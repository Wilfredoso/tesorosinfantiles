import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import Modal from '../UI/Modal.jsx'
import usePrefersReducedMotion from '../../hooks/usePrefersReducedMotion.js'

// V5-6 — Imagen ampliada de un producto con carrusel de TODAS sus imágenes (en su orden).
// Reutiliza Modal: Escape cierra, foco atrapado dentro, el foco vuelve a la imagen al cerrar y el
// fondo no se desplaza. Navegación: botones anterior/siguiente, flechas ← → del teclado, deslizar en
// pantallas táctiles y puntos indicadores. Con «reducir movimiento» no hay transición.
const SWIPE_PX = 40

export default function ProductLightbox({ images = [], name = '', startIndex = 0, onClose }) {
  const list = images.filter(Boolean)
  const count = list.length
  const [index, setIndex] = useState(Math.min(Math.max(startIndex, 0), Math.max(count - 1, 0)))
  const reduced = usePrefersReducedMotion()
  const swipe = useRef(null)

  const go = useCallback((delta) => setIndex((i) => (count ? (i + delta + count) % count : 0)), [count])

  // ← → con el diálogo abierto (Escape y Tab los gestiona Modal)
  useEffect(() => {
    if (count < 2) return undefined
    const onKey = (e) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        go(-1)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        go(1)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [count, go])

  // Precarga de las imágenes vecinas para que el cambio sea inmediato
  useEffect(() => {
    if (count < 2) return
    for (const k of [index - 1, index + 1]) {
      const img = new Image()
      img.src = list[(k + count) % count]
    }
  }, [index, count]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!count) return null

  const onPointerDown = (e) => {
    if (e.pointerType === 'mouse') return
    swipe.current = { x: e.clientX, y: e.clientY }
  }
  const onPointerUp = (e) => {
    const s = swipe.current
    swipe.current = null
    if (!s || count < 2) return
    const dx = e.clientX - s.x
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(e.clientY - s.y)) go(dx < 0 ? 1 : -1)
  }

  const navBtn =
    'absolute top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow-lg transition hover:bg-white focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-coral-500'

  return (
    <Modal
      onClose={onClose}
      label={`Imágenes de ${name}`}
      overlayClassName="fixed inset-0 z-[60] flex items-center justify-center bg-ink/90 p-2 sm:p-6"
      panelClassName="relative flex max-h-full w-full max-w-5xl flex-col items-center gap-3 outline-none"
    >
      <div className="flex w-full items-center justify-between gap-3 text-white">
        <p className="min-w-0 truncate text-sm font-semibold">
          {name}
          {count > 1 && (
            <span className="ml-2 font-normal text-white/70" aria-live="polite" data-testid="lightbox-counter">
              Imagen {index + 1} de {count}
            </span>
          )}
        </p>
        <button
          type="button"
          onClick={onClose}
          data-autofocus
          aria-label="Cerrar"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-coral-500"
        >
          <X size={22} aria-hidden="true" />
        </button>
      </div>

      <div className="relative flex w-full touch-pan-y select-none items-center justify-center" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => (swipe.current = null)}>
        <img
          key={index}
          src={list[index]}
          alt={`${name}, imagen ${index + 1} de ${count}`}
          draggable={false}
          data-testid="lightbox-image"
          className={`max-h-[calc(100vh-11rem)] max-w-full rounded-2xl bg-white object-contain sm:max-h-[calc(100vh-12rem)] ${reduced ? '' : 'animate-[lightbox-in_200ms_ease-out]'}`}
        />
        {count > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Imagen anterior" className={`${navBtn} left-1 sm:left-2`}>
              <ChevronLeft size={24} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Imagen siguiente" className={`${navBtn} right-1 sm:right-2`}>
              <ChevronRight size={24} aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {count > 1 && (
        <div className="flex flex-wrap justify-center gap-2" role="group" aria-label="Elegir imagen">
          {list.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Ver imagen ${i + 1}`}
              aria-current={i === index ? 'true' : undefined}
              className={`h-3 w-3 rounded-full transition focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-coral-500 ${
                i === index ? 'bg-white' : 'bg-white/40 hover:bg-white/70'
              }`}
            />
          ))}
        </div>
      )}
    </Modal>
  )
}
