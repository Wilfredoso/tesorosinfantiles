// Generación CENTRALIZADA de mensajes de WhatsApp (producto, carrito y pedido).
// El número de WhatsApp se pasa a buildWhatsappLink() desde la configuración global
// (store_settings); WHATSAPP_NUMBER es solo el respaldo si la configuración no carga.
import { PICKUP_LOCATION_LABELS } from './checkoutOptions.js'
import { formatProductAge } from './ageGroups.js'
import { getProductUrl } from './siteUrl.js'
import { getPricing, formatEndAt, formatPercent } from './pricing.js'

export { getProductUrl }

export const WHATSAPP_NUMBER = '59169413321'

export function formatBs(amount) {
  const n = Number(amount) || 0
  return `Bs ${n.toFixed(2)}`
}

export function buildWhatsappLink(message, number = WHATSAPP_NUMBER) {
  return `https://wa.me/${number || WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`
}

const stockLabel = (stock) => {
  const n = Number(stock) || 0
  if (n <= 0) return 'Sin stock por el momento'
  return n === 1 ? '1 unidad disponible' : `${n} unidades disponibles`
}

// V7 · FASE 1: «2 a 5 años», «Desde 1 año»… (edad mínima y máxima en meses)
const ageLabel = (product) => formatProductAge(product) || 'No especificada'

// ---------------------------------------------------------------------
// Producto (tarjeta del catálogo y página de producto)
// El enlace a la página pública va PRIMERO para que WhatsApp genere la vista previa.
// ---------------------------------------------------------------------
// Líneas de precio según oferta/promoción vigente (ver pricing.js). Nunca se inventa un descuento.
function pricingLines(pricing) {
  const lines = []
  switch (pricing.kind) {
    case 'offer_only':
      lines.push(`Precio de oferta: ${formatBs(pricing.unitPrice)}`)
      break
    case 'offer_strike':
      lines.push(`Precio habitual: ${formatBs(pricing.strikePrice)}`, `Precio de oferta: ${formatBs(pricing.unitPrice)}`)
      break
    case 'promo_discount':
      lines.push(
        `Precio habitual: ${formatBs(pricing.strikePrice)}`,
        `Promoción: ${formatPercent(pricing.discountPercent)}% de rebaja`,
        `Precio promocional: ${formatBs(pricing.unitPrice)}`
      )
      break
    case 'promo_special':
      lines.push(`Precio: ${formatBs(pricing.unitPrice)}`, `Promoción: ${pricing.description}`)
      break
    default:
      lines.push(`Precio: ${formatBs(pricing.unitPrice)}`)
  }
  if (pricing.endsAt) lines.push(`Vigente hasta: ${formatEndAt(pricing.endsAt)} (hora de Bolivia)`)
  return lines
}

export function buildProductWhatsAppMessage(product, now = Date.now()) {
  const pricing = getPricing(product, now)
  return [
    `Link del producto:\n${getProductUrl(product.id)}`,
    'Hola, quiero información del producto:',
    [
      `Nombre del producto: ${product.name}`,
      ...(pricing.badgeCondition ? [`Condición: ${pricing.badgeCondition}`] : []),
      ...pricingLines(pricing),
      `Edad recomendada: ${ageLabel(product)}`,
      `Stock: ${stockLabel(product.stock)}`,
    ].join('\n'),
  ].join('\n\n')
}

