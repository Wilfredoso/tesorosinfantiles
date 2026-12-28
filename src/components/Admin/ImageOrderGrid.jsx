import React, { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Star, Trash2, Upload } from 'lucide-react'
import { makePrimary, moveImage } from '../../lib/imageOrder.js'

// V7-M5g: fotos del producto con orden. La primera es la principal.
// Se ordenan arrastrando (mouse, dedo o lápiz: eventos de puntero, no el arrastre nativo del navegador,
// que no funciona en pantallas táctiles) o con los botones ◀ ★ ▶. 🗑 quita la foto.
const DRAG_THRESHOLD = 6 // píxeles antes de empezar a arrastrar (un toque no mueve nada)

export default function ImageOrderGrid({ images, max, onChange, onRemove, onUpload, uploading = false, disabled = false }) {
  const tiles = useRef(new Map()) // url → elemento de la miniatura
  const drag = useRef(null) // { url, pointerId, x, y, active }
  const [dragging, setDragging] = useState(null) // url de la foto que se arrastra
  const [announce, setAnnounce] = useState('')
  const [focusNext, setFocusNext] = useState(null) // { url, action }
  const latest = useRef(images)
  latest.current = images
  const changeRef = useRef(onChange)
  changeRef.current = onChange

  // El foco sigue a la foto movida; si ese botón quedó desactivado, pasa al primer botón disponible.
  useEffect(() => {
    if (!focusNext) return
    const el = tiles.current.get(focusNext.url)
    const btn = el?.querySelector(`[data-action="${focusNext.action}"]:not([disabled])`) || el?.querySelector('button:not([disabled])')
    btn?.focus()
    setFocusNext(null)
  }, [focusNext, images])

  useEffect(() => () => drag.current?.off?.(), [])

  const apply = (next, url, action) => {
    onChange(next)
    setAnnounce(`Foto movida a la posición ${next.indexOf(url) + 1}${next.indexOf(url) === 0 ? ' (principal)' : ''}.`)
    if (action) setFocusNext({ url, action })
  }

  const move = (i, to, action) => apply(moveImage(images, i, to), images[i], action)

  // ---------- arrastrar y soltar ----------
  const indexAt = (x, y) => {
    let best = -1
    let bestDist = Infinity
    latest.current.forEach((u, i) => {
      const r = tiles.current.get(u)?.getBoundingClientRect()
      if (!r) return
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        best = i
        bestDist = -1
      } else if (bestDist >= 0) {
        const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2))
        if (d < bestDist && d < r.width) {
          best = i
          bestDist = d
        }
      }
    })
    return best
  }

  const onPointerDown = (url) => (e) => {
    if (disabled || images.length < 2 || (e.pointerType === 'mouse' && e.button !== 0)) return
    drag.current = { url, pointerId: e.pointerId, x: e.clientX, y: e.clientY, active: false }
    // Se escucha en la ventana: al reordenar, React mueve la miniatura en la página y el navegador
    // podría dejar de enviarle los eventos del puntero.
    const off = () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', endDrag)
      window.removeEventListener('pointercancel', endDrag)
    }
    drag.current.off = off
    window.addEventListener('pointermove', onPointerMove, { passive: false })
    window.addEventListener('pointerup', endDrag)
    window.addEventListener('pointercancel', endDrag)
  }

  const onPointerMove = (e) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    if (!d.active) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_THRESHOLD) return
      d.active = true
      setDragging(d.url)
    }
    e.preventDefault()
    const list = latest.current
    const from = list.indexOf(d.url)
    const to = indexAt(e.clientX, e.clientY)
    if (from !== -1 && to !== -1 && to !== from) changeRef.current(moveImage(list, from, to))
  }

  const endDrag = (e) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    drag.current = null
    d.off?.()
    if (d.active) {
      const pos = latest.current.indexOf(d.url) + 1
      setAnnounce(`Foto movida a la posición ${pos}${pos === 1 ? ' (principal)' : ''}.`)
    }
    setDragging(null)
  }

  const btn = 'flex h-7 flex-1 items-center justify-center rounded-lg text-ink/60 transition hover:bg-ink/5 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-coral-500 disabled:opacity-25 disabled:hover:bg-transparent'

  return (
    <div>
      <ol className="mb-2 flex flex-wrap gap-3" data-testid="product-images-grid" aria-label="Fotos del producto, en orden">
        {images.map((url, i) => {
          const n = i + 1
          const last = i === images.length - 1
          return (
            <li
              key={url}
              ref={(el) => (el ? tiles.current.set(url, el) : tiles.current.delete(url))}
              data-testid="product-image-tile"
              data-url={url}
              className={`w-24 rounded-xl bg-white p-1 ring-1 transition ${dragging === url ? 'z-10 scale-105 opacity-80 shadow-lg ring-coral-400' : i === 0 ? 'ring-coral-300' : 'ring-ink/10'}`}
            >
              <div
                className={`relative h-[5.5rem] w-full select-none overflow-hidden rounded-lg ${images.length > 1 && !disabled ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
                style={{ touchAction: images.length > 1 && !disabled ? 'none' : 'auto' }}
                onPointerDown={onPointerDown(url)}
                title={images.length > 1 ? 'Arrastra para cambiar el orden' : undefined}
              >
                <img src={url} alt={`Foto ${n}${i === 0 ? ' (principal)' : ''}`} draggable={false} className="pointer-events-none h-full w-full object-cover" />
                <span className="absolute left-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-ink/70 px-1 text-[11px] font-bold text-white" aria-hidden="true">
                  {n}
                </span>
                {i === 0 && (
                  <span className="absolute inset-x-1 bottom-1 rounded-full bg-coral-500 py-0.5 text-center text-[10px] font-bold text-white" data-testid="product-image-primary">
                    Principal
                  </span>
                )}
              </div>
              <div className="mt-1 flex gap-0.5">
                <button type="button" data-action="left" disabled={disabled || i === 0} onClick={() => move(i, i - 1, 'left')} aria-label={`Mover la foto ${n} a la izquierda`} title="Mover a la izquierda" className={btn}>
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
                <button type="button" data-action="primary" disabled={disabled || i === 0} onClick={() => apply(makePrimary(images, i), url, 'primary')} aria-label={`Hacer principal la foto ${n}`} title="Hacer principal" className={btn}>
                  <Star size={14} aria-hidden="true" className={i === 0 ? 'fill-coral-400 text-coral-500' : ''} />
                </button>
                <button type="button" data-action="right" disabled={disabled || last} onClick={() => move(i, i + 1, 'right')} aria-label={`Mover la foto ${n} a la derecha`} title="Mover a la derecha" className={btn}>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
                <button type="button" data-action="remove" disabled={disabled} onClick={() => onRemove(url)} aria-label={`Quitar la foto ${n}`} title="Quitar" className={`${btn} hover:!text-coral-700`}>
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            </li>
          )
        })}
        {images.length < max && (
          <li>
            <label className="flex h-[7.5rem] w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-ink/20 text-ink/40 transition focus-within:border-coral-500 hover:border-coral-400">
              <Upload size={18} aria-hidden="true" />
              <span className="text-[11px]">{uploading ? 'Subiendo…' : 'Agregar'}</span>
              <span className="sr-only">Agregar imágenes</span>
              <input data-testid="product-images-input" type="file" accept="image/*" multiple onChange={onUpload} disabled={uploading} className="sr-only" />
            </label>
          </li>
        )}
      </ol>
      <p className="sr-only" aria-live="polite" data-testid="product-images-announce">
        {announce}
      </p>
    </div>
  )
}
