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

// V7 · FASE 3: qué hace «Agregar al carrito» según las variantes (mismas reglas que el icono de las fichas).
//   sin variantes → { add: true, variant: null } · una → { add: true, variant: esa }
//   dos o más: con una elegida → { add: true, variant: elegida } · sin elegir → { choose: true } (VariantDialog)
export function addToCartAction(options = [], selected = '') {
  if (options.length > 1) return selected && options.includes(selected) ? { add: true, variant: selected } : { choose: true }
  if (options.length === 1) return { add: true, variant: options[0] }
  return { add: true, variant: null }
}
