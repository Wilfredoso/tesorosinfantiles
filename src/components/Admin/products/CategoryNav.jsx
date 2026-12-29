import React from 'react'
import { NO_CATEGORY } from '../../../lib/adminProducts.js'

// V7 · FASE 4: navegación por categorías de Administración → Productos, generada desde la base de datos.
//   «Todas las categorías (N)» · una por categoría con su cantidad · las desactivadas con «Inactiva» ·
//   «Sin categoría (N)» solo si hay productos sin categoría. Escritorio/tablet: botones; celular: selector.
export default function CategoryNav({ categories = [], counts, value, onChange }) {
  const count = (id) => counts?.byCategory?.[id] || 0
  const noCat = count(NO_CATEGORY)
  const items = [
    { id: '', name: 'Todas las categorías', n: counts?.all || 0, inactive: false },
    ...categories.map((c) => ({ id: c.id, name: c.name, n: count(c.id), inactive: c.is_active === false })),
    ...(noCat || value === NO_CATEGORY ? [{ id: NO_CATEGORY, name: 'Sin categoría', n: noCat, inactive: false }] : []),
  ]

  return (
    <div data-testid="admin-category-nav">
      {/* Escritorio y tablet */}
      <div role="tablist" aria-label="Categorías" className="hidden flex-wrap gap-2 sm:flex">
        {items.map((it) => {
          const selected = (value || '') === it.id
          return (
            <button
              key={it.id || 'all'}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onChange(it.id)}
              data-testid="admin-category-chip"
              className={`inline-flex items-center gap-1.5 rounded-full border-2 px-3.5 py-1.5 text-sm font-semibold transition ${
                selected ? 'border-navy-500 bg-navy-500 text-white' : 'border-ink/10 bg-white text-ink/70 hover:border-navy-500 hover:text-navy-500'
              } ${it.inactive && !selected ? 'opacity-70' : ''}`}
            >
              {it.name}
              {it.inactive && (
                <span className={`rounded-full px-1.5 text-[10px] font-bold uppercase ${selected ? 'bg-white/20' : 'bg-ink/10 text-ink/60'}`}>Inactiva</span>
              )}
              <span className={`rounded-full px-1.5 text-xs font-bold ${selected ? 'bg-white/20' : 'bg-ink/5 text-ink/60'}`}>{it.n}</span>
            </button>
          )
        })}
      </div>
      {/* Celular */}
      <label className="block sm:hidden">
        <span className="sr-only">Categoría</span>
        <select value={value || ''} onChange={(e) => onChange(e.target.value)} className="input-field text-sm font-semibold" data-testid="admin-category-select">
          {items.map((it) => (
            <option key={it.id || 'all'} value={it.id}>
              {it.id ? `Categoría: ${it.name}` : it.name}
              {it.inactive ? ' (inactiva)' : ''} ({it.n})
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
