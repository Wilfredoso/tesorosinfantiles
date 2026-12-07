import React from 'react'
import { Eye } from 'lucide-react'
import { formatBs } from '../../../lib/whatsapp.js'
import { formatDateTime } from '../../../lib/orderStatus.js'
import OrderStatusBadge from './OrderStatusBadge.jsx'
import OrderActions, { LegacyNotice } from './OrderActions.jsx'

export default function OrderCard({ order, busy, onAction, onOpen }) {
  const items = Array.isArray(order.items) ? order.items : []
  const summary = items.map((i) => `${i.name}${i.variant ? ` (${i.variant})` : ''} ×${i.quantity}`).join(' · ')

  return (
    <article className="card space-y-3 p-4" aria-label={`Pedido de ${order.customer_name}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display font-semibold">{order.customer_name}</h3>
          <p className="text-xs text-ink/60">
            {formatDateTime(order.created_at)} · Cel. {order.phone} · {order.delivery_method}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <OrderStatusBadge status={order.status} />
          <span className="font-display font-bold text-coral-600">{formatBs(order.total)}</span>
        </div>
      </div>

      {summary && <p className="line-clamp-2 text-sm text-ink/70">{summary}</p>}
      <LegacyNotice order={order} />

      <div className="flex flex-wrap items-center gap-2 border-t border-ink/5 pt-3">
        <button
          type="button"
          onClick={() => onOpen(order)}
          aria-label={`Ver detalle del pedido de ${order.customer_name}`}
          className="btn-secondary !px-3 !py-1.5 text-sm"
        >
          <Eye size={15} aria-hidden="true" /> Ver detalle
        </button>
        <OrderActions order={order} onAction={onAction} busy={busy} />
      </div>
    </article>
  )
}
