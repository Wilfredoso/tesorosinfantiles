// V7-M5g: ordenar las fotos de un producto. La primera es la principal.
// Funciones puras: siempre devuelven una lista nueva (nunca modifican la original).

// Mueve la foto de la posición «from» a la posición «to» (las demás se corren).
export function moveImage(list, from, to) {
  const arr = Array.isArray(list) ? [...list] : []
  if (!Number.isInteger(from) || !Number.isInteger(to)) return arr
  if (from < 0 || from >= arr.length) return arr
  const dest = Math.max(0, Math.min(arr.length - 1, to))
  if (dest === from) return arr
  const [item] = arr.splice(from, 1)
  arr.splice(dest, 0, item)
  return arr
}

// Pasa la foto al primer lugar.
export const makePrimary = (list, index) => moveImage(list, index, 0)