// ---------------------------------------------------------------------
// Bloque de un producto: mismo formato en Carrito y en Finalizar pedido
// ---------------------------------------------------------------------
function buildProductBlock(item, index) {
  const n = index + 1
  const quantity = Number(item.quantity) || 0
  const unit = Number(item.price) || 0
  const lines = [
    `Link del producto:\n${getProductUrl(item.id ?? item.product_id)}`,
    `Producto Nº ${n}`,
    `Nombre del producto: ${item.name}`,
  ]
  if (item.condition) lines.push(`Condición: ${item.condition}`)
  if (item.variant) lines.push(`Variante: ${item.variant}`)
  // Oferta/promoción: precio habitual y descripción (el precio unitario ya es el vigente)
  if (item.regularPrice != null && Number(item.regularPrice) > unit) {
    lines.push(`Precio habitual: ${formatBs(item.regularPrice)}`)
  }
  if (item.offer?.note && item.offer.kind !== 'offer_only' && item.offer.kind !== 'offer_strike') {
    lines.push(`Promoción: ${item.offer.note}`)
  }
  lines.push(
    `Cantidad pedido: ${quantity}`,
    `Precio unitario: ${formatBs(unit)}`,
    `Precio total ${n}: ${quantity} x ${formatBs(unit)} = ${formatBs(quantity * unit)}`
  )
  // V5-9: los datos de UN producto van en líneas seguidas (sin líneas en blanco entre ellos);
  // los productos se siguen separando entre sí con una línea en blanco (join '\n\n' del mensaje).
  return lines.join('\n')
}

export function buildCartWhatsAppMessage(items, total) {
  return [
    'SOLICITUD DESDE CARRITO DE COMPRA:',
    'Hola, estoy interesado en estos productos de TESOROS INFANTILES:',
    ...items.map(buildProductBlock),
    `💰 TOTAL: ${formatBs(total)}`,
  ].join('\n\n')
}

// ---------------------------------------------------------------------
// Finalizar pedido: cliente + entrega + productos con el mismo formato detallado
// ---------------------------------------------------------------------
function buildDeliveryLines(form, store = {}) {
  if (form.deliveryMethod === 'pickup') {
    const locationLabel = PICKUP_LOCATION_LABELS[form.pickupLocation] || form.pickupLocation
    const lines = ['Método de entrega: Retiro en Tienda / Lugar Específico', `Lugar de retiro: ${locationLabel}`]
    if (form.pickupLocation === 'otro' && form.pickupAddressToConfirm) {
      lines.push(`Dirección a confirmar: ${form.pickupAddressToConfirm}`)
    }
    // "En tienda": dirección y mapa vienen de la configuración, nunca hardcodeados
    if (form.pickupLocation === 'en-tienda') {
      if (store.address) lines.push(`Dirección de la tienda: ${store.address}`)
      if (store.mapUrl) lines.push(`Ubicación: ${store.mapUrl}`)
    }
    return lines
  }

  const lines = ['Método de entrega: Envío a Domicilio / Departamento']
  if (form.addressType === 'cercado') {
    const medium = form.deliveryMedium === 'guarda-equipaje' ? 'Dejar en Guarda Equipaje' : 'Delivery'
    lines.push('Zona: Cercado / Cochabamba', `Medio de envío: ${medium}`, `Dirección de entrega: ${form.deliveryAddress}`)
  } else if (form.addressType === 'provincia') {
    lines.push(
      'Zona: Provincia / Otro Departamento',
      `Empresa o línea de transporte: ${form.carrierCompany}`,
      `Provincia / Departamento: ${form.province}`
    )
  }
  return lines
}

export function buildOrderWhatsAppMessage(form, items, total, store = {}) {
  return [
    'Hola, quiero realizar un pedido de TESOROS INFANTILES:',
    [`Cliente: ${form.firstName} ${form.lastName}`, `Celular: ${form.phone}`].join('\n'),
    [...buildDeliveryLines(form, store), `Notas: ${form.notes || 'Ninguna'}`].join('\n'),
    'Productos:',
    ...items.map(buildProductBlock),
    `💰 TOTAL: ${formatBs(total)}`,
  ].join('\n\n')
}

// Nombres anteriores (por si algún archivo no revisado aún los importa). Misma función, sin duplicar.
export const productMessage = buildProductWhatsAppMessage
export const productDetailMessage = buildProductWhatsAppMessage
export const cartMessage = buildCartWhatsAppMessage
export const orderMessage = buildOrderWhatsAppMessage
