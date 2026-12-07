import React from 'react'
import { formatBs } from '../../lib/whatsapp.js'

// Precio unitario de una línea del carrito: precio vigente, precio habitual tachado (si había
// oferta o descuento) y la nota de la promoción (porcentaje o descripción de la dinámica).
export default function PriceLine({ item, className = '' }) {
  const hasStrike = item.regularPrice != null && Number(item.regularPrice) > Number(item.price)
  return (
    <div className={className}>
      <span className="font-bold text-coral-600">{formatBs(item.price)}</span>
      {hasStrike && (
        <span className="ml-2 text-ink/45 line-through">
          <span className="sr-only">Precio anterior: </span>
          {formatBs(item.regularPrice)}
        </span>
      )}
      {item.offer?.note && item.offer.kind !== 'offer_only' && item.offer.kind !== 'offer_strike' && (
        <p className="mt-0.5 break-words text-[11px] font-semibold text-purple-700">{item.offer.note}</p>
      )}
    </div>
  )
}
