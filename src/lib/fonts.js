// Tipos de letra de Google Fonts añadidos desde el editor.
// El administrador pega el <link>/@import y la clase CSS que entrega fonts.google.com; aquí se LEEN
// solo los datos necesarios (nombre, pesos, URL de la hoja de estilos) y se reconstruye una URL limpia.
// Nunca se inserta el texto pegado tal cual: así no puede colarse CSS, HTML ni otras URL.

export const FONT_FALLBACKS = ['sans-serif', 'serif', 'cursive', 'monospace', 'fantasy']
const FAMILY_RE = /^[A-Za-z0-9][A-Za-z0-9 \-]{0,59}$/
const URL_RE = /https:\/\/fonts\.googleapis\.com\/css2?\?[^\s"'<>)]+/i
const AXIS_RE = /^[A-Za-z0-9@;,.\-]*$/

export const fontKey = (slug) => `f:${slug}`
export const slugFromKey = (key) => (typeof key === 'string' && key.startsWith('f:') ? key.slice(2) : null)

export function slugify(family) {
  return family
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

// "ital,wght@0,400;1,700" -> pesos; "wght@400;700" -> [400,700]; "wght@100..900" -> todos los múltiplos de 100
function weightsFromAxis(axis) {
  if (!axis) return []
  const [names, values] = axis.split('@')
  if (!values) return []
  const cols = names.split(',')
  const wIdx = cols.indexOf('wght')
  if (wIdx === -1) return []
  const set = new Set()
  for (const tuple of values.split(';')) {
    const w = tuple.split(',')[wIdx]
    if (!w) continue
    if (w.includes('..')) {
      const [lo, hi] = w.split('..').map(Number)
      for (let x = Math.ceil(lo / 100) * 100; x <= hi; x += 100) set.add(x)
    } else set.add(Number(w))
  }
  return [...set].filter((n) => Number.isInteger(n) && n >= 100 && n <= 900 && n % 100 === 0).sort((a, b) => a - b)
}

// Entrada: lo que se pega (link / @import) y la clase CSS. Devuelve { ok, font } o { ok:false, error }.
export function parseGoogleFont({ snippet = '', cssClass = '' } = {}) {
  const decoded = String(snippet).replace(/&amp;/g, '&')
  const match = decoded.match(URL_RE)
  if (!match) {
    if (/fonts\.googleapis\.com\/css\?/i.test(decoded)) {
      return { ok: false, error: 'Ese enlace usa la API antigua de Google Fonts. Vuelve a copiar el código desde fonts.google.com (debe contener «css2?family=»).' }
    }
    return { ok: false, error: 'No encontré un enlace de Google Fonts. Pega el <link …> o el @import tal como los entrega fonts.google.com.' }
  }
  let url
  try {
    url = new URL(match[0])
  } catch {
    return { ok: false, error: 'El enlace de Google Fonts no es válido.' }
  }
  if (!/\/css2$/.test(url.pathname)) {
    return { ok: false, error: 'Usa el enlace «css2» que entrega fonts.google.com (la API antigua ya no se admite).' }
  }

  // Cada parámetro family=… : "Nombre:ejes" (el + o %20 ya vienen decodificados como espacio)
  const specs = url.search
    .slice(1)
    .split('&')
    .filter((p) => p.startsWith('family='))
    .map((p) => decodeURIComponent(p.slice(7).replace(/\+/g, ' ')))
  if (!specs.length) return { ok: false, error: 'El enlace no indica ningún tipo de letra (family=…).' }
  const parsed = specs.map((s) => {
    const i = s.indexOf(':')
    return { family: (i === -1 ? s : s.slice(0, i)).trim(), axis: i === -1 ? '' : s.slice(i + 1).trim() }
  })

  // Clase CSS: font-family, font-weight, font-style
  const css = String(cssClass)
  const ff = css.match(/font-family\s*:\s*([^;}]+)/i)?.[1] || ''
  const classFamily = ff.match(/["']([^"']+)["']/)?.[1]?.trim() || (ff.split(',')[0] || '').replace(/["']/g, '').trim()
  const generic = (ff.split(',').map((x) => x.trim().replace(/["']/g, '').toLowerCase()).filter((x) => FONT_FALLBACKS.includes(x)).pop()) || 'sans-serif'
  const classWeight = Number(css.match(/font-weight\s*:\s*(\d{3})/i)?.[1])
  const classStyle = css.match(/font-style\s*:\s*(italic|normal)/i)?.[1]?.toLowerCase()

  let chosen = parsed[0]
  if (classFamily) {
    chosen = parsed.find((p) => p.family.toLowerCase() === classFamily.toLowerCase())
    if (!chosen) return { ok: false, error: `La clase CSS usa «${classFamily}», pero el enlace trae ${parsed.map((p) => `«${p.family}»`).join(', ')}. Copia el enlace y la clase del mismo tipo de letra.` }
  }
  if (!FAMILY_RE.test(chosen.family)) return { ok: false, error: 'El nombre del tipo de letra contiene caracteres no permitidos.' }
  if (!AXIS_RE.test(chosen.axis)) return { ok: false, error: 'El enlace contiene valores no admitidos.' }

  const weights = weightsFromAxis(chosen.axis)
  const finalWeights = weights.length ? weights : [classWeight >= 100 && classWeight <= 900 && classWeight % 100 === 0 ? classWeight : 400]
  const defaultWeight = finalWeights.includes(classWeight) ? classWeight : finalWeights.includes(400) ? 400 : finalWeights[0]
  const slug = slugify(chosen.family)
  if (!slug) return { ok: false, error: 'No se pudo generar un identificador para este tipo de letra.' }

  // URL reconstruida SOLO con el tipo de letra elegido
  const familyParam = encodeURIComponent(chosen.family).replace(/%20/g, '+') + (chosen.axis ? `:${chosen.axis}` : '')
  const css_url = `https://fonts.googleapis.com/css2?family=${familyParam}&display=swap`

  const warnings = []
  if (!cssClass.trim()) warnings.push('No pegaste la clase CSS: se usará «sans-serif» como respaldo y el peso normal.')
  if (parsed.length > 1) warnings.push(`El enlace trae ${parsed.length} tipos de letra; solo se añade «${chosen.family}».`)

  return {
    ok: true,
    warnings,
    font: {
      slug,
      family: chosen.family,
      css_url,
      fallback: generic,
      weights: finalWeights,
      default_weight: defaultWeight,
      style: classStyle === 'italic' ? 'italic' : 'normal',
    },
  }
}

// font-family listo para usar en CSS (con comillas y respaldo genérico)
export const cssFontFamily = (font) => `"${font.family}", ${font.fallback || 'sans-serif'}`
