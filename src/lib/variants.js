// Las variantes se guardan como texto separado por comas en products.variant
// ("Rojo, Azul, Verde"). Devuelve la lista limpia: sin vacíos ni repetidas.
export function parseVariants(raw) {
  if (!raw || typeof raw !== 'string') return []
  const seen = new Set()
  const out = []
  for (const part of raw.split(',')) {
    const v = part.trim()
    if (v && !seen.has(v)) {
      seen.add(v)
      out.push(v)
    }
  }
  return out
}
