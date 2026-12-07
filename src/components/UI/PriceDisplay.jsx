import React from 'react'
import { formatBs } from '../../lib/whatsapp.js'
import { getPricing, formatEndAt, formatPercent } from '../../lib/pricing.js'
import { useNow } from '../../hooks/useNow.js'

// Precio público según la condición del producto (ver pricing.js):
//   regular / oferta (solo precio) / oferta con precio tachado / promoción con % / promoción especial.
// size: 'card' (tarjeta, compacto) | 'card-lg' (V6-4: tarjeta rediseñada de Tienda/Inicio) | 'detail' (página de producto, grande).
export default function PriceDisplay({ product, pricing: given, size = 'card', className = '' }) {
  const now = useNow()
  const pricing = given || getPricing(product, now)
  const big = size === 'detail'
  const cardLg = size === 'card-lg'
  const priceCls = big ? 'text-2xl text-coral-600' : cardLg ? 'text-xl text-red-700' : 'text-base text-coral-600'
  const oldCls = big || cardLg ? 'text-sm' : 'text-xs'

  return (
    <div className={className}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className={`font-display font-bold ${priceCls}`}>{formatBs(pricing.unitPrice)}</span>
        {pricing.strikePrice != null && (
          <span className={`text-ink/45 line-through ${oldCls}`}>
            <span className="sr-only">Precio anterior: </span>
            {formatBs(pricing.strikePrice)}
          </span>
        )}
        {pricing.kind === 'promo_discount' && (
          <span className="rounded-full bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-purple-700">
            {formatPercent(pricing.discountPercent)}% de rebaja
          </span>
        )}
      </div>

      {pricing.description && (
        <p className={`mt-1 text-ink/65 ${big ? 'text-sm' : 'text-xs line-clamp-3'}`}>{pricing.description}</p>
      )}
      {pricing.endsAt && (
        <p className="mt-1 text-[11px] font-semibold text-ink/45">Hasta el {formatEndAt(pricing.endsAt)} (hora de Bolivia)</p>
      )}
    </div>
  )
}
