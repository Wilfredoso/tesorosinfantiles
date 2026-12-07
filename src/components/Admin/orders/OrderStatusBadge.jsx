import React from 'react'
import { STATUS_META } from '../../../lib/orderStatus.js'

// Icono + texto: el estado nunca depende solo del color.
export default function OrderStatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.PENDING
  const Icon = meta.icon
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${meta.badge}`}>
      <Icon size={13} aria-hidden="true" /> {meta.label}
    </span>
  )
}
