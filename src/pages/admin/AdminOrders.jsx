import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { RefreshCw } from 'lucide-react'
import { deleteCancelledOrder, fetchOrders, setOrderStatus } from '../../lib/orders.js'
import {
  STATUS_META,
  STATUS_ORDER,
  buildOrderSearchText,
  normalizeSearch,
  productNames,
} from '../../lib/orderStatus.js'
import Spinner from '../../components/UI/Spinner.jsx'
import OrderCard from '../../components/Admin/orders/OrderCard.jsx'
import OrderDetailModal from '../../components/Admin/orders/OrderDetailModal.jsx'
import OrderFilters from '../../components/Admin/orders/OrderFilters.jsx'
import OrderActionConfirm from '../../components/Admin/orders/OrderActionConfirm.jsx'

const PAGE_SIZE = 20
const REFETCH_AFTER_MS = 60_000
const NO_FILTERS = { q: '', client: '', product: '' }

export default function AdminOrders() {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [filters, setFilters] = useState(NO_FILTERS)
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [detailId, setDetailId] = useState(null)
  const [pending, setPending] = useState(null) // { order, action } esperando confirmación
  const [busyId, setBusyId] = useState(null)
  const [params, setParams] = useSearchParams()
  const lastFetch = useRef(0)
  const tabRefs = useRef({})

  const status = STATUS_ORDER.includes(params.get('estado')) ? params.get('estado') : 'PENDING'

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    const { data, error } = await fetchOrders()
    lastFetch.current = Date.now()
    if (error) {
      console.error('No se pudieron cargar los pedidos:', error)
      if (!silent) setLoadError(error)
    } else {
      setOrders(data)
      setLoadError(null)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // Al volver a la pestaña tras un rato, refresca en silencio (llegan pedidos nuevos desde la tienda)
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetch.current > REFETCH_AFTER_MS) {
        load({ silent: true })
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])

  // Texto de búsqueda calculado una sola vez por pedido
  const indexed = useMemo(
    () => orders.map((o) => ({ order: o, text: buildOrderSearchText(o), client: normalizeSearch(o.customer_name) })),
    [orders]
  )

  const counts = useMemo(() => {
    const c = { PENDING: 0, ACCEPTED: 0, CANCELLED: 0 }
    for (const o of orders) if (c[o.status] !== undefined) c[o.status] += 1
    return c
  }, [orders])

  const inTab = useMemo(() => indexed.filter((x) => x.order.status === status), [indexed, status])

  const productOptions = useMemo(() => {
    const set = new Set()
    for (const { order } of inTab) productNames(order).forEach((n) => set.add(n))
    return [...set].sort((a, b) => a.localeCompare(b, 'es'))
  }, [inTab])

  const filtered = useMemo(() => {
    const tokens = normalizeSearch(filters.q).split(/\s+/).filter(Boolean)
    const client = normalizeSearch(filters.client)
    return inTab
      .filter(({ order, text, client: c }) => {
        if (tokens.some((t) => !text.includes(t))) return false
        if (client && !c.includes(client)) return false
        if (filters.product && !productNames(order).includes(filters.product)) return false
        return true
      })
      .map((x) => x.order)
  }, [inTab, filters])

  const hasFilters = Boolean(filters.q || filters.client || filters.product)

  useEffect(() => setVisible(PAGE_SIZE), [status, filters])

  // Si el producto filtrado ya no existe en esta pestaña, se quita el filtro
  useEffect(() => {
    if (filters.product && !productOptions.includes(filters.product)) setFilters((f) => ({ ...f, product: '' }))
  }, [productOptions, filters.product])

  const selectStatus = (s) => setParams({ estado: s }, { replace: true })
  const onTabKey = (e, index) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const next = STATUS_ORDER[(index + (e.key === 'ArrowRight' ? 1 : -1) + STATUS_ORDER.length) % STATUS_ORDER.length]
    selectStatus(next)
    tabRefs.current[next]?.focus()
  }

  const patchOrder = (id, patch) => setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)))

  // Ejecuta la acción confirmada. La lógica de stock vive en la base de datos (atómica).
  const execute = async (order, action) => {
    setBusyId(order.id)
    const result =
      action.key === 'delete' ? await deleteCancelledOrder(order.id) : await setOrderStatus(order.id, action.target)
    setBusyId(null)

    if (!result.ok) {
      if (result.stale) load({ silent: true })
      return { ok: false, message: result.message }
    }

    if (action.key === 'delete') {
      setOrders((prev) => prev.filter((o) => o.id !== order.id))
      if (detailId === order.id) setDetailId(null)
      toast.success('Pedido eliminado')
      return { ok: true }
    }

    const data = result.data || {}
    if (data.changed === false) {
      load({ silent: true }) // otra sesión ya lo había cambiado
      toast('El pedido ya estaba en ese estado')
      return { ok: true }
    }
    patchOrder(order.id, {
      status: data.status,
      stock_deducted: data.stock_deducted,
      updated_at: new Date().toISOString(),
    })
    const moved = (data.adjustments || []).length
    const messages = {
      accept: `Pedido aceptado${moved ? ' · stock descontado' : ''}`,
      recover: `Pedido recuperado y aceptado${moved ? ' · stock descontado' : ''}`,
      cancel: `Pedido cancelado${moved ? ' · stock restaurado' : ''}`,
    }
    toast.success(messages[action.key])
    return { ok: true }
  }

  const detailOrder = detailId ? orders.find((o) => o.id === detailId) : null
  const shown = filtered.slice(0, visible)
  const missingMigration = orders.some((o) => o.status === undefined)

  if (loading) return <Spinner label="Cargando pedidos…" />

  return (
    <div className="max-w-4xl">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold">Pedidos</h1>
        <button type="button" onClick={() => load({ silent: true })} className="btn-secondary !py-1.5 text-sm">
          <RefreshCw size={15} aria-hidden="true" /> Actualizar
        </button>
      </div>
      <p className="mb-6 text-sm text-ink/60">
        Al aceptar un pedido se descuenta el stock; al cancelar un pedido aceptado se restaura.
      </p>

      {loadError && (
        <div role="alert" className="card mb-4 space-y-3 p-5">
          <p className="font-semibold">No se pudieron cargar los pedidos.</p>
          <button onClick={() => load()} className="btn-secondary">Reintentar</button>
        </div>
      )}

      {missingMigration && (
        <div role="alert" className="card mb-4 p-5 text-sm">
          Falta ejecutar la migración <code>006_v3_orders_stock.sql</code> en Supabase para gestionar estados y stock.
        </div>
      )}

      <div role="tablist" aria-label="Estado de los pedidos" className="mb-4 flex gap-1 overflow-x-auto rounded-full bg-ink/5 p-1">
        {STATUS_ORDER.map((s, index) => {
          const meta = STATUS_META[s]
          const Icon = meta.icon
          const selected = s === status
          return (
            <button
              key={s}
              ref={(el) => (tabRefs.current[s] = el)}
              role="tab"
              id={`ord-tab-${s}`}
              aria-selected={selected}
              aria-controls="ord-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => selectStatus(s)}
              onKeyDown={(e) => onTabKey(e, index)}
              className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${
                selected ? 'bg-white text-ink shadow-sm' : 'text-ink/60 hover:text-ink'
              }`}
            >
              <Icon size={16} aria-hidden="true" /> {meta.plural}
              <span className="rounded-full bg-ink/10 px-2 text-xs">{counts[s]}</span>
            </button>
          )
        })}
      </div>

      <OrderFilters
        filters={filters}
        onChange={setFilters}
        productOptions={productOptions}
        onClear={() => setFilters(NO_FILTERS)}
        active={hasFilters}
      />

      <div role="tabpanel" id="ord-panel" aria-labelledby={`ord-tab-${status}`}>
        {filtered.length === 0 ? (
          <div className="card p-10 text-center text-ink/60">
            {hasFilters
              ? 'Ningún pedido coincide con la búsqueda.'
              : `No hay pedidos ${STATUS_META[status].plural.toLowerCase()}.`}
          </div>
        ) : (
          <>
            <p className="mb-3 text-xs text-ink/60" role="status">
              Mostrando {shown.length} de {filtered.length} pedido{filtered.length === 1 ? '' : 's'}
            </p>
            <ul className="space-y-3">
              {shown.map((order) => (
                <li key={order.id}>
                  <OrderCard
                    order={order}
                    busy={busyId === order.id}
                    onAction={(o, action) => setPending({ order: o, action })}
                    onOpen={(o) => setDetailId(o.id)}
                  />
                </li>
              ))}
            </ul>
            {filtered.length > shown.length && (
              <div className="mt-4 text-center">
                <button type="button" onClick={() => setVisible((v) => v + PAGE_SIZE)} className="btn-secondary">
                  Mostrar más
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {detailOrder && (
        <OrderDetailModal
          order={detailOrder}
          busy={busyId === detailOrder.id}
          onAction={(o, action) => setPending({ order: o, action })}
          onClose={() => setDetailId(null)}
        />
      )}

      {pending && (
        <OrderActionConfirm
          order={orders.find((o) => o.id === pending.order.id) || pending.order}
          action={pending.action}
          onExecute={execute}
          onClose={() => setPending(null)}
        />
      )}
    </div>
  )
}
