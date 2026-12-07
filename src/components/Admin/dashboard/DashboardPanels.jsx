import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowDownUp, ArrowRight, CheckCircle2, PackageX, Tag, XCircle } from 'lucide-react'
import Spinner from '../../UI/Spinner.jsx'
import { formatBs } from '../../../lib/whatsapp.js'
import { formatEndAt } from '../../../lib/pricing.js'
import { lowStockRangeLabel } from '../../../lib/stock.js'

// V6-5 — Piezas del Dashboard: tarjeta contenedora, indicador, estados, más vendidos e inventario.

export function DashCard({ icon: Icon, iconClass = 'text-orange-600', title, subtitle, action, children, className = '', testId }) {
  return (
    <section className={`min-w-0 rounded-3xl border border-ink/5 bg-white p-4 shadow-[0_6px_24px_-14px_rgba(46,42,38,0.3)] sm:p-5 ${className}`} data-testid={testId} aria-labelledby={testId ? `${testId}-title` : undefined}>
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          {Icon && <Icon size={26} aria-hidden="true" className={`mt-0.5 shrink-0 ${iconClass}`} />}
          <div>
            <h2 id={testId ? `${testId}-title` : undefined} className="font-display text-lg font-bold text-navy-500">{title}</h2>
            {subtitle && <p className="text-xs text-ink/60 sm:text-sm">{subtitle}</p>}
          </div>
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

export function SeeAll({ to, label = 'Ver todos' }) {
  return (
    <Link to={to} className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-blue-700 hover:underline">
      {label} <ArrowRight size={15} aria-hidden="true" />
    </Link>
  )
}

export function SectionState({ status, error, empty, emptyText, missingFunction }) {
  if (status === 'loading') return <div className="py-8"><Spinner label="Cargando datos…" /></div>
  if (missingFunction)
    return (
      <p role="alert" className="rounded-2xl bg-sun-100 p-3 text-sm">
        Falta ejecutar la migración <code>018_v6_dashboard_stats.sql</code> en Supabase para ver las ventas.
      </p>
    )
  if (status === 'error')
    return (
      <p role="alert" className="rounded-2xl bg-coral-50 p-3 text-sm font-semibold text-coral-700">
        {error || 'No se pudieron cargar los datos.'} No se muestran resultados parciales.
      </p>
    )
  if (empty) return <p className="rounded-2xl bg-cream p-4 text-center text-sm text-ink/60">{emptyText}</p>
  return null
}

// Indicador principal. value = null mientras carga o si hubo error (nunca un 0 inventado).
export function KpiCard({ icon: Icon, label, value, detail, tone }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-ink/5 bg-white p-4 shadow-[0_6px_20px_-14px_rgba(46,42,38,0.3)] min-[1360px]:gap-2.5 min-[1360px]:p-3" data-testid="kpi">
      <span className={`flex h-12 w-12 min-[1360px]:h-11 min-[1360px]:w-11 shrink-0 items-center justify-center rounded-2xl ${tone.bg}`}>
        <Icon size={24} aria-hidden="true" className={tone.icon} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold leading-tight text-ink/70 sm:text-sm min-[1360px]:text-[13px]">{label}</p>
        <p className="font-display text-2xl font-bold tabular-nums text-ink" data-testid="kpi-value">{value ?? '—'}</p>
        {detail && <p className="text-[11px] leading-tight text-ink/60">{detail}</p>}
      </div>
      <span className={`h-10 w-1 shrink-0 rounded-full ${tone.bar}`} aria-hidden="true" />
    </div>
  )
}

const AVAIL = {
  available: { cls: 'bg-mint-100 text-green-800', Icon: CheckCircle2 },
  low: { cls: 'bg-sun-100 text-amber-800', Icon: AlertTriangle },
  out: { cls: 'bg-ink/10 text-ink', Icon: PackageX },
  inactive: { cls: 'bg-ink/10 text-ink', Icon: XCircle },
  missing: { cls: 'bg-ink/10 text-ink', Icon: XCircle },
}

// Más vendidos: ordenable por unidades vendidas o stock (mayor a menor por defecto)
export function TopProductsTable({ rows }) {
  const [sort, setSort] = useState({ key: 'units', dir: 'desc' })
  const sorted = useMemo(() => {
    const val = (r) => (sort.key === 'stock' ? r.stock ?? -1 : r.units)
    return [...rows].sort((a, b) => (sort.dir === 'desc' ? val(b) - val(a) : val(a) - val(b)) || b.units - a.units)
  }, [rows, sort])
  const header = (key, label) => (
    <th scope="col" className="p-3 text-right" aria-sort={sort.key === key ? (sort.dir === 'desc' ? 'descending' : 'ascending') : 'none'}>
      <button
        type="button"
        onClick={() => setSort((s) => ({ key, dir: s.key === key && s.dir === 'desc' ? 'asc' : 'desc' }))}
        className="inline-flex items-center gap-1 font-semibold hover:text-navy-500"
      >
        {label} <ArrowDownUp size={13} aria-hidden="true" />
      </button>
    </th>
  )
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid="top-products">
        <thead>
          <tr className="bg-orange-50 text-left text-ink/80">
            <th scope="col" className="rounded-l-xl p-3">Producto</th>
            {header('units', 'Vendidos')}
            {header('stock', 'Stock')}
            <th scope="col" className="rounded-r-xl p-3">Disponibilidad</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const a = AVAIL[r.availability.key]
            return (
              <tr key={r.productId} className="border-b border-ink/5 last:border-0">
                <td className="p-3">
                  <div className="flex items-center gap-3">
                    <span className="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-sun-50">
                      {r.image && <img src={r.image} alt="" className="h-full w-full object-cover" loading="lazy" />}
                    </span>
                    <span className="font-semibold">{r.name}</span>
                  </div>
                </td>
                <td className="p-3 text-right font-bold tabular-nums">{r.units}</td>
                <td className="p-3 text-right tabular-nums">{r.stock ?? '—'}</td>
                <td className="p-3">
                  <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${a.cls}`}>
                    <a.Icon size={13} aria-hidden="true" /> {r.availability.label}
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// V7-1: tarjeta de conteo con lista corta (hasta 4 productos), usada por «Stock 0» y «Stock bajo»
function StockListTile({ testId, tone, titleClass, icon: Icon, title, count, items, detail, emptyText, help }) {
  return (
    <div className={`rounded-2xl p-4 ${tone}`} data-testid={testId}>
      <p className={`flex items-center gap-2 font-semibold ${titleClass}`}>
        <Icon size={18} aria-hidden="true" /> {title}
      </p>
      <p className="font-display text-3xl font-bold text-ink" data-testid={`${testId}-count`}>{count}</p>
      <p className="sr-only">{help}</p>
      {items.length ? (
        <ul className="mt-1 space-y-0.5 text-xs text-ink/70">
          {items.slice(0, 4).map((p) => (
            <li key={p.id} className="flex justify-between gap-2"><span className="truncate">{p.name}</span><span className="shrink-0 font-bold">{detail(p)}</span></li>
          ))}
          {items.length > 4 && <li>y {items.length - 4} más…</li>}
        </ul>
      ) : (
        <p className="text-xs text-ink/60">{emptyText}</p>
      )}
    </div>
  )
}

// Inventario actual y promociones vigentes
export function InventoryPanel({ stats }) {
  const pct = stats.availabilityPercent
  return (
    <div className="space-y-4" data-testid="inventory">
      <div className="rounded-2xl border border-ink/10 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-semibold text-ink/80">Disponibilidad de stock</p>
          <p className="text-sm font-bold text-navy-500" data-testid="availability-text">
            {stats.withStock} de {stats.active} productos con stock
          </p>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <div className="h-3 flex-1 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-label="Productos activos con stock" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? 0}>
            <div className="h-full rounded-full bg-green-600" style={{ width: `${pct ?? 0}%` }} />
          </div>
          <span className="rounded-full bg-mint-100 px-2 py-0.5 text-sm font-bold text-green-800">{pct == null ? '—' : `${pct}%`}</span>
        </div>
        <p className="mt-2 text-xs text-ink/60">
          {stats.stockUnits} unidades disponibles · {stats.outOfStock} producto{stats.outOfStock === 1 ? '' : 's'} sin stock
        </p>
      </div>

      {/* V7-1: «Stock 0» (productos activos con stock exactamente 0) y «Stock bajo (1 a N)», N configurable */}
      <div className="grid gap-3 sm:grid-cols-2">
        <StockListTile
          testId="stock-zero"
          tone="bg-slate-100"
          titleClass="text-slate-800"
          icon={PackageX}
          title="Stock 0"
          count={stats.outOfStock}
          items={stats.outOfStockList || []}
          detail={() => '0 u.'}
          emptyText="Ningún producto activo con stock 0."
          help="Productos activos con stock exactamente 0."
        />
        <StockListTile
          testId="low-stock"
          tone="bg-red-50"
          titleClass="text-red-800"
          icon={AlertTriangle}
          title={`Stock bajo (${lowStockRangeLabel(stats.lowStockMax)})`}
          count={stats.lowStock.length}
          items={stats.lowStock}
          detail={(p) => `${p.stock} u.`}
          emptyText="Ningún producto con stock bajo."
          help={`Productos activos con ${lowStockRangeLabel(stats.lowStockMax)} unidades. Se configura en Productos → Configurar vista.`}
        />
        <div className="rounded-2xl bg-violet-50 p-4 sm:col-span-2" data-testid="active-promos">
          <p className="flex items-center gap-2 font-semibold text-violet-800"><Tag size={18} aria-hidden="true" /> Promociones vigentes</p>
          <p className="font-display text-3xl font-bold text-ink">{stats.offers.length}</p>
          {stats.offers.length ? (
            <ul className="mt-1 space-y-0.5 text-xs text-ink/70">
              {stats.offers.slice(0, 4).map(({ product, pricing }) => (
                <li key={product.id} className="flex justify-between gap-2">
                  <span className="truncate">{product.name}</span>
                  <span className="shrink-0 font-bold">{pricing.endsAt ? `hasta ${formatEndAt(pricing.endsAt).split(' ')[0]}` : formatBs(pricing.unitPrice)}</span>
                </li>
              ))}
              {stats.offers.length > 4 && <li>y {stats.offers.length - 4} más…</li>}
            </ul>
          ) : (
            <p className="text-xs text-ink/60">No hay ofertas ni promociones vigentes.</p>
          )}
        </div>
      </div>
    </div>
  )
}
