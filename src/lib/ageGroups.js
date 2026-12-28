// Edad recomendada de los productos.
// V7 · FASE 1: cada producto tiene una edad mínima y una máxima, en meses (min_age_months / max_age_months).
//   min = null → sin edad indicada · max = null → sin límite máximo («Desde 1 año»)
// Los grupos fijos anteriores (age_groups) quedan solo como respaldo y para convertir datos antiguos.

// Grupos de V3 (respaldo). Se conservan para leer productos que todavía no tienen la edad en meses.
export const AGE_GROUPS = ['0-12 meses', '1-2 años', '2-3 años', '3-4 años', '4-5 años', '5-6 años']
const GROUP_MONTHS = { '0-12 meses': [0, 12], '1-2 años': [12, 24], '2-3 años': [24, 36], '3-4 años': [36, 48], '4-5 años': [48, 60], '5-6 años': [60, 72] }

export const AGE_MAX_MONTHS = 216 // 18 años
export const AGE_MAX_YEARS_INPUT = 17 // el formulario permite hasta 17 años y 11 meses
export const AGE_FILTER_YEARS = Array.from({ length: 13 }, (_, i) => i) // filtros de la Tienda: 0 a 12 años

const isMonths = (v) => Number.isInteger(v) && v >= 0 && v <= AGE_MAX_MONTHS
const toInt = (v) => (v === null || v === undefined || v === '' ? null : Number(v))

// Misma conversión que la migración 030: mínima del grupo más bajo, máxima del más alto.
export function rangeFromAgeGroups(groups) {
  const known = (Array.isArray(groups) ? groups : []).map((g) => GROUP_MONTHS[String(g).trim()]).filter(Boolean)
  if (!known.length) return { min: null, max: null }
  return { min: Math.min(...known.map((b) => b[0])), max: Math.max(...known.map((b) => b[1])) }
}

// Edad del producto en meses. Si todavía no tiene la edad en meses (antes de la migración 030), se calcula
// desde los grupos anteriores.
export function productAgeRange(p) {
  const min = toInt(p?.min_age_months)
  const max = toInt(p?.max_age_months)
  if (isMonths(min)) return { min, max: isMonths(max) && max >= min ? max : null }
  return rangeFromAgeGroups(p?.age_groups)
}

// ---------- texto ----------
// 12 → «1 año» · 24 → «2 años» · 18 → «18 meses» · 30 → «2 años y 6 meses» · 1 → «1 mes»
export function formatMonths(m) {
  if (m >= 12 && m % 12 === 0) return `${m / 12} ${m === 12 ? 'año' : 'años'}`
  if (m >= 24) {
    const y = Math.floor(m / 12)
    const r = m % 12
    return `${y} años y ${r} ${r === 1 ? 'mes' : 'meses'}`
  }
  return `${m} ${m === 1 ? 'mes' : 'meses'}`
}

// Texto único de la edad (sin el prefijo «Edad:»). Sin edad → ''.
//   0–12 → «0 a 12 meses» · 12–36 → «1 a 3 años» · 12 y sin límite → «Desde 1 año» · 0 y sin límite → «Desde el nacimiento»
export function formatAgeRange(min, max) {
  const lo = toInt(min)
  const hi = toInt(max)
  if (!isMonths(lo)) return ''
  if (!isMonths(hi) || hi < lo) return lo === 0 ? 'Desde el nacimiento' : `Desde ${formatMonths(lo)}`
  if (hi === lo) return lo === 0 ? 'Recién nacido' : formatMonths(lo)
  const yearsOk = (m) => m === 0 || m % 12 === 0
  if (hi >= 24 && yearsOk(lo) && yearsOk(hi)) return `${lo / 12} a ${hi / 12} años`
  if (hi < 24) return `${lo} a ${hi} meses`
  return `${lo === 0 ? '0 meses' : formatMonths(lo)} a ${formatMonths(hi)}`
}

export const formatProductAge = (p) => {
  const r = productAgeRange(p)
  return formatAgeRange(r.min, r.max)
}

// Compatibilidad: algunas pantallas antiguas llaman a formatAgeGroups con la lista de grupos.
export function formatAgeGroups(ageGroups) {
  const r = rangeFromAgeGroups(ageGroups)
  return formatAgeRange(r.min, r.max) || 'Todas las edades'
}

// ---------- formulario ----------
export const monthsFromParts = (years, months) => (years === '' || years === null || years === undefined ? null : Number(years) * 12 + Number(months || 0))
export const partsFromMonths = (m) => (isMonths(toInt(m)) ? { years: Math.floor(m / 12), months: m % 12 } : { years: '', months: 0 })

// Error en español o null
export function validateAgeRange(min, max) {
  const lo = toInt(min)
  const hi = toInt(max)
  if (lo === null) return hi === null ? null : 'Indica primero la edad mínima.'
  if (!isMonths(lo)) return 'La edad mínima debe estar entre 0 meses y 18 años.'
  if (hi === null) return null
  if (!isMonths(hi)) return 'La edad máxima debe estar entre 0 meses y 18 años.'
  if (hi < lo) return 'La edad mínima no puede superar la máxima.'
  return null
}

export const AGE_PRESETS = [
  { label: '0–12 meses', min: 0, max: 12 },
  { label: '1–3 años', min: 12, max: 36 },
  { label: '2–5 años', min: 24, max: 60 },
  { label: '3–6 años', min: 36, max: 72 },
  { label: 'Desde 1 año', min: 12, max: null },
  { label: 'Desde el nacimiento', min: 0, max: null },
]

// ---------- filtros de la Tienda ----------
// { mode: 'min', min: años }               → «X años y más»: productos aptos a partir de esa edad
//                                            (su edad máxima supera X años, o no tiene límite)
// { mode: 'range', from: años, to: años|null } → productos cuyo rango se cruza con el elegido (to null = sin límite)
// null → sin filtro de edad. Los productos sin edad no aparecen mientras haya un filtro de edad.
export function normalizeAgeFilter(f) {
  if (!f || typeof f !== 'object') return null
  const yr = (v) => (Number.isInteger(Number(v)) && v !== '' && v !== null && Number(v) >= 0 && Number(v) <= 18 ? Number(v) : null)
  if (f.mode === 'min') {
    const min = yr(f.min)
    return min === null ? null : { mode: 'min', min }
  }
  if (f.mode === 'range') {
    const from = yr(f.from) ?? 0
    const to = f.to === null || f.to === undefined || f.to === '' ? null : yr(f.to)
    if (to !== null && to <= from) return null
    if (from === 0 && to === null) return null // «de 0 a sin límite» no filtra nada
    return { mode: 'range', from, to }
  }
  return null
}

export function ageMatches(product, filter) {
  const f = normalizeAgeFilter(filter)
  if (!f) return true
  const { min, max } = productAgeRange(product)
  if (min === null) return false
  if (f.mode === 'min') return max === null || max > f.min * 12
  const from = f.from * 12
  const to = f.to === null ? null : f.to * 12
  return (to === null || min < to) && (max === null || max > from)
}

const years = (n) => `${n} ${n === 1 ? 'año' : 'años'}`
export function describeAgeFilter(filter) {
  const f = normalizeAgeFilter(filter)
  if (!f) return ''
  if (f.mode === 'min') return `${years(f.min)} y más`
  if (f.to === null) return `desde ${years(f.from)}`
  return `de ${f.from} a ${years(f.to)}`
}
