// Metadatos y utilidades de presentación de pedidos (sin React ni red).
import { CheckCircle2, Clock, XCircle } from 'lucide-react'
import { PICKUP_LOCATION_LABELS } from './checkoutOptions.js'

export const STATUS_META = {
  PENDING: { label: 'Pendiente', plural: 'Pendientes', icon: Clock, badge: 'bg-sun-100 text-ink' },
  ACCEPTED: { label: 'Aceptado', plural: 'Aceptados', icon: CheckCircle2, badge: 'bg-mint-100 text-ink' },
  CANCELLED: { label: 'Cancelado', plural: 'Cancelados', icon: XCircle, badge: 'bg-ink/10 text-ink' },
}
export const STATUS_ORDER = ['PENDING', 'ACCEPTED', 'CANCELLED']

// Acciones permitidas por estado (coinciden con las transiciones de la base de datos)
export const STATUS_ACTIONS = {
  PENDING: [
    { key: 'accept', label: 'Aceptar', target: 'ACCEPTED' },
    { key: 'cancel', label: 'Cancelar', target: 'CANCELLED' },
  ],
  ACCEPTED: [{ key: 'cancel', label: 'Cancelar', target: 'CANCELLED' }],
  CANCELLED: [
    { key: 'recover', label: 'Recuperar / Aceptar', target: 'ACCEPTED' },
    { key: 'delete', label: 'Eliminar', target: null },
  ],
}

// Pedidos anteriores a V3 no guardaban product_id: no se puede descontar stock automáticamente.
export const isLegacyOrder = (order) =>
  !Array.isArray(order.items) || order.items.length === 0 || order.items.some((i) => !i.product_id)

export const needsStockMovement = (action) => action.key === 'accept' || action.key === 'recover'

// Sin tildes y en minúsculas: "jose" encuentra "JOSÉ"
export const normalizeSearch = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

export function buildOrderSearchText(order) {
  const items = Array.isArray(order.items) ? order.items : []
  return normalizeSearch(
    [
      order.customer_name,
      order.phone,
      order.address,
      order.city,
      order.notes,
      order.id?.slice(0, 8),
      ...items.flatMap((i) => [i.name, i.variant]),
    ].join(' ')
  )
}

// Cantidades por producto (suma líneas repetidas con distinta variante)
export function groupItemsByProduct(items) {
  const map = new Map()
  for (const item of items || []) {
    const key = item.product_id || item.name
    const prev = map.get(key)
    if (prev) prev.quantity += Number(item.quantity) || 0
    else map.set(key, { key, name: item.name, quantity: Number(item.quantity) || 0 })
  }
  return [...map.values()]
}

export const productNames = (order) =>
  (Array.isArray(order.items) ? order.items : []).map((i) => i.name).filter(Boolean)

const ADDRESS_TYPE_LABELS = { cercado: 'Cercado / Cochabamba', provincia: 'Provincia / Otro departamento' }
const MEDIUM_LABELS = { delivery: 'Delivery', 'guarda-equipaje': 'Guarda equipaje' }

// Pares [etiqueta, valor] del bloque "Entrega" del detalle
export function describeDelivery(order) {
  const rows = [['Método', order.delivery_method]]
  if (order.address_type) rows.push(['Zona', ADDRESS_TYPE_LABELS[order.address_type] || order.address_type])
  if (order.delivery_medium) rows.push(['Medio de envío', MEDIUM_LABELS[order.delivery_medium] || order.delivery_medium])
  if (order.carrier_company) rows.push(['Empresa de transporte', order.carrier_company])
  if (order.pickup_location) rows.push(['Lugar de retiro', PICKUP_LOCATION_LABELS[order.pickup_location] || order.pickup_location])
  if (order.pickup_address_to_confirm) rows.push(['Dirección a confirmar', order.pickup_address_to_confirm])
  // En puntos de retiro fijos la dirección guardada es la misma etiqueta: no repetirla
  const pickupLabel = order.pickup_location ? PICKUP_LOCATION_LABELS[order.pickup_location] : null
  if (order.address && order.address !== pickupLabel) rows.push(['Dirección', order.address])
  if (order.city) rows.push(['Ciudad / provincia', order.city])
  return rows.filter(([, v]) => v)
}

export const formatDateTime = (iso) => (iso ? new Date(iso).toLocaleString('es-BO') : '')
