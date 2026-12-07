import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BarChart3, Boxes, CalendarDays, FolderTree, Layers, Package, PieChart, ShoppingCart, Star, Tag, TrendingDown, TrendingUp, ChartNoAxesColumnIncreasing } from 'lucide-react'
import { supabase } from '../../lib/supabase.js'
import { useStoreSettings } from '../../context/StoreSettingsContext.jsx'
import { formatBs } from '../../lib/whatsapp.js'
import {
  PERIODS,
  DEFAULT_PERIOD,
  periodById,
  periodRange,
  percentChange,
  productStats,
  joinTopProducts,
  fetchAllDashboardProducts,
  isMissingFunctionError,
} from '../../lib/dashboardStats.js'
import { SalesBarChart, ConditionDonut } from '../../components/Admin/dashboard/DashboardCharts.jsx'
import { DashCard, SeeAll, SectionState, KpiCard, TopProductsTable, InventoryPanel } from '../../components/Admin/dashboard/DashboardPanels.jsx'

// V6-5 — Dashboard rediseñado (DashboardRediseñado.png). Solo datos reales:
//   · Conteos: products, categories y orders (count exact, como V5).
//   · Productos (todos, por bloques): inventario actual, condiciones y promociones vigentes.
//   · Ventas: admin_dashboard_sales (migración 018) — solo pedidos ACCEPTED, en el período elegido.
// Cada bloque tiene su propio estado de carga y error: nunca se presenta un dato parcial como completo.

const TONES = {
  orange: { bg: 'bg-orange-100', icon: 'text-orange-600', bar: 'bg-orange-500' },
  blue: { bg: 'bg-blue-100', icon: 'text-blue-600', bar: 'bg-blue-500' },
  green: { bg: 'bg-green-100', icon: 'text-green-700', bar: 'bg-green-500' },
  purple: { bg: 'bg-violet-100', icon: 'text-violet-600', bar: 'bg-violet-500' },
  cyan: { bg: 'bg-cyan-100', icon: 'text-cyan-700', bar: 'bg-cyan-500' },
  indigo: { bg: 'bg-indigo-100', icon: 'text-indigo-600', bar: 'bg-indigo-500' },
}
const fmt = (n) => Number(n).toLocaleString('es-BO')

