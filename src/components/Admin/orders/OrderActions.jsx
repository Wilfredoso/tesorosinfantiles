import React from 'react'
import { Check, RotateCcw, Trash2, X } from 'lucide-react'
import { STATUS_ACTIONS, isLegacyOrder, needsStockMovement } from '../../../lib/orderStatus.js'

const ICONS = { accept: Check, cancel: X, recover: RotateCcw, delete: Trash2 }

// Botones según el estado: Pendiente (Aceptar/Cancelar), Aceptado (Cancelar),
// Cancelado (Recuperar/Eliminar). Todos piden confirmación en la página.
export default function OrderActions({ order, onAction, busy = false }) {
  const legacy = isLegacyOrder(order)
  const actions = STATUS_ACTIONS[order.status] || []
  return (
    <div className="flex flex-wrap gap-2">
      {actions.map((action) => {
        const Icon = ICONS[action.key]
        const blocked = legacy && needsStockMovement(action)
        return (
          <button
            key={action.key}
            type="button"
            onClick={() => onAction(order, action)}
            disabled={busy || blocked}
            aria-label={`${action.label} pedido de ${order.customer_name}`}
            title={blocked ? 'Pedido anterior a V3: no se puede descontar el stock automáticamente' : undefined}
            className="btn-secondary !px-3 !py-1.5 text-sm disabled:opacity-50"
          >
            <Icon size={15} aria-hidden="true" /> {action.label}
          </button>
        )
      })}
    </div>
  )
}

export function LegacyNotice({ order }) {
  if (!isLegacyOrder(order) || order.status === 'ACCEPTED') return null
  return (
    <p className="text-xs font-semibold text-coral-700">
      Pedido anterior a V3 (sin código de producto): no se puede aceptar automáticamente. Puedes cancelarlo o eliminarlo.
    </p>
  )
}
