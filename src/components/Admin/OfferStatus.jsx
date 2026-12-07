import React from 'react'
import { CONDITION_SALE, CONDITION_PROMO, isLegacyCondition } from '../../lib/conditions.js'
import { getPricing, formatEndAt, DURATIONS } from '../../lib/pricing.js'
import { useNow } from '../../hooks/useNow.js'

// Estado de la oferta/promoción de un producto en el listado de administración.
export default function OfferStatus({ product }) {
  const now = useNow()
  const c = product.condition
  let label = null
  let tone = 'bg-ink/5 text-ink/60'

  if (isLegacyCondition(c)) {
    label = 'Revisar: condición antigua'
    tone = 'bg-sun-100 text-sun-600'
  } else if (c === CONDITION_SALE || c === CONDITION_PROMO) {
    const pricing = getPricing(product, now)
    const duration = c === CONDITION_SALE ? product.sale_duration_type : product.promotion_duration_type
    const endAt = c === CONDITION_SALE ? product.sale_end_at : product.promotion_end_at
    if (pricing.expired) {
      label = `Vencida el ${formatEndAt(endAt)}`
      tone = 'bg-red-50 text-red-700'
    } else if (pricing.kind === 'regular') {
      label = 'Datos incompletos'
      tone = 'bg-red-50 text-red-700'
    } else if (duration === DURATIONS.LIMITED) {
      label = `Vigente hasta ${formatEndAt(endAt)}`
      tone = 'bg-mint-100 text-mint-600'
    } else {
      label = 'Vigente, sin fecha de fin'
      tone = 'bg-mint-100 text-mint-600'
    }
  }
  if (!label) return null
  return <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{label}</span>
}
