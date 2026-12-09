// V7-M3 — Filtro del catálogo de Meta por palabras (funciones puras). El catálogo personal que Meta creó
// automáticamente mezcla productos de la tienda con ropa de adultos y otros artículos: aquí se decide qué es
// «relacionado», qué «por revisar» y qué «descartado». Las reglas las edita la propietaria en el panel.
import { fold } from './detect.mjs'

// Reglas iniciales (las mismas que siembra la migración 022; la propietaria las corrige en el panel)
export const DEFAULT_RULES = {
  exclude: ['jean', 'pantalón', 'short', 'polera', 'blusa', 'vestido', 'camisa', 'chompa', 'falda', 'zara', 'zapatilla', 'mujer', 'dama', 'hombre', 'caballero', 'adulto', 'calza', 'brasier', 'lencería', 'chamarra', 'casaca', 'perfume', 'maquillaje'],
  include: ['niño', 'niña', 'bebé', 'infantil', 'juguete', 'libro', 'cuento', 'peluche', 'rompecabezas', 'didáctico', 'montessori', 'lego', 'muñeca', 'crayones', 'plastilina', 'stickers', 'sonajero', 'colorear', 'baby', 'kids'],
}

export const MAX_TERM = 40
export const normalizeTerm = (t) => fold(String(t ?? '').trim()).replace(/\s+/g, ' ').slice(0, MAX_TERM)

// «jean» coincide con «jean», «jeans»; «niño» con «niños», «Niño»; frases de varias palabras también.
const termRegex = (term) => {
  const esc = normalizeTerm(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')
  return new RegExp(`(^|[^a-z0-9])${esc}(es|s)?(?=$|[^a-z0-9])`)
}

export function compileRules(rules) {
  const list = (arr) => {
    const seen = new Map() // clave sin tildes → palabra tal como la escribió la propietaria
    for (const raw of arr || []) {
      const key = normalizeTerm(raw)
      if (key.length >= 2 && !seen.has(key)) seen.set(key, String(raw).trim().slice(0, MAX_TERM))
    }
    return [...seen].map(([key, term]) => ({ term, re: termRegex(key) }))
  }
  return { exclude: list(rules?.exclude), include: list(rules?.include) }
}

const itemText = (item) => fold([item?.message, item?.extra?.description].filter(Boolean).join(' \n '))

// → { relevance: 'relevant' | 'review' | 'excluded', reason }
export function classifyRelevance(item, compiled) {
  if (item?.relevance_override === 'keep') return { relevance: 'relevant', reason: 'Mantenido a mano' }
  if (item?.relevance_override === 'discard') return { relevance: 'excluded', reason: 'Descartado a mano' }
  const text = itemText(item)
  const name = fold(item?.message || '')
  const ex = compiled.exclude.filter((r) => r.re.test(text)).map((r) => r.term)
  const inc = compiled.include.filter((r) => r.re.test(text)).map((r) => r.term)
  const incName = compiled.include.filter((r) => r.re.test(name)).map((r) => r.term)
  const exName = compiled.exclude.filter((r) => r.re.test(name)).map((r) => r.term)
  if (exName.length && !incName.length) return { relevance: 'excluded', reason: `Excluye: ${exName.slice(0, 3).join(', ')}` }
  if (incName.length && !exName.length) return { relevance: 'relevant', reason: `Incluye: ${incName.slice(0, 3).join(', ')}` }
  if (ex.length && !inc.length) return { relevance: 'excluded', reason: `Excluye: ${ex.slice(0, 3).join(', ')}` }
  if (inc.length && !ex.length) return { relevance: 'relevant', reason: `Incluye: ${inc.slice(0, 3).join(', ')}` }
  if (ex.length && inc.length) return { relevance: 'review', reason: `Mezcla: ${inc[0]} / ${ex[0]}` }
  return { relevance: 'review', reason: 'Sin palabras clave' }
}

export function relevanceCounts(items, compiled) {
  const out = { relevant: 0, review: 0, excluded: 0 }
  for (const it of items) out[classifyRelevance(it, compiled).relevance]++
  return out
}
