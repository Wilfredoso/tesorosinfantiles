// Programación de publicaciones (hora de Bolivia, UTC-4 fijo) y simulación.
// Reglas = las del servidor (migración 013): visible solo si está ACTIVO + Publicado + inicio cumplido +
// fin NO cumplido + categoría activa. Al llegar el fin, pasa de Publicado a Preparado y se publica el
// sucesor elegido («al terminar, publicar…»). La simulación replica esos pasos sobre una copia en memoria.
import { fromEndAtIso } from './pricing.js'
import { hasVisual } from './media.js'

const OFFSET = '-04:00'
const ms = (v) => (v ? new Date(v).getTime() : null)

// «2026-10-31» + «08:00» -> instante ISO UTC del comienzo de ese minuto en La Paz (null si no es válido)
export function toStartAtIso(dateStr, timeStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '') || !/^\d{2}:\d{2}$/.test(timeStr || '')) return null
  const d = new Date(`${dateStr}T${timeStr}:00${OFFSET}`)
  if (Number.isNaN(d.getTime())) return null
  const back = fromEndAtIso(d.toISOString()) // rechaza fechas imposibles (31/02)
  return back.date === dateStr && back.time === timeStr ? d.toISOString() : null
}

// El fin vale hasta el final del minuto elegido (igual que las ofertas): «23:59» cubre hasta las 23:59:59
export function toEndAtIsoMinute(dateStr, timeStr) {
  const start = toStartAtIso(dateStr, timeStr)
  return start ? new Date(new Date(start).getTime() + 59_000).toISOString() : null
}

// Parte de fecha/hora (Bolivia) de un instante, para rellenar el formulario
export const partsOf = (iso) => (iso ? fromEndAtIso(iso) : { date: '', time: '' })

// Estado inicial del formulario de programación a partir de un registro
export function scheduleStateFrom(slide, now = Date.now()) {
  const start = partsOf(slide?.publish_at)
  const end = partsOf(slide?.unpublish_at)
  const futureStart = slide?.publish_at && ms(slide.publish_at) > now
  return {
    startMode: slide?.publish_at ? (futureStart ? 'scheduled' : 'keep') : 'now', // keep = ya empezó: se conserva su fecha
    startDate: start.date,
    startTime: start.time || '08:00',
    endEnabled: Boolean(slide?.unpublish_at),
    endDate: end.date,
    endTime: end.time || '23:59',
    thenId: slide?.then_publish_id || '',
  }
}

// Valida y convierte. Devuelve { errors, fields: { publish_at, unpublish_at, then_publish_id } }.
export function buildSchedule(state, original = {}, now = Date.now()) {
  const errors = {}
  const fields = { publish_at: null, unpublish_at: null, then_publish_id: null }

  if (state.startMode === 'keep') fields.publish_at = original.publish_at ?? null
  else if (state.startMode === 'scheduled') {
    const iso = toStartAtIso(state.startDate, state.startTime)
    if (!state.startDate) errors.startDate = 'Elige la fecha de inicio'
    else if (!iso) errors.startDate = 'Fecha u hora no válida'
    else if (ms(iso) <= now) errors.startDate = 'La fecha de inicio debe ser futura (para publicar ya, elige «Publicar ahora»)'
    else fields.publish_at = iso
  }

  if (state.endEnabled) {
    const iso = toEndAtIsoMinute(state.endDate, state.endTime)
    if (!state.endDate) errors.endDate = 'Elige la fecha de fin'
    else if (!iso) errors.endDate = 'Fecha u hora no válida'
    else if (ms(iso) <= now) errors.endDate = 'La fecha de fin debe ser futura'
    else if (fields.publish_at && ms(iso) <= ms(fields.publish_at)) errors.endDate = 'El fin debe ser posterior al inicio'
    else fields.unpublish_at = iso
    if (state.thenId) fields.then_publish_id = state.thenId
  }
  return { errors, fields }
}

// ¿Puede elegirse como «lo que se publica al terminar»? Mismo tipo y página, no publicado y con contenido visual.
export function successorOptions(slides, current) {
  return slides
    .filter((s) => s.id !== current?.id && s.kind === current.kind && s.page_key === current.page_key && s.status !== 'published' && hasVisual(s))
    .sort((a, b) => (a.status === b.status ? 0 : a.status === 'ready' ? -1 : 1))
}

// ---------------------------------------------------------------------------------------------
// Simulación: copia en memoria de las reglas del servidor (v4_hero_rollover_at + v4_hero_is_public)
// ---------------------------------------------------------------------------------------------
export function isPublicAt(s, at, categories = []) {
  if (!s.is_active || s.status !== 'published') return false
  if (s.publish_at && ms(s.publish_at) > at) return false
  if (s.unpublish_at && ms(s.unpublish_at) <= at) return false
  const cat = categories.find((c) => c.slug === s.page_key)
  return !(cat && cat.is_active === false)
}

// Devuelve { rows, visible }: rows = estado de cada registro en el instante `at` (tras vencimientos y relevos)
export function simulateAt(slides, at, categories = []) {
  const rows = slides.map((s) => ({ ...s }))
  for (let guard = 0; guard < 50; guard++) {
    const due = rows.filter((r) => r.status === 'published' && r.unpublish_at && ms(r.unpublish_at) <= at)
    if (!due.length) break
    const next = Math.min(...due.map((r) => ms(r.unpublish_at)))
    const expiring = rows.filter((r) => r.status === 'published' && r.unpublish_at && ms(r.unpublish_at) <= next)
    const pairs = expiring.filter((r) => r.then_publish_id).map((r) => ({ id: r.then_publish_id, kind: r.kind, page: r.page_key }))
    for (const r of expiring) Object.assign(r, { status: 'ready', publish_at: null, unpublish_at: null, then_publish_id: null })
    for (const y of rows) {
      if (y.status === 'published' || !hasVisual(y)) continue
      if (!pairs.some((p) => p.id === y.id && p.kind === y.kind && p.page === y.page_key)) continue
      const keepsEnd = y.unpublish_at && ms(y.unpublish_at) > next
      Object.assign(y, { status: 'published', is_active: true, publish_at: null, unpublish_at: keepsEnd ? y.unpublish_at : null, then_publish_id: keepsEnd ? y.then_publish_id : null })
    }
  }
  const byOrder = (a, b) => a.sort_order - b.sort_order || String(a.created_at || '').localeCompare(String(b.created_at || ''))
  return { rows, visible: rows.filter((r) => isPublicAt(r, at, categories)).sort(byOrder) }
}

// Texto corto de la programación de un registro
export function describeSchedule(slide, all = []) {
  const bits = []
  if (slide.publish_at) bits.push(`desde ${fmt(slide.publish_at)}`)
  if (slide.unpublish_at) bits.push(`hasta ${fmt(slide.unpublish_at)}`)
  if (slide.then_publish_id) {
    const next = all.find((s) => s.id === slide.then_publish_id)
    bits.push(`luego: «${next?.name || next?.title || 'otro elemento'}»`)
  }
  return bits.join(' · ')
}

function fmt(iso) {
  const { date, time } = fromEndAtIso(iso)
  const [y, m, d] = date.split('-')
  return `${d}/${m}/${y} ${time}`
}
