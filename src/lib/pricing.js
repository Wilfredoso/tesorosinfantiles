// Precio vigente, ofertas y promociones. Mismas reglas que public.v4_effective_price() (migración 009).
//
// Zona horaria de negocio: America/La_Paz = UTC-4 fijo (Bolivia no usa horario de verano).
// Una oferta/promoción limitada vale mientras ahora < fin; el fin es el FINAL del minuto elegido
// en el formulario (HH:mm:59 hora de Bolivia), así que «23:59» cubre hasta las 23:59:59.
import {
  CONDITION_SALE,
  CONDITION_PROMO,
  CONDITION_NEW,
  isLegacyCondition,
} from './conditions.js'

export const BUSINESS_TZ_LABEL = 'hora de Bolivia (La Paz)'
const BUSINESS_UTC_OFFSET = '-04:00'
const BUSINESS_OFFSET_MS = 4 * 60 * 60 * 1000

export const SALE_TYPES = { ONLY_PRICE: 'only_price', STRIKETHROUGH: 'strikethrough' }
export const PROMO_TYPES = { DIRECT: 'direct_discount', SPECIAL: 'special' }
export const DURATIONS = { LIMITED: 'limited', INDEFINITE: 'indefinite' }

const toCents = (n) => Math.round((Number(n) || 0) * 100)

// price * (100 - %) / 100 redondeado al centavo (mitad hacia arriba), con aritmética entera
// para no arrastrar errores de coma flotante. Idéntico a round(numeric, 2) de PostgreSQL.
export function discountedPrice(price, percent) {
  const cents = toCents(price)
  const basisPoints = Math.round((Number(percent) || 0) * 100)
  return Math.round((cents * (10000 - basisPoints)) / 10000) / 100
}

function windowIsOpen(durationType, endAt, now) {
  if (durationType === DURATIONS.INDEFINITE) return true
  if (durationType === DURATIONS.LIMITED && endAt) {
    const end = new Date(endAt).getTime()
    return Number.isFinite(end) && now < end
  }
  return false
}

// ---------------------------------------------------------------------------
// getPricing(product, now): todo lo que la interfaz necesita para mostrar un precio.
//   kind: 'regular' | 'offer_only' | 'offer_strike' | 'promo_discount' | 'promo_special'
//   unitPrice: lo que paga el cliente por unidad
//   strikePrice: precio anterior a tachar (o null)
//   badgeCondition: etiqueta pública (null si la oferta/promoción venció)
// ---------------------------------------------------------------------------
export function getPricing(product, now = Date.now()) {
  const base = Math.round((Number(product?.price) || 0) * 100) / 100
  const condition = product?.condition || CONDITION_NEW
  const result = {
    kind: 'regular',
    unitPrice: base,
    regularPrice: base,
    strikePrice: null,
    discountPercent: null,
    description: null,
    endsAt: null,
    expired: false,
    badgeCondition: condition,
  }

  if (condition === CONDITION_SALE) {
    const open = windowIsOpen(product.sale_duration_type, product.sale_end_at, now)
    const valid = Number(product.sale_price) > 0 && Number(product.sale_price) < base
    if (!valid) return { ...result, badgeCondition: null } // dato incompleto: no se anuncia oferta
    if (!open) return { ...result, expired: true, badgeCondition: null }
    return {
      ...result,
      kind: product.sale_type === SALE_TYPES.STRIKETHROUGH ? 'offer_strike' : 'offer_only',
      unitPrice: Math.round(Number(product.sale_price) * 100) / 100,
      strikePrice: product.sale_type === SALE_TYPES.STRIKETHROUGH ? base : null,
      endsAt: product.sale_duration_type === DURATIONS.LIMITED ? product.sale_end_at : null,
    }
  }

  if (condition === CONDITION_PROMO) {
    const open = windowIsOpen(product.promotion_duration_type, product.promotion_end_at, now)
    const isDirect = product.promotion_type === PROMO_TYPES.DIRECT
    const isSpecial = product.promotion_type === PROMO_TYPES.SPECIAL
    const percent = Number(product.promotion_discount_percent)
    const valid = (isDirect && percent > 0 && percent <= 100) || (isSpecial && product.promotion_description?.trim())
    if (!valid) return { ...result, badgeCondition: null }
    if (!open) return { ...result, expired: true, badgeCondition: null }
    const endsAt = product.promotion_duration_type === DURATIONS.LIMITED ? product.promotion_end_at : null
    if (isDirect) {
      return {
        ...result,
        kind: 'promo_discount',
        unitPrice: discountedPrice(base, percent),
        strikePrice: base,
        discountPercent: percent,
        description: product.promotion_description?.trim() || null,
        endsAt,
      }
    }
    return {
      ...result,
      kind: 'promo_special',
      description: product.promotion_description.trim(),
      endsAt,
    }
  }

  // Nuevo / Usado / valores históricos: precio habitual y su etiqueta
  if (isLegacyCondition(condition)) return { ...result, badgeCondition: condition }
  return result
}

export const hasActiveOffer = (product, now = Date.now()) => getPricing(product, now).kind !== 'regular'
export const effectivePrice = (product, now = Date.now()) => getPricing(product, now).unitPrice

// «20% de rebaja» / texto corto de la dinámica, para etiquetas y mensajes
export function offerSummary(pricing) {
  if (pricing.kind === 'promo_discount') return `${formatPercent(pricing.discountPercent)}% de rebaja`
  if (pricing.kind === 'promo_special') return pricing.description
  if (pricing.kind === 'offer_only' || pricing.kind === 'offer_strike') return 'Precio de oferta'
  return null
}

export function formatPercent(p) {
  const n = Number(p) || 0
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
}