export default function AdminDashboard() {
  const [params, setParams] = useSearchParams()
  const periodId = periodById(params.get('periodo')).id
  const period = periodById(periodId)
  const { settings } = useStoreSettings()

  const [counts, setCounts] = useState({ status: 'loading' })
  const [prod, setProd] = useState({ status: 'loading', list: [] })
  const [sales, setSales] = useState({ status: 'loading' })

  // Conteos y productos: no dependen del período
  useEffect(() => {
    let alive = true
    Promise.all([
      supabase.from('categories').select('id', { count: 'exact', head: true }),
      supabase.from('orders').select('id', { count: 'exact', head: true }),
    ]).then(([c, o]) => {
      if (!alive) return
      const err = c.error || o.error
      if (err) console.error(err)
      setCounts(err ? { status: 'error' } : { status: 'ready', categories: c.count || 0, orders: o.count || 0 })
    })
    fetchAllDashboardProducts(supabase)
      .then((list) => alive && setProd({ status: 'ready', list }))
      .catch((e) => {
        console.error(e)
        if (alive) setProd({ status: 'error', list: [] })
      })
    return () => {
      alive = false
    }
  }, [])

  // Ventas del período elegido
  const loadSales = useCallback(async (id) => {
    setSales({ status: 'loading' })
    const r = periodRange(id)
    const { data, error } = await supabase.rpc('admin_dashboard_sales', { p_from: r.from, p_to: r.to, p_bucket: r.bucket, p_limit: 5 })
    if (error || !data) {
      console.error(error)
      return { status: 'error', missingFunction: isMissingFunctionError(error) }
    }
    return { status: 'ready', data, bucket: r.bucket }
  }, [])
  useEffect(() => {
    let alive = true
    loadSales(periodId).then((s) => alive && setSales(s))
    return () => {
      alive = false
    }
  }, [periodId, loadSales])

  // V7-1: umbral de «Stock bajo» configurado en Productos → Configurar vista (store_settings.low_stock_max)
  const lowStockMax = settings.low_stock_max
  const stats = useMemo(() => (prod.status === 'ready' ? productStats(prod.list, Date.now(), { lowStockMax }) : null), [prod, lowStockMax])
  const top = useMemo(
    () => (sales.status === 'ready' && prod.status === 'ready' ? joinTopProducts(sales.data.top || [], prod.list, lowStockMax) : null),
    [sales, prod, lowStockMax],
  )
  const sd = sales.status === 'ready' ? sales.data : null
  const change = sd?.previous ? percentChange(sd.units, sd.previous.units) : null
  const salesEmpty = sd && Number(sd.orders) === 0

  const kpis = [
    { icon: Package, label: 'Productos registrados', value: stats ? fmt(stats.registered) : null, detail: stats ? `${fmt(stats.active)} activos` : null, tone: TONES.orange },
    { icon: Layers, label: 'Categorías', value: counts.status === 'ready' ? fmt(counts.categories) : null, tone: TONES.blue },
    {
      icon: ShoppingCart,
      label: 'Pedidos registrados',
      value: counts.status === 'ready' ? fmt(counts.orders) : null,
      detail: sd ? `${fmt(sd.orders)} aceptado${Number(sd.orders) === 1 ? '' : 's'} en el período` : null,
      tone: TONES.green,
    },
    { icon: Tag, label: 'Ofertas y promociones vigentes', value: stats ? fmt(stats.offers.length) : null, tone: TONES.purple },
    { icon: Boxes, label: 'Stock disponible', value: stats ? fmt(stats.stockUnits) : null, detail: 'unidades de productos activos', tone: TONES.cyan },
    { icon: ChartNoAxesColumnIncreasing, label: 'Unidades vendidas', value: sd ? fmt(sd.units) : null, detail: period.label.toLowerCase(), tone: TONES.indigo },
  ]

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      {/* Encabezado + período */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-100">
            <BarChart3 size={30} aria-hidden="true" className="text-orange-600" />
          </span>
          <div>
            <h1 className="font-display text-3xl font-bold text-navy-500">Dashboard</h1>
            <p className="text-sm text-ink/70">Resumen general de tu tienda TESOROS INFANTILES ABBY</p>
          </div>
        </div>
        <label className="relative flex items-center rounded-2xl border border-ink/10 bg-white shadow-sm focus-within:outline focus-within:outline-[3px] focus-within:outline-coral-500">
          <CalendarDays size={18} aria-hidden="true" className="pointer-events-none absolute left-3 text-navy-500" />
          <span className="sr-only">Período</span>
          <select
            value={periodId}
            onChange={(e) => setParams((p) => { const n = new URLSearchParams(p); if (e.target.value === DEFAULT_PERIOD) n.delete('periodo'); else n.set('periodo', e.target.value); return n }, { replace: true })}
            className="appearance-none rounded-2xl bg-transparent py-2.5 pl-10 pr-9 font-semibold text-ink focus:outline-none"
            aria-label="Período"
          >
            {PERIODS.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
          <span className="pointer-events-none absolute right-3 text-ink/60" aria-hidden="true">▾</span>
        </label>
      </div>

      {/* A. Indicadores principales */}
      <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-3 min-[1360px]:grid-cols-6" data-testid="kpis">
        {kpis.map((k) => (
          <KpiCard key={k.label} {...k} />
        ))}
      </div>
      {(counts.status === 'error' || prod.status === 'error') && (
        <p role="alert" className="rounded-2xl bg-coral-50 p-3 text-sm font-semibold text-coral-700">
          No se pudieron cargar algunos indicadores (se muestran como «—»). Revisa tu conexión y recarga la página.
        </p>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {/* B. Ventas y pedidos */}
        <DashCard
          icon={BarChart3}
          title="Ventas y pedidos"
          subtitle={`Unidades vendidas y pedidos aceptados · ${period.label.toLowerCase()}`}
          testId="sales"
        >
          {sd && !salesEmpty ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_170px]">
              <SalesBarChart series={sd.series || []} bucket={sales.bucket} />
              <div className="flex flex-col gap-3">
                <div className="rounded-2xl bg-orange-50 p-4 text-center">
                  <p className="flex items-center justify-center gap-1.5 text-sm font-semibold text-ink/80"><ShoppingCart size={18} aria-hidden="true" className="text-orange-600" /> Total vendidos</p>
                  <p className="font-display text-4xl font-bold text-ink" data-testid="units-total">{fmt(sd.units)}</p>
                  <p className="text-xs text-ink/60">unidades</p>
                </div>
                <div className="text-center" data-testid="units-change">
                  {period.compareLabel ? (
                    change == null ? (
                      <p className="text-xs text-ink/60">Sin ventas en el período anterior para comparar</p>
                    ) : (
                      <>
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-bold ${change >= 0 ? 'bg-mint-100 text-green-800' : 'bg-red-50 text-red-800'}`}>
                          {change >= 0 ? <TrendingUp size={15} aria-hidden="true" /> : <TrendingDown size={15} aria-hidden="true" />}
                          {change > 0 ? '+' : ''}{change}%
                        </span>
                        <p className="mt-1 text-xs text-ink/60">{period.compareLabel}</p>
                      </>
                    )
                  ) : (
                    <p className="text-xs text-ink/60">Todo el historial de pedidos aceptados</p>
                  )}
                </div>
                <dl className="space-y-1 rounded-2xl border border-ink/10 p-3 text-xs">
                  <div className="flex justify-between"><dt className="text-ink/60">Pedidos aceptados</dt><dd className="font-bold" data-testid="orders-total">{fmt(sd.orders)}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-ink/60">Importe</dt><dd className="font-bold">{formatBs(sd.amount)}</dd></div>
                </dl>
              </div>
            </div>
          ) : (
            <SectionState status={sales.status} missingFunction={sales.missingFunction} empty={salesEmpty} emptyText="No hay pedidos aceptados en este período." />
          )}
          <p className="mt-3 text-[11px] text-ink/60">Solo pedidos aceptados (no se cuentan pendientes ni cancelados), según la fecha del pedido en hora de Bolivia.</p>
        </DashCard>

        {/* C. Productos por condición */}
        <DashCard icon={PieChart} title="Productos por condición" subtitle="Distribución de los productos activos según su condición." testId="conditions">
          {stats && stats.conditionTotal > 0 ? (
            <ConditionDonut slices={stats.slices} total={stats.conditionTotal} />
          ) : (
            <SectionState status={prod.status} empty={stats && stats.conditionTotal === 0} emptyText="No hay productos activos." />
          )}
        </DashCard>

        {/* D. Productos más vendidos */}
        <DashCard
          icon={Star}
          iconClass="text-orange-500"
          title="Productos más vendidos"
          subtitle="Mayor cantidad de unidades vendidas en el período."
          action={<SeeAll to="/admin/pedidos?estado=ACCEPTED" />}
          testId="top"
        >
          {top && top.length ? (
            <>
              <TopProductsTable rows={top} />
              {Number(sd.legacy_units) > 0 && (
                <p className="mt-2 text-[11px] text-ink/60" data-testid="legacy-units">
                  {fmt(sd.legacy_units)} unidad{Number(sd.legacy_units) === 1 ? '' : 'es'} de pedidos antiguos sin producto asociado se cuentan en el total, pero no en esta tabla.
                </p>
              )}
            </>
          ) : (
            <SectionState
              status={sales.status === 'ready' && prod.status !== 'ready' ? prod.status : sales.status}
              missingFunction={sales.missingFunction}
              empty={top && top.length === 0}
              emptyText="Aún no hay productos vendidos en este período."
            />
          )}
        </DashCard>

        {/* E. Inventario y promociones */}
        <DashCard
          icon={FolderTree}
          iconClass="text-orange-600"
          title="Inventario y promociones"
          subtitle="Estado actual del inventario y de las promociones vigentes."
          action={<SeeAll to="/admin/productos" />}
          testId="inventory-card"
        >
          {stats ? <InventoryPanel stats={stats} /> : <SectionState status={prod.status} />}
        </DashCard>
      </div>
    </div>
  )
}
