// Validación y normalización del formulario "Finalizar pedido".
// Funciones puras, sin dependencias de React: se reutilizan al escribir y al enviar.
import { ADDRESS_TYPES, DELIVERY_METHODS } from './checkoutOptions.js'

export const NAME_MAX = 40
export const PHONE_LENGTH = 8
export const TEXT_MAX = 200
export const NOTES_MAX = 500

const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M}\s'’.-]*$/u

// Mientras el cliente escribe: todo en MAYÚSCULAS
export const toUpperInput = (value) => String(value ?? '').toLocaleUpperCase('es')

// Antes de guardar/enviar: mayúsculas, sin espacios sobrantes
export const normalizeName = (value) => toUpperInput(value).replace(/\s+/g, ' ').trim()

// Solo dígitos, máximo 8. Si pegan "+591 69413321" se descarta el código de país.
export function sanitizePhone(value) {
  let digits = String(value ?? '').replace(/\D/g, '')
  if (digits.length === 11 && digits.startsWith('591')) digits = digits.slice(3)
  return digits.slice(0, PHONE_LENGTH)
}

export const isValidPhone = (value) => /^[0-9]{8}$/.test(value)

export function validateName(value, label) {
  const v = normalizeName(value)
  if (!v) return `Ingresa tu ${label}`
  if (v.length > NAME_MAX) return `Máximo ${NAME_MAX} caracteres`
  if (!NAME_RE.test(v)) return 'Usa solo letras, espacios, guiones o apóstrofes'
  return null
}

export function validatePhone(value) {
  if (!value) return 'Ingresa tu celular'
  if (!isValidPhone(value)) return `Tu celular debe tener exactamente ${PHONE_LENGTH} dígitos`
  return null
}

const requiredText = (value, message) => {
  const v = String(value ?? '').trim()
  if (!v) return message
  if (v.length > TEXT_MAX) return `Máximo ${TEXT_MAX} caracteres`
  return null
}

// Devuelve { campo: mensaje } solo con los campos inválidos del flujo activo.
export function validateCheckout(form) {
  const e = {}
  const set = (key, msg) => {
    if (msg) e[key] = msg
  }

  set('firstName', validateName(form.firstName, 'nombre'))
  set('lastName', validateName(form.lastName, 'apellido'))
  set('phone', validatePhone(form.phone))

  if (form.deliveryMethod === DELIVERY_METHODS.DELIVERY) {
    if (!form.addressType) {
      e.addressType = 'Selecciona el tipo de dirección de envío'
    } else if (form.addressType === ADDRESS_TYPES.CERCADO) {
      if (!form.deliveryMedium) e.deliveryMedium = 'Selecciona el medio de envío'
      set('deliveryAddress', requiredText(form.deliveryAddress, 'Ingresa la dirección de entrega'))
    } else if (form.addressType === ADDRESS_TYPES.PROVINCIA) {
      set('carrierCompany', requiredText(form.carrierCompany, 'Ingresa la empresa o línea de transporte'))
      set('province', requiredText(form.province, 'Ingresa la provincia o departamento'))
    }
  } else {
    if (!form.pickupLocation) e.pickupLocation = 'Selecciona el lugar de retiro'
    else if (form.pickupLocation === 'otro') {
      set('pickupAddressToConfirm', requiredText(form.pickupAddressToConfirm, 'Indica la dirección a confirmar'))
    }
  }

  if (String(form.notes ?? '').length > NOTES_MAX) e.notes = `Máximo ${NOTES_MAX} caracteres`
  return e
}

// Copia limpia del formulario: es la que se guarda y se envía por WhatsApp.
export function normalizeCheckoutForm(form) {
  const t = (v) => String(v ?? '').trim()
  return {
    ...form,
    firstName: normalizeName(form.firstName),
    lastName: normalizeName(form.lastName),
    phone: sanitizePhone(form.phone),
    deliveryAddress: t(form.deliveryAddress),
    carrierCompany: t(form.carrierCompany),
    province: t(form.province),
    pickupAddressToConfirm: t(form.pickupAddressToConfirm),
    notes: t(form.notes),
  }
}
