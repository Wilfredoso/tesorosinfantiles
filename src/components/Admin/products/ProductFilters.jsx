import React from 'react'
import { X } from 'lucide-react'
import { CONDITIONS } from '../../../lib/conditions.js'
import { ADMIN_SORTS, ADMIN_STATUS, ADMIN_STOCK } from '../../../lib/adminProducts.js'

// V7 · FASE 4: filtros de Administración → Productos: Estado, Condición, Stock y Orden (+ «Limpiar filtros»).
export default function ProductFilters({ view, onChange, onClear, lowMax }) {
  const select = 'input-field !w-full !py-2 text-sm sm:!w-auto'
  const active = Boolean(view.status || view.condition || view.stock || view.sort !== 'recientes')
  return (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center" data-testid="admin-product-filters">
      <select value={view.status} onChange={(e) => onChange({ status: e.target.value })} aria-label="Estado" className={select} data-testid="admin-filter-status">
        {ADMIN_STATUS.map((s) => (
          <option key={s.id} value={s.id}>
            {s.id ? s.label : 'Estado: todos'}
          </option>
        ))}
      </select>
      <select value={view.condition} onChange={(e) => onChange({ condition: e.target.value })} aria-label="Condición" className={select} data-testid="admin-filter-condition">
        <option value="">Condición: todas</option>
        {CONDITIONS.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <select value={view.stock} onChange={(e) => onChange({ stock: e.target.value })} aria-label="Stock" className={select} data-testid="admin-filter-stock">
        {ADMIN_STOCK.map((s) => (
          <option key={s.id} value={s.id}>
            {s.id === 'bajo' ? `Stock bajo (1 a ${lowMax})` : s.label}
          </option>
        ))}
      </select>
      <select value={view.sort} onChange={(e) => onChange({ sort: e.target.value })} aria-label="Orden" className={select} data-testid="admin-filter-sort">
        {ADMIN_SORTS.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
      {active && (
        <button type="button" onClick={onClear} className="col-span-2 inline-flex items-center justify-center gap-1 text-xs font-semibold text-coral-700 hover:underline sm:col-span-1" data-testid="admin-filters-clear">
          <X size={12} aria-hidden="true" /> Limpiar filtros
        </button>
      )}
    </div>
  )
}
