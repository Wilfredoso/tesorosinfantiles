// Opciones y etiquetas compartidas del nuevo flujo de "Finalizar Pedido".
// Centralizadas aquí para que el formulario, el resumen y el mensaje de
// WhatsApp usen siempre los mismos valores.

export const DELIVERY_METHODS = {
  DELIVERY: 'delivery',
  PICKUP: 'pickup',
}

export const ADDRESS_TYPES = {
  CERCADO: 'cercado',
  PROVINCIA: 'provincia',
}

export const DELIVERY_MEDIUMS = {
  DELIVERY: 'delivery',
  GUARDA_EQUIPAJE: 'guarda-equipaje',
}

// Ciudad de la tienda y de los puntos de retiro / entregas en Cercado
export const HOME_CITY = 'Cochabamba'

export const PICKUP_LOCATIONS = [
  { value: 'correo-ayacucho-heroinas', label: 'Correo - Ayacucho y Heroínas' },
  { value: 'plaza-colon', label: 'Plaza Colón' },
  { value: 'plaza-constitucion', label: 'Plaza Constitución' },
  { value: 'en-tienda', label: 'En tienda' },
  { value: 'otro', label: 'Otro Lugar' },
]

export const PICKUP_LOCATION_LABELS = PICKUP_LOCATIONS.reduce((acc, opt) => {
  acc[opt.value] = opt.label
  return acc
}, {})
