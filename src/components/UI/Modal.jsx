import React, { useEffect, useRef } from 'react'

// Base accesible para diálogos: Escape, foco inicial, foco atrapado, devuelve el foco
// al cerrar y bloquea el scroll del fondo. Con diálogos apilados, Escape cierra el de arriba.
const stack = []
let scrollLocks = 0

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// V5-6: overlayClassName / panelClassName (opcionales) permiten otra apariencia —p. ej. el Lightbox de
// imágenes, oscuro y a pantalla completa— reutilizando toda la accesibilidad de esta base.
// label: nombre accesible cuando no hay un título visible al que apuntar con labelledBy.
export default function Modal({ onClose, labelledBy, label, size = 'max-w-xl', dismissible = true, overlayClassName = null, panelClassName = null, children }) {
  const dialogRef = useRef(null)
  const onCloseRef = useRef(onClose)
  const dismissibleRef = useRef(dismissible)
  onCloseRef.current = onClose
  dismissibleRef.current = dismissible

  useEffect(() => {
    const previouslyFocused = document.activeElement
    const token = {}
    stack.push(token)
    if (scrollLocks++ === 0) document.body.style.overflow = 'hidden'

    const dialog = dialogRef.current
    const initial = dialog.querySelector('[data-autofocus]') || dialog
    initial.focus({ preventScroll: true })

    const onKeyDown = (e) => {
      if (stack[stack.length - 1] !== token) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        if (dismissibleRef.current) onCloseRef.current()
        return
      }
      if (e.key === 'Tab') {
        const nodes = [...dialog.querySelectorAll(FOCUSABLE)]
        if (!nodes.length) return e.preventDefault()
        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      stack.splice(stack.indexOf(token), 1)
      if (--scrollLocks === 0) document.body.style.overflow = ''
      if (previouslyFocused && document.body.contains(previouslyFocused)) previouslyFocused.focus?.()
    }
  }, [])

  return (
    <div
      className={overlayClassName || 'fixed inset-0 z-50 flex items-end justify-center bg-ink/50 sm:items-center sm:p-4'}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && dismissibleRef.current) onCloseRef.current()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        tabIndex={-1}
        className={panelClassName || `max-h-[92vh] w-full ${size} overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl outline-none sm:rounded-3xl sm:p-6`}
      >
        {children}
      </div>
    </div>
  )
}
