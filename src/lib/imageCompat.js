// V7 · F8 — Compatibilidad de imágenes subidas desde el panel.
//
// Safari muestra AVIF recién desde la versión 16 (iOS 16). En iPhone con iOS 15 (p. ej. iPhone 7 Plus, que no
// se actualiza más) Safari y Chrome —que en iPhone usa el mismo motor— no muestran las fotos .avif.
// Por eso, antes de subir, una imagen AVIF se convierte en el navegador del administrador a WebP (iOS 14+),
// o a JPG si el navegador no puede crear WebP. Mismo tamaño en píxeles. Los demás formatos se suben tal cual.

export const WEBP_QUALITY = 0.9

// V7 · F9: ¿los primeros bytes son de un AVIF? (caja «ftyp» con marca avif/avis)
export function isAvifHeader(bytes) {
  if (!bytes || bytes.length < 12) return false
  const ascii = (a, b) => String.fromCharCode(...bytes.slice(a, b))
  return ascii(4, 8) === 'ftyp' && ['avif', 'avis'].includes(ascii(8, 12))
}

async function readHeader(file) {
  try {
    if (typeof file?.slice !== 'function') return null
    const part = file.slice(0, 12)
    const buf = typeof part.arrayBuffer === 'function' ? await part.arrayBuffer() : null
    return buf ? Array.from(new Uint8Array(buf)) : null
  } catch {
    return null
  }
}

// ¿Hay que convertir este archivo? (AVIF por tipo o por extensión)
export function needsConversion(file) {
  const type = String(file?.type || '').toLowerCase()
  const name = String(file?.name || '').toLowerCase()
  return type === 'image/avif' || name.endsWith('.avif')
}

// Nombre del archivo convertido: misma base, nueva extensión («libros.avif» → «libros.webp»)
export function convertedName(name, ext) {
  const base = String(name || 'imagen').replace(/\.[^./\\]+$/, '') || 'imagen'
  return `${base}.${ext}`
}

export class ImageConversionError extends Error {}

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file)
    } catch {
      /* se intenta con <img> */
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality))

// Devuelve un File listo para subir: el mismo si no hace falta convertirlo; si no, WebP (o JPG).
// Si el navegador no puede abrir la imagen, lanza ImageConversionError con un mensaje para el administrador.
// V7 · F9: también se reconoce un AVIF por su contenido (p. ej. un «.jpg» que en realidad es AVIF).
export async function isAvifFile(file) {
  return needsConversion(file) || isAvifHeader(await readHeader(file))
}

export async function toCompatibleImage(file) {
  if (!(await isAvifFile(file))) return file
  let source
  try {
    source = await decode(file)
  } catch {
    throw new ImageConversionError(`No se pudo abrir «${file.name}». Conviértela a JPG, PNG o WebP y vuelve a subirla.`)
  }
  const width = source.width || source.naturalWidth
  const height = source.height || source.naturalHeight
  if (!width || !height) throw new ImageConversionError(`No se pudo abrir «${file.name}». Conviértela a JPG, PNG o WebP y vuelve a subirla.`)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(source, 0, 0, width, height)
  if (typeof source.close === 'function') source.close()

  let blob = await toBlob(canvas, 'image/webp', WEBP_QUALITY)
  let ext = 'webp'
  if (!blob || blob.type !== 'image/webp') {
    // Sin WebP: JPG sobre fondo blanco (JPG no tiene transparencia)
    const flat = document.createElement('canvas')
    flat.width = width
    flat.height = height
    const fctx = flat.getContext('2d')
    fctx.fillStyle = '#ffffff'
    fctx.fillRect(0, 0, width, height)
    fctx.drawImage(canvas, 0, 0)
    blob = await toBlob(flat, 'image/jpeg', WEBP_QUALITY)
    ext = 'jpg'
  }
  if (!blob) throw new ImageConversionError(`No se pudo convertir «${file.name}». Conviértela a JPG, PNG o WebP y vuelve a subirla.`)
  return new File([blob], convertedName(file.name, ext), { type: blob.type, lastModified: Date.now() })
}
