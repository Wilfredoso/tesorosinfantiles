// Datos complementarios de un producto (V5): límite de imágenes, estado detallado de los usados y
// dimensiones. Utilidad ÚNICA: formulario de administración, tarjetas, detalle, Lightbox y PDF
// (V5-6 y V5-7) deben formatear y validar desde aquí, sin repetir la lógica.
// Columnas en la base (migración 015, todas opcionales): condition_detail, width_cm, length_cm.
// Un producto V4 no tiene esas columnas con valor (null) y se comporta exactamente igual que antes.
import { CONDITION_USED } from './conditions.js'

// ---------------------------------------------------------------------------
// Imágenes
// ---------------------------------------------------------------------------
// Límite único de imágenes por producto (V4: 4; V5-6: 7). La base de datos no limita la cantidad
// (products.images es text[] sin restricción); el carrusel del detalle y el Lightbox admiten cualquier número.
export const MAX_PRODUCT_IMAGES = 7

// ---------------------------------------------------------------------------
// Estado detallado de productos usados
// ---------------------------------------------------------------------------
// La condición principal (products.condition) NO cambia: filtros, precios y pedidos siguen usándola.
// condition_detail solo afina la descripción cuando la condición es «Usado».
export const CONDITIONS_WITH_DETAIL = [CONDITION_USED]

export const USED_DETAILS = [
  { value: 'usado', label: 'Usado' },
  { value: 'buen-estado', label: 'Usado En Buen estado' },
  { value: 'como-nuevo', label: 'Usado Como nuevo' },
  { value: 'estado-regular', label: 'Usado En Estado regular' },
  { value: 'con-detalles', label: 'Usado Con detalles' },
]
export const DEFAULT_USED_DETAIL = 'usado'

export const isUsedDetail = (v) => USED_DETAILS.some((d) => d.value === v)
export const conditionAllowsDetail = (condition) => CONDITIONS_WITH_DETAIL.includes(condition)

// Detalle válido del producto o null (también null si la condición ya no es «Usado»)
export function usedDetailOf(product) {
  if (!conditionAllowsDetail(product?.condition)) return null
  return isUsedDetail(product?.condition_detail) ? product.condition_detail : null
}

// Texto para mostrar: «Usado En Buen estado», o la condición principal si no hay detalle
export function conditionLabel(product) {
  const detail = usedDetailOf(product)
  if (detail) return USED_DETAILS.find((d) => d.value === detail).label
  return product?.condition || ''
}

// Texto de la insignia pública: el detalle solo cuando la insignia que se muestra es «Usado»
// (con una oferta vencida, la insignia desaparece y esto devuelve null igualmente).
export const badgeLabelFor = (product, badgeCondition) => (badgeCondition && badgeCondition === product?.condition ? conditionLabel(product) : null)

// Valor a guardar: el detalle solo se conserva si la condición lo admite (la base hace lo mismo)
export const usedDetailForSave = (condition, detail) => (conditionAllowsDetail(condition) && isUsedDetail(detail) ? detail : null)

// ---------------------------------------------------------------------------
// Dimensiones (cm): opcionales, numéricas y positivas; hasta 2 decimales
// ---------------------------------------------------------------------------
export const DIMENSION_MAX_CM = 10000
export const DIMENSION_FIELDS = [
  { key: 'width_cm', label: 'Ancho' },
  { key: 'length_cm', label: 'Largo' },
]

// Valor numérico válido o null. Acepta number o texto («15», «12,5»). Nunca lanza error.
export function normalizeDimension(value) {
  if (value === null || value === undefined) return null
  const raw = typeof value === 'string' ? value.trim().replace(',', '.') : value
  if (raw === '') return null
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n) || n <= 0 || n > DIMENSION_MAX_CM) return null
  return Math.round(n * 100) / 100
}

// Validación de un campo del formulario: null si es válido (vacío también es válido)
export function validateDimension(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null
  const raw = String(value).trim().replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return 'Usa un número positivo con hasta 2 decimales'
  const n = Number(raw)
  if (n <= 0) return 'Debe ser mayor que 0'
  if (n > DIMENSION_MAX_CM) return `Máximo ${DIMENSION_MAX_CM} cm`
  return null
}

export const dimensionsOf = (product) => ({
  width: normalizeDimension(product?.width_cm),
  length: normalizeDimension(product?.length_cm),
})

export const hasDimensions = (product) => {
  const { width, length } = dimensionsOf(product)
  return width != null || length != null
}

// 15 -> «15»; 12.5 -> «12,5» (coma decimal, como se escribe en Bolivia)
export const formatCm = (n) => `${String(Math.round(n * 100) / 100).replace('.', ',')} cm`

// «15 cm × 10 cm». Si solo hay una medida: «Ancho 15 cm» / «Largo 10 cm». Sin medidas: null (no mostrar nada).
export function formatDimensions(product) {
  const { width, length } = dimensionsOf(product)
  if (width != null && length != null) return `${formatCm(width)} × ${formatCm(length)}`
  if (width != null) return `Ancho ${formatCm(width)}`
  if (length != null) return `Largo ${formatCm(length)}`
  return null
}

// V7 · FASE 5 — «Desc. Catálogo PDF» (products.catalog_description / meta_candidates.catalog_description,
// migración 032): resumen corto para la ficha del Catálogo PDF. No reemplaza a la descripción.
export const CATALOG_DESC_MAX = 250
export function catalogDescForSave(value) {
  const text = String(value ?? '').replace(/\r\n?/g, '\n').trim().slice(0, CATALOG_DESC_MAX)
  return text || null
}
