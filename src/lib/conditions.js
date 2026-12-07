// Condiciones que el admin puede elegir (V4). «Oferta Nuevo» y «Oferta Usado» ya no se ofrecen,
// pero siguen existiendo como valores históricos (productos antiguos y pedidos guardados).
export const CONDITIONS = ['Nuevo', 'Usado', 'En Oferta', 'En Promoción']
export const LEGACY_CONDITIONS = ['Oferta Nuevo', 'Oferta Usado']

export const CONDITION_NEW = 'Nuevo'
export const CONDITION_USED = 'Usado'
export const CONDITION_SALE = 'En Oferta'
export const CONDITION_PROMO = 'En Promoción'

export const isLegacyCondition = (c) => LEGACY_CONDITIONS.includes(c)

export const CONDITION_STYLES = {
  Nuevo: { dot: 'bg-mint-500', bg: 'bg-mint-100', text: 'text-mint-600' },
  Usado: { dot: 'bg-coral-500', bg: 'bg-coral-100', text: 'text-coral-700' },
  'En Oferta': { dot: 'bg-red-500', bg: 'bg-red-50', text: 'text-red-700' },
  'En Promoción': { dot: 'bg-purple-500', bg: 'bg-purple-50', text: 'text-purple-700' },
  // Históricos: se siguen dibujando igual que antes
  'Oferta Nuevo': { dot: 'bg-red-500', bg: 'bg-red-50', text: 'text-red-700' },
  'Oferta Usado': { dot: 'bg-purple-500', bg: 'bg-purple-50', text: 'text-purple-700' },
}

export const DEFAULT_CONDITION = 'Nuevo'
