import React, { useRef } from 'react'

// Pestañas accesibles (flechas, Inicio/Fin). Mismo patrón que Configuración.
export default function HeroTabs({ tabs, active, onChange, label }) {
  const refs = useRef({})
  const onKeyDown = (e, index) => {
    let next = null
    if (e.key === 'ArrowRight') next = (index + 1) % tabs.length
    else if (e.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = tabs.length - 1
    if (next === null) return
    e.preventDefault()
    onChange(tabs[next].id)
    refs.current[tabs[next].id]?.focus()
  }
  return (
    <div role="tablist" aria-label={label} className="mb-6 flex gap-1 overflow-x-auto rounded-full bg-ink/5 p-1">
      {tabs.map(({ id, label: text, icon: Icon }, index) => {
        const selected = id === active
        return (
          <button
            key={id}
            ref={(el) => (refs.current[id] = el)}
            role="tab"
            id={`hero-tab-${id}`}
            aria-selected={selected}
            aria-controls={`hero-panel-${id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(id)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-coral-500 ${
              selected ? 'bg-white text-ink shadow-sm' : 'text-ink/60 hover:text-ink'
            }`}
          >
            <Icon size={16} aria-hidden="true" /> {text}
          </button>
        )
      })}
    </div>
  )
}
