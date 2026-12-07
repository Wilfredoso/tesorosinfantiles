import { supabase } from './supabase.js'
import {
  ADDRESS_TYPES,
  DELIVERY_METHODS,
  HOME_CITY,
  PICKUP_LOCATION_LABELS,
} from './checkoutOptions.js'

export const newOrderId = () => crypto.randomUUID()

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100

// Construye la fila de `orders` a partir del formulario ya normalizado.
// `store` = configuración global (store_settings); la dirección de "En tienda" sale de ahí.
export function buildOrderRecord({ id, form, items, total, store }) {
  const isDelivery = form.deliveryMethod === DELIVERY_METHODS.DELIVERY
  const isCercado = isDelivery && form.addressType === ADDRESS_TYPES.CERCADO
  const isProvincia = isDelivery && form.addressType === ADDRESS_TYPES.PROVINCIA
  const pickupLabel = PICKUP_LOCATION_LABELS[form.pickupLocation] || form.pickupLocation

  let address
  if (isCercado) address = form.deliveryAddress
  else if (isProvincia) address = `${form.carrierCompany} — ${form.province}`
  else if (form.pickupLocation === 'otro') address = form.pickupAddressToConfirm
  else if (form.pickupLocation === 'en-tienda') address = store?.store_address?.trim() || pickupLabel
  else address = pickupLabel // texto legible, no el valor interno (p. ej. "plaza-colon")

  return {
    id, // UUID por intento: reintentar el mismo envío nunca crea un segundo pedido
    customer_first_name: form.firstName,
    customer_last_name: form.lastName,
    customer_name: `${form.firstName} ${form.lastName}`,
    phone: form.phone,
    address,
    // `city` ya admite NULL tras la migración 006; igual se envía un valor coherente
    city: isProvincia ? form.province : HOME_CITY,
    delivery_method: isDelivery ? 'Envío a domicilio' : 'Retiro en tienda',
    address_type: isDelivery ? form.addressType : null,
    delivery_medium: isCercado ? form.deliveryMedium : null,
    carrier_company: isProvincia ? form.carrierCompany : null,
    pickup_location: !isDelivery ? form.pickupLocation : null,
    pickup_address_to_confirm:
      !isDelivery && form.pickupLocation === 'otro' ? form.pickupAddressToConfirm : null,
    notes: form.notes || null,
    items: items.map((i) => ({
      product_id: i.id, // necesario para descontar stock al aceptar el pedido
      name: i.name,
      variant: i.variant,
      condition: i.condition,
      quantity: i.quantity,
      price: i.price, // precio vigente al enviar (el servidor lo valida contra products)
      regular_price: i.regularPrice ?? null, // precio habitual cuando había oferta/promoción
      offer: i.offer ? { kind: i.offer.kind, percent: i.offer.percent ?? null, note: i.offer.note ?? null } : null,
      subtotal: round2(i.price * i.quantity),
    })),
    total: round2(total),
  }
}

function friendlyOrderError(error) {
  // Mensajes propios del trigger (migraciones 006 y 009, en español)
  if (error.code === '23514' && !/^new row for relation/i.test(error.message || '')) {
    return error.message
  }
  if (!error.code) {
    return 'No hay conexión con el servidor. Revisa tu internet e inténtalo nuevamente.'
  }
  return 'No se pudo registrar tu pedido. Inténtalo nuevamente.'
}

// INSERT sin .select(): el rol anónimo no tiene permiso de lectura sobre `orders`.
// Devuelve { ok } o { ok:false, message, definitive, technical }.
//   definitive = el servidor respondió con error (el intento falló de verdad).
//   !definitive = sin respuesta (red): se conserva el id para reintentar sin duplicar.
export async function createOrder(record) {
  const { error } = await supabase.from('orders').insert(record)
  if (!error) return { ok: true }
  if (error.code === '23505') return { ok: true, duplicate: true } // ese intento ya estaba guardado
  console.error('Error al guardar el pedido:', error)
  return {
    ok: false,
    definitive: Boolean(error.code),
    // migración 009: el precio, el total o la disponibilidad ya no coinciden con lo que hay en la base
    cartChanged: error.hint === 'cart_changed' || /Revisa tu carrito/i.test(error.message || ''),
    message: friendlyOrderError(error),
    technical: `${error.code || 'sin código'}: ${error.message}`,
  }
}

// =====================================================================
// Administración de pedidos (solo usuarios autenticados; ver migración 006)
// =====================================================================
export const ORDER_STATUS = { PENDING: 'PENDING', ACCEPTED: 'ACCEPTED', CANCELLED: 'CANCELLED' }

export async function fetchOrders() {
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(1000)
  return { data: data || [], error }
}

// Las funciones SQL devuelven mensajes en español; los errores técnicos no se muestran.
function friendlyRpcError(error) {
  if (error.code === 'PGRST202' || /could not find the function/i.test(error.message || '')) {
    return 'Falta ejecutar la migración 006_v3_orders_stock.sql en Supabase.'
  }
  if (['42501', 'P0002', '22023', '23514'].includes(error.code) && !/^new row for relation/i.test(error.message || '')) {
    return error.message
  }
  if (!error.code) return 'No hay conexión con el servidor. Inténtalo nuevamente.'
  return 'No se pudo completar la operación. Inténtalo nuevamente.'
}

function rpcFailure(error) {
  console.error('Error en operación de pedido:', error)
  const message = friendlyRpcError(error)
  // El pedido cambió o desapareció desde otra sesión: conviene recargar la lista
  const stale = /Transición no permitida|Solo se pueden eliminar|Pedido no encontrado/.test(message)
  return { ok: false, message, stale }
}

// Aceptar / Cancelar / Recuperar: una sola operación atómica en la base de datos.
export async function setOrderStatus(orderId, newStatus) {
  const { data, error } = await supabase.rpc('admin_set_order_status', {
    p_order_id: orderId,
    p_new_status: newStatus,
  })
  if (error) return rpcFailure(error)
  return { ok: true, data }
}

// Solo elimina pedidos CANCELLED y nunca toca el stock.
export async function deleteCancelledOrder(orderId) {
  const { data, error } = await supabase.rpc('admin_delete_cancelled_order', { p_order_id: orderId })
  if (error) return rpcFailure(error)
  return { ok: true, data }
}
