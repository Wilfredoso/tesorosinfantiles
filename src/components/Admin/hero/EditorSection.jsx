import React from 'react'
import { ChevronDown } from 'lucide-react'

// V6-1 — Sección desplegable del editor Hero / Slides (panel «Configuración»).
// El contenido NUNCA se desmonta al plegarse (solo se oculta con `hidden`): así se conserva el estado
// de cada control y las referencias que usan las barras de partes coloreadas y animadas.
// Accesible: botón con aria-expanded / aria-controls, región etiquetada y navegación por teclado nativa.
export default function EditorSection({ id, title, icon: Icon, open, onToggle, hasError = false, children }) {
  const headerId = `editor-sec-${id}-header`
  const panelId = `editor-sec-${id}-panel`
  return (
    <section
      data-section={id}
      className={`rounded-2xl border bg-white shadow-[0_2px_10px_-6px_rgba(46,42,38,0.25)] transition-colors ${
        hasError ? 'border-coral-600' : open ? 'border-coral-300' : 'border-ink/10'
      }`}
    >
      <h3 className="m-0">
        <button
          type="button"
          id={headerId}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => onToggle(id)}
          className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left font-display text-[15px] font-semibold text-navy-500 transition hover:bg-coral-50/70 focus-visible:outline focus-visible:outline-[3px] focus-visible:-outline-offset-[3px] focus-visible:outline-coral-500"
        >
          {Icon && <Icon size={20} aria-hidden="true" className="shrink-0 text-blue-600" />}
          <span className="flex-1">{title}</span>
          {hasError && (
            <span className="rounded-full bg-coral-700 px-2 py-0.5 text-[11px] font-bold text-white">
              Revisar<span className="sr-only">: esta sección tiene campos con errores</span>
            </span>
          )}
          <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-ink/60 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
        </button>
      </h3>
      <div id={panelId} role="region" aria-labelledby={headerId} hidden={!open} className="space-y-3 border-t border-ink/10 px-4 pb-4 pt-3">
        {children}
      </div>
    </section>
  )
}
