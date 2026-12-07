import React from 'react'
import { Package, Search, User, X } from 'lucide-react'

// Buscador general + filtro por cliente + filtro por producto (todo en el navegador,
// sobre los pedidos ya cargados: no hay consultas extra mientras se escribe).
// V5-8: solo cambia la presentación. En escritorio los tres campos van en una fila; el buscador
// indica que busca por cliente, producto o celular; cada campo tiene icono y botón para vaciarlo.
// El filtro Producto sigue siendo de selección simple. La lógica de filtrado (AdminOrders) no cambia.
function ClearButton({ label, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-ink/50 hover:bg-ink/5 hover:text-ink focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-coral-500"
    >
      <X size={14} aria-hidden="true" />
    </button>
  )
}

export default function OrderFilters({ filters, onChange, productOptions, onClear, active }) {
  const set = (patch) => onChange({ ...filters, ...patch })
  const activeCount = [filters.q, filters.client, filters.product].filter(Boolean).length
  return (
    <form role="search" aria-label="Buscar pedidos" onSubmit={(e) => e.preventDefault()} className="card mb-4 p-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.25fr)] lg:items-start">
        <div>
          <label htmlFor="ord-q" className="mb-1.5 block text-sm font-semibold">
            Buscar
          </label>
          <div className="relative">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
            <input
              id="ord-q"
              type="search"
              value={filters.q}
              onChange={(e) => set({ q: e.target.value })}
              placeholder="Buscar por cliente, producto o celular…"
              aria-describedby="ord-q-hint"
              autoComplete="off"
              className={`input-field !h-12 !pl-9 [&::-webkit-search-cancel-button]:hidden ${filters.q ? '!pr-10' : ''}`}
            />
            {filters.q && <ClearButton label="Vaciar búsqueda" onClick={() => set({ q: '' })} />}
          </div>
          <p id="ord-q-hint" className="mt-1 text-xs text-ink/50">
            Puedes escribir el nombre del <strong className="font-semibold text-ink/70">cliente</strong>, un{' '}
            <strong className="font-semibold text-ink/70">producto</strong> o el número de{' '}
            <strong className="font-semibold text-ink/70">celular</strong>.
          </p>
        </div>

        <div>
          <label htmlFor="ord-client" className="mb-1.5 block text-sm font-semibold">
            Cliente
          </label>
          <div className="relative">
            <User size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
            <input
              id="ord-client"
              type="text"
              value={filters.client}
              onChange={(e) => set({ client: e.target.value })}
              placeholder="Nombre del cliente"
              autoComplete="off"
              className={`input-field !h-12 !pl-9 ${filters.client ? '!pr-10' : ''}`}
            />
            {filters.client && <ClearButton label="Vaciar filtro de cliente" onClick={() => set({ client: '' })} />}
          </div>
        </div>

        <div>
          <label htmlFor="ord-product" className="mb-1.5 block text-sm font-semibold">
            Producto
          </label>
          <div className="relative">
            <Package size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
            <select
              id="ord-product"
              value={filters.product}
              onChange={(e) => set({ product: e.target.value })}
              className={`input-field !h-12 !pl-9 !pr-8 truncate ${filters.product ? '!border-coral-500 font-semibold' : ''}`}
            >
              <option value="">Todos los productos</option>
              {productOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {active && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink/5 pt-3">
          <span className="text-xs font-semibold text-ink/60" role="status">
            {activeCount} filtro{activeCount === 1 ? '' : 's'} activo{activeCount === 1 ? '' : 's'}
          </span>
          <button type="button" onClick={onClear} className="btn-secondary !py-1.5 text-sm">
            <X size={14} aria-hidden="true" /> Limpiar filtros
          </button>
        </div>
      )}
    </form>
  )
}
