// Número de WhatsApp del negocio (formato internacional, sin '+' ni espacios)
export const WHATSAPP_NUMBER = '59169413321'

import { PICKUP_LOCATION_LABELS } from './checkoutOptions.js'

export function formatBs(amount) {
  const n = Number(amount) || 0
  return `Bs ${n.toFixed(2)}`
}

export function buildWhatsappLink(message) {
  const encoded = encodeURIComponent(message)
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encoded}`
}

function stockLabel(stock) {
  return stock > 0 ? `${stock} unidades disponibles` : 'Sin stock por el momento'
}

function ageLabel(ageGroups) {
  return ageGroups && ageGroups.length ? ageGroups.join(' / ') : 'No especificada'
}

// Mensaje usado en el link "Consultar Producto…" de cada tarjeta del catálogo.
// Incluye el detalle completo del producto que el cliente estaba viendo.
export function productMessage(product) {
  const lines = [
    `Hola, quiero información del producto: ${product.name}`,
    `Condición: ${product.condition || 'Nuevo'}`,
    `Precio: ${formatBs(product.price)}`,
    `Edad recomendada: ${ageLabel(product.age_groups)}`,
    `Stock: ${stockLabel(product.stock)}`,
  ]
  if (product.images?.[0]) lines.push(`Imagen del producto: ${product.images[0]}`)
  return lines.join('\n')
}

export function productDetailMessage(product, url) {
  const lines = [
    `Hola, quiero información del producto: ${product.name}`,
    `Condición: ${product.condition || 'Nuevo'}`,
    `Precio: ${formatBs(product.price)}`,
    `Edad recomendada: ${ageLabel(product.age_groups)}`,
    `Stock: ${stockLabel(product.stock)}`,
  ]
  if (product.images?.[0]) lines.push(`Imagen del producto: ${product.images[0]}`)
  lines.push(`Link: ${url}`)
  return lines.join('\n')
}

function itemLine(item) {
  const variant = item.variant ? ` (${item.variant})` : ''
  const condition = item.condition ? ` [${item.condition}]` : ''
  const subtotal = item.price * item.quantity
  return `- ${item.name}${variant}${condition}: ${item.quantity} x ${formatBs(item.price)} = ${formatBs(
    subtotal
  )}`
}

export function cartMessage(items, total) {
  const lines = items.map(itemLine).join('\n')

  return `Hola, estoy interesado en estos productos de TESOROS INFANTILES:\n\n${lines}\n\nTOTAL: ${formatBs(
    total
  )}`
}

function buildDeliveryDetailLines(form) {
  if (form.deliveryMethod === 'pickup') {
    const locationLabel = PICKUP_LOCATION_LABELS[form.pickupLocation] || form.pickupLocation
    const lines = [
      `Método de entrega: Retiro en Tienda / Lugar Específico`,
      `Lugar de retiro: ${locationLabel}`,
    ]
    if (form.pickupLocation === 'otro' && form.pickupAddressToConfirm) {
      lines.push(`Dirección a confirmar: ${form.pickupAddressToConfirm}`)
    }
    return lines
  }

  // deliveryMethod === 'delivery'
  const lines = [`Método de entrega: Envío a Domicilio / Departamento`]

  if (form.addressType === 'cercado') {
    const mediumLabel = form.deliveryMedium === 'guarda-equipaje' ? 'Dejar en Guarda Equipaje' : 'Delivery'
    lines.push(`Zona: Cercado / Cochabamba`)
    lines.push(`Medio de envío: ${mediumLabel}`)
    lines.push(`Dirección de entrega: ${form.deliveryAddress}`)
  } else if (form.addressType === 'provincia') {
    lines.push(`Zona: Provincia / Otro Departamento`)
    lines.push(`Empresa o línea de transporte: ${form.carrierCompany}`)
    lines.push(`Provincia / Departamento: ${form.province}`)
  }

  return lines
}

export function orderMessage(form, items, total) {
  const lines = items.map(itemLine).join('\n')
  const deliveryDetailLines = buildDeliveryDetailLines(form).join('\n')

  return `Hola, quiero realizar un pedido de TESOROS INFANTILES:

Cliente: ${form.name}
Teléfono: ${form.phone}
${deliveryDetailLines}
Notas: ${form.notes || 'Ninguna'}

Productos:
${lines}

TOTAL: ${formatBs(total)}`
}
