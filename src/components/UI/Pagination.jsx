import React from 'react'
import { ChevronLeft, ChevronRight, ChevronFirst, ChevronLast, ChevronDown } from 'lucide-react'
import { pageItems, pageRange } from '../../lib/pagination.js'

// V7 · FASE 2: paginación responsiva y reutilizable (Tienda; en la FASE 4, Productos del panel).
//   Escritorio (≥1024 px): |‹ Primera · ‹ Anterior · 1 … 5 6 [7] 8 9 … 15 · Siguiente › · Última ›|
//   Tablet (640–1023 px):  |‹  ‹  «Página 7 de 15»  ›  ›|
//   Celular (<640 px):     |‹ [‹ Anterior] «Página 7 de 15» [Siguiente ›] ›|  (Anterior y Siguiente destacados)
//   En todos: «Ir a página» centrado debajo. «Mostrar» (productos por página) va arriba, junto al orden: PageSizeSelect.
// Los tamaños se cambian solo con estilos: no hay cálculos ni consultas al cambiar el tamaño de la pantalla.
export default function Pagination({
  total,
  page,
  pageSize,
  onPageChange,
  itemLabel = 'productos',
  testId = 'pagination',
}) {
  if (!total) return null
  const { from, to, page: current, totalPages } = pageRange(total, page, pageSize)
  const atFirst = current <= 1
  const atLast = current >= totalPages
  const go = (p) => {
    if (p >= 1 && p <= totalPages && p !== current) onPageChange(p)
  }
  const multi = totalPages > 1

  // Botones
  const ghost = 'inline-flex items-center justify-center rounded-full border-2 border-ink/10 bg-white text-ink/60 transition hover:border-navy-500 hover:text-navy-500 disabled:pointer-events-none disabled:opacity-35'
  const strong = 'inline-flex items-center justify-center gap-1 rounded-full bg-navy-500 font-bold text-white shadow-sm transition hover:bg-navy-600 disabled:pointer-events-none disabled:bg-ink/15 disabled:text-ink/40 disabled:shadow-none'
  const num = (p) =>
    `h-10 min-w-10 rounded-full px-2 text-sm font-bold transition ${p === current ? 'bg-navy-500 text-white shadow-sm' : 'bg-white text-ink/70 shadow-sm hover:text-navy-500'}`
  const pageText = (cls = '') => (
    <span className={`text-center font-semibold text-ink/70 ${cls}`} aria-hidden="true">
      Página <strong className="text-ink">{current}</strong> de {totalPages}
    </span>
  )

  return (
    <nav aria-label="Paginación" className="mt-10 flex flex-col items-center gap-3" data-testid={testId}>
      <p className="text-center text-sm text-ink/60" aria-live="polite" data-testid={`${testId}-info`}>
        Mostrando <strong className="text-ink/80">{from}–{to}</strong> de <strong className="text-ink/80">{total}</strong> {itemLabel}
        {multi && (
          <>
            <span className="mx-1.5 text-ink/25" aria-hidden="true">
              |
            </span>
            Página {current} de {totalPages}
          </>
        )}
      </p>

      {/* ---------- Escritorio ---------- */}
      <div className="hidden flex-wrap items-center justify-center gap-2 lg:flex" data-testid={`${testId}-desktop`}>
        {multi && (
          <>
            <button type="button" onClick={() => go(1)} disabled={atFirst} aria-label="Ir a la primera página" className={`${ghost} h-10 gap-1 px-3 text-sm font-semibold`}>
              <ChevronFirst size={16} aria-hidden="true" /> Primera
            </button>
            <button type="button" onClick={() => go(current - 1)} disabled={atFirst} aria-label="Página anterior" className={`${ghost} h-10 gap-1 px-3 text-sm font-semibold`}>
              <ChevronLeft size={16} aria-hidden="true" /> Anterior
            </button>
            {pageItems(current, totalPages).map((p, i) =>
              p === '…' ? (
                <span key={`e${i}`} className="px-1 text-ink/40" aria-hidden="true">
                  …
                </span>
              ) : (
                <button key={p} type="button" onClick={() => go(p)} aria-label={`Página ${p}`} aria-current={p === current ? 'page' : undefined} className={num(p)}>
                  {p}
                </button>
              )
            )}
            <button type="button" onClick={() => go(current + 1)} disabled={atLast} aria-label="Página siguiente" className={`${ghost} h-10 gap-1 px-3 text-sm font-semibold`}>
              Siguiente <ChevronRight size={16} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => go(totalPages)} disabled={atLast} aria-label={`Ir a la última página (${totalPages})`} className={`${ghost} h-10 gap-1 px-3 text-sm font-semibold`}>
              Última <ChevronLast size={16} aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {/* ---------- Tablet ---------- */}
      <div className="hidden items-center justify-center gap-2 sm:flex lg:hidden" data-testid={`${testId}-tablet`}>
        {multi && (
          <>
            <button type="button" onClick={() => go(1)} disabled={atFirst} aria-label="Ir a la primera página" className={`${ghost} h-10 w-10`}>
              <ChevronFirst size={18} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => go(current - 1)} disabled={atFirst} aria-label="Página anterior" className={`${strong} h-10 w-10`}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            {pageText('min-w-28 text-sm')}
            <button type="button" onClick={() => go(current + 1)} disabled={atLast} aria-label="Página siguiente" className={`${strong} h-10 w-10`}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => go(totalPages)} disabled={atLast} aria-label={`Ir a la última página (${totalPages})`} className={`${ghost} h-10 w-10`}>
              <ChevronLast size={18} aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {/* ---------- Celular ---------- */}
      <div className="flex w-full flex-col items-center gap-3 sm:hidden" data-testid={`${testId}-mobile`}>
        {multi && (
          <div className="flex w-full max-w-sm items-center justify-between gap-1.5 max-[379px]:gap-1">
            <button type="button" onClick={() => go(1)} disabled={atFirst} aria-label="Ir a la primera página" className={`${ghost} h-11 w-10 shrink-0 !rounded-xl max-[379px]:w-9`}>
              <ChevronFirst size={18} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => go(current - 1)} disabled={atFirst} aria-label="Página anterior" className={`${strong} h-11 shrink-0 !gap-0.5 pl-2 pr-3 text-[13px] max-[379px]:pl-1.5 max-[379px]:pr-2.5 max-[379px]:text-xs`}>
              <ChevronLeft size={16} aria-hidden="true" /> Anterior
            </button>
            <span className="flex min-w-0 flex-1 flex-col items-center leading-tight" aria-hidden="true" data-testid={`${testId}-mobile-page`}>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-ink/50">Página</span>
              <span className="whitespace-nowrap text-sm font-bold text-ink max-[379px]:text-xs">
                {current}
                <span className="font-semibold text-ink/60 max-[379px]:hidden"> de </span>
                <span className="hidden font-semibold text-ink/60 max-[379px]:inline">/</span>
                {totalPages}
              </span>
            </span>
            <button type="button" onClick={() => go(current + 1)} disabled={atLast} aria-label="Página siguiente" className={`${strong} h-11 shrink-0 !gap-0.5 pl-3 pr-2 text-[13px] max-[379px]:pl-2.5 max-[379px]:pr-1.5 max-[379px]:text-xs`}>
              Siguiente <ChevronRight size={16} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => go(totalPages)} disabled={atLast} aria-label={`Ir a la última página (${totalPages})`} className={`${ghost} h-11 w-10 shrink-0 !rounded-xl max-[379px]:w-9`}>
              <ChevronLast size={18} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      {/* ---------- «Ir a página»: centrado debajo, en todas las pantallas ---------- */}
      {multi && (
        <label className="relative inline-flex h-10 items-center gap-1.5 rounded-full border-2 border-ink/10 bg-white pl-4 pr-9 text-sm font-semibold text-ink/70 transition focus-within:border-navy-500 hover:border-navy-500">
          <span>Ir a página:</span>
          <select
            value={current}
            onChange={(e) => go(Number(e.target.value))}
            aria-label="Ir a la página"
            data-testid={`${testId}-goto`}
            className="absolute inset-0 cursor-pointer appearance-none rounded-full opacity-0"
          >
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <option key={p} value={p}>
                Página {p}
              </option>
            ))}
          </select>
          <span className="font-bold text-ink" aria-hidden="true">
            {current}
          </span>
          <ChevronDown size={14} aria-hidden="true" className="pointer-events-none absolute right-3.5" />
        </label>
      )}
    </nav>
  )
}

// «Mostrar: 12 ▾» — cantidad por página. Va arriba de los resultados, junto al orden (mismo estilo que «Más recientes»).
export function PageSizeSelect({ value, sizes = [8, 12, 16, 24], onChange, itemLabel = 'productos', testId = 'page-size', className = '' }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={`${itemLabel[0].toUpperCase()}${itemLabel.slice(1)} por página`}
      data-testid={testId}
      className={`input-field text-sm !py-2 !w-auto !rounded-xl font-semibold shadow-sm ${className}`}
    >
      {sizes.map((s) => (
        <option key={s} value={s}>
          Mostrar: {s}
        </option>
      ))}
    </select>
  )
}