// ---------------------------------------------------------------------------
// Fechas de fin (hora de Bolivia)
// ---------------------------------------------------------------------------
// «2026-10-31» + «23:59»  ->  instante ISO UTC del final de ese minuto en La Paz
export function toEndAtIso(dateStr, timeStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '') || !/^\d{2}:\d{2}$/.test(timeStr || '')) return null
  const d = new Date(`${dateStr}T${timeStr}:59${BUSINESS_UTC_OFFSET}`)
  if (Number.isNaN(d.getTime())) return null
  // Date acepta fechas imposibles y las corre (31/02 -> 03/03): se rechazan si no sobreviven a la ida y vuelta
  const back = fromEndAtIso(d.toISOString())
  if (back.date !== dateStr || back.time !== timeStr) return null
  return d.toISOString()
}

// Inverso, para rellenar el formulario al editar: { date: 'YYYY-MM-DD', time: 'HH:mm' } en hora de Bolivia
export function fromEndAtIso(iso) {
  if (!iso) return { date: '', time: '23:59' }
  const t = new Date(iso).getTime()
  if (!Number.isFinite(t)) return { date: '', time: '23:59' }
  const local = new Date(t - BUSINESS_OFFSET_MS).toISOString() // «ISO» ya desplazado a UTC-4
  return { date: local.slice(0, 10), time: local.slice(11, 16) }
}

// «31/10/2026 23:59»
export function formatEndAt(iso) {
  const { date, time } = fromEndAtIso(iso)
  if (!date) return ''
  const [y, m, d] = date.split('-')
  return `${d}/${m}/${y} ${time}`
}

// ---------------------------------------------------------------------------
// Validación del formulario de producto (condición + campos de oferta/promoción)
// Devuelve { errors: { campo: mensaje }, fields: { ...columnas listas para guardar } }
// ---------------------------------------------------------------------------
const NULL_FIELDS = {
  sale_type: null,
  sale_price: null,
  sale_duration_type: null,
  sale_end_at: null,
  promotion_type: null,
  promotion_discount_percent: null,
  promotion_description: null,
  promotion_duration_type: null,
  promotion_end_at: null,
}

export function buildConditionFields({ condition, price, offer }, now = Date.now()) {
  const errors = {}
  const fields = { ...NULL_FIELDS }
  const base = Number(price)

  const checkEnd = (prefix, durationType) => {
    if (!durationType) {
      errors[`${prefix}Duration`] = 'Elige si es por tiempo limitado o indefinido'
      return null
    }
    if (durationType === DURATIONS.INDEFINITE) return null
    const iso = toEndAtIso(offer.endDate, offer.endTime)
    if (!offer.endDate) errors[`${prefix}EndDate`] = 'La fecha de finalización es obligatoria'
    else if (!iso) errors[`${prefix}EndDate`] = 'Fecha u hora no válida'
    else if (new Date(iso).getTime() <= now) errors[`${prefix}EndDate`] = 'La fecha de finalización debe ser futura'
    return iso
  }

  if (condition === CONDITION_SALE) {
    if (!offer.saleType) errors.saleType = 'Elige el tipo de oferta'
    const sp = Number(offer.salePrice)
    if (offer.salePrice === '' || offer.salePrice == null) errors.salePrice = 'El precio de oferta es obligatorio'
    else if (!Number.isFinite(sp) || sp <= 0) errors.salePrice = 'Ingresa un precio de oferta válido mayor que 0'
    else if (!Number.isFinite(base) || base <= 0) errors.salePrice = 'Primero define el precio base'
    else if (sp >= base) errors.salePrice = 'El precio de oferta debe ser menor que el precio base'
    const iso = checkEnd('sale', offer.saleDuration)
    if (!Object.keys(errors).length) {
      fields.sale_type = offer.saleType
      fields.sale_price = Math.round(sp * 100) / 100
      fields.sale_duration_type = offer.saleDuration
      fields.sale_end_at = offer.saleDuration === DURATIONS.LIMITED ? iso : null
    }
  } else if (condition === CONDITION_PROMO) {
    if (!offer.promoType) errors.promoType = 'Elige el tipo de promoción'
    if (offer.promoType === PROMO_TYPES.DIRECT) {
      const pct = Number(offer.promoPercent)
      if (offer.promoPercent === '' || offer.promoPercent == null) errors.promoPercent = 'El porcentaje es obligatorio'
      else if (!Number.isFinite(pct) || pct <= 0 || pct > 100) errors.promoPercent = 'El porcentaje debe ser mayor que 0 y hasta 100'
      else if (Math.round(pct * 100) !== pct * 100 && Math.abs(Math.round(pct * 100) - pct * 100) > 1e-9)
        errors.promoPercent = 'Usa como máximo 2 decimales'
    }
    if (offer.promoType === PROMO_TYPES.SPECIAL) {
      if (!offer.promoDescription?.trim()) errors.promoDescription = 'La descripción de la promoción es obligatoria'
    }
    if (offer.promoType === PROMO_TYPES.SPECIAL && offer.promoDescription && offer.promoDescription.length > 300)
      errors.promoDescription = 'Máximo 300 caracteres'
    const iso = checkEnd('promo', offer.promoDuration)
    if (!Object.keys(errors).length) {
      fields.promotion_type = offer.promoType
      fields.promotion_discount_percent = offer.promoType === PROMO_TYPES.DIRECT ? Number(offer.promoPercent) : null
      fields.promotion_description = offer.promoType === PROMO_TYPES.SPECIAL ? offer.promoDescription.trim() : null
      fields.promotion_duration_type = offer.promoDuration
      fields.promotion_end_at = offer.promoDuration === DURATIONS.LIMITED ? iso : null
    }
  }

  return { errors, fields }
}
