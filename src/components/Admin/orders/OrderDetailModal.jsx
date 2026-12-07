import React from 'react'
import { MessageCircle, X } from 'lucide-react'
import Modal from '../../UI/Modal.jsx'
import { formatBs } from '../../../lib/whatsapp.js'
import { describeDelivery, formatDateTime, isLegacyOrder } from '../../../lib/orderStatus.js'
import OrderStatusBadge from './OrderStatusBadge.jsx'
import OrderActions, { LegacyNotice } from './OrderActions.jsx'

export default function OrderDetailModal({ order, busy, onAction, onClose }) {
  const items = Array.isArray(order.items) ? order.items : []
  const legacy = isLegacyOrder(order)
  const waLink = /^[0-9]{8}$/.test(order.phone) ? `https://wa.me/591${order.phone}` : null

  return (
    <Modal onClose={onClose} labelledBy="order-detail-title" size="max-w-2xl">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 id="order-detail-title" className="font-display text-xl font-bold">
            Pedido de {order.customer_name}
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink/60">
            <OrderStatusBadge status={order.status} />
            <span>Nº {order.id.slice(0, 8).toUpperCase()}</span>
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Cerrar detalle" data-autofocus className="rounded-full p-2 hover:bg-ink/5">
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="grid gap-5 text-sm sm:grid-cols-2">
        <section aria-labelledby="od-client">
          <h3 id="od-client" className="mb-2 font-bold">Cliente</h3>
          <dl className="space-y-1">
            <div><dt className="inline text-ink/60">Nombre: </dt><dd className="inline">{order.customer_name}</dd></div>
            <div>
              <dt className="inline text-ink/60">Celular: </dt>
              <dd className="inline">
                {order.phone}
                {waLink && (
                  <a href={waLink} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-1 font-semibold text-coral-700 underline">
                    <MessageCircle size={13} aria-hidden="true" /> Escribir
                    <span className="sr-only"> por WhatsApp (se abre en una pestaña nueva)</span>
                  </a>
                )}
              </dd>
            </div>
            <div><dt className="inline text-ink/60">Recibido: </dt><dd className="inline">{formatDateTime(order.created_at)}</dd></div>
            {order.updated_at && order.updated_at !== order.created_at && (
              <div><dt className="inline text-ink/60">Última actualización: </dt><dd className="inline">{formatDateTime(order.updated_at)}</dd></div>
            )}
          </dl>
        </section>

        <section aria-labelledby="od-delivery">
          <h3 id="od-delivery" className="mb-2 font-bold">Entrega</h3>
          <dl className="space-y-1">
            {describeDelivery(order).map(([label, value]) => (
              <div key={label}><dt className="inline text-ink/60">{label}: </dt><dd className="inline">{value}</dd></div>
            ))}
          </dl>
        </section>
      </div>

      {order.notes && (
        <section aria-labelledby="od-notes" className="mt-4 text-sm">
          <h3 id="od-notes" className="mb-1 font-bold">Notas</h3>
          <p className="rounded-2xl bg-ink/5 p-3">{order.notes}</p>
        </section>
      )}

      <section aria-labelledby="od-items" className="mt-5">
        <h3 id="od-items" className="mb-2 text-sm font-bold">Productos</h3>
        <ul className="divide-y divide-ink/5 rounded-2xl border border-ink/10 text-sm">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="font-semibold">{item.name}</p>
                <p className="text-xs text-ink/60">
                  {[item.variant, item.condition].filter(Boolean).join(' · ') || 'Sin variante'}
                  {' · '}
                  {item.quantity} × {formatBs(item.price)}
                </p>
                {/* Pedidos nuevos guardan el precio habitual y la promoción; los antiguos no tienen estos campos */}
                {item.regular_price != null && Number(item.regular_price) > Number(item.price) && (
                  <p className="text-xs text-ink/50">
                    Precio habitual: <span className="line-through">{formatBs(item.regular_price)}</span>
                  </p>
                )}
                {item.offer?.note && !String(item.offer.kind).startsWith('offer_') && (
                  <p className="break-words text-xs font-semibold text-purple-700">Promoción: {item.offer.note}</p>
                )}
              </div>
              <span className="shrink-0 font-semibold">{formatBs(item.subtotal)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex justify-between font-display text-lg font-bold">
          <span>Total</span>
          <span className="text-coral-600">{formatBs(order.total)}</span>
        </p>
      </section>

      <p className="mt-3 text-xs text-ink/60">
        Stock: {order.stock_deducted ? 'descontado por este pedido' : 'no descontado'}
        {legacy ? ' · pedido anterior a V3' : ''}
      </p>
      <div className="mt-2"><LegacyNotice order={order} /></div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-ink/5 pt-4">
        <OrderActions order={order} onAction={onAction} busy={busy} />
        <button type="button" onClick={onClose} className="btn-secondary">Cerrar</button>
      </div>
    </Modal>
  )
}
