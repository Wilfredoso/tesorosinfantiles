// V7-M5 — Descarga segura de imágenes de Meta (solo servidor).
//   · Solo https y solo servidores de Meta (anti-SSRF), redirecciones revisadas una por una (máx. 3).
//   · Tope de 5 MB leyendo por partes (igual que MEDIA_RULES.image) y tiempo máximo.
//   · El tipo se comprueba por los primeros bytes (JPG, PNG o WebP), no por lo que diga el servidor.
//   · SHA-256 del contenido: la misma foto se guarda una sola vez aunque la usen varios productos.
import { createHash } from 'node:crypto'

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const ALLOWED_IMAGE_HOSTS = ['fbcdn.net', 'fbsbx.com', 'facebook.com', 'cdninstagram.com']
const TIMEOUT_MS = 10000

export function isAllowedImageUrl(raw) {
  let u
  try {
    u = new URL(raw)
  } catch {
    return false
  }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false
  const host = u.hostname.toLowerCase()
  return ALLOWED_IMAGE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))
}

export function sniffImage(buf) {
  if (!buf || buf.length < 12) return null
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' }
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { mime: 'image/png', ext: 'png' }
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' }
  return null
}

// Ancho y alto leyendo la cabecera (sin librerías)
export function imageSize(buf, mime) {
  try {
    if (mime === 'image/png') return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
    if (mime === 'image/webp') {
      const kind = buf.toString('ascii', 12, 16)
      if (kind === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) }
      if (kind === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff }
      if (kind === 'VP8L') {
        const b = buf.readUInt32LE(21)
        return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 }
      }
    }
    if (mime === 'image/jpeg') {
      let i = 2
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) return null
        const marker = buf[i + 1]
        const len = buf.readUInt16BE(i + 2)
        if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf))
          return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) }
        i += 2 + len
      }
    }
  } catch {
    /* cabecera incompleta */
  }
  return null
}

export class ImageError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

// Sigue redirecciones a mano revisando cada destino (nunca sale de los servidores de Meta)
async function safeFetch(url, { fetchImpl, headers = {}, maxRedirects = 3 }) {
  let current = url
  for (let i = 0; i <= maxRedirects; i++) {
    if (!isAllowedImageUrl(current)) throw new ImageError('host_not_allowed', 'La imagen no está en un servidor de Meta')
    const res = await fetchImpl(current, { redirect: 'manual', headers: { Accept: 'image/*', ...headers }, signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      current = new URL(res.headers.get('location'), current).toString()
      continue
    }
    return res
  }
  throw new ImageError('too_many_redirects', 'Demasiadas redirecciones')
}

async function readCapped(res, max) {
  const len = Number(res.headers.get('content-length') || 0)
  if (len > max) throw new ImageError('too_big', 'La imagen supera 5 MB')
  if (!res.body?.getReader) {
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length > max) throw new ImageError('too_big', 'La imagen supera 5 MB')
    return buf
  }
  const reader = res.body.getReader()
  const parts = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > max) {
      await reader.cancel().catch(() => {})
      throw new ImageError('too_big', 'La imagen supera 5 MB')
    }
    parts.push(Buffer.from(value))
  }
  return Buffer.concat(parts)
}

// Lee solo los primeros bytes y corta la descarga (aunque el servidor ignore «Range»)
async function readHead(res, n) {
  if (!res.body?.getReader) return Buffer.from(await res.arrayBuffer()).subarray(0, n)
  const reader = res.body.getReader()
  const parts = []
  let total = 0
  while (total < n) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(Buffer.from(value))
    total += value.length
  }
  await reader.cancel().catch(() => {})
  return Buffer.concat(parts).subarray(0, n)
}

export async function downloadImage(url, { fetchImpl = globalThis.fetch, maxBytes = MAX_IMAGE_BYTES } = {}) {
  let res
  try {
    res = await safeFetch(url, { fetchImpl })
  } catch (e) {
    if (e instanceof ImageError) throw e
    throw new ImageError('network', e?.name === 'TimeoutError' ? 'La descarga tardó demasiado' : 'No se pudo descargar la imagen')
  }
  if (res.status === 403 || res.status === 404 || res.status === 410) throw new ImageError('expired', `La dirección de la imagen ya no sirve (HTTP ${res.status})`)
  if (!res.ok) throw new ImageError('http', `HTTP ${res.status}`)
  const buf = await readCapped(res, maxBytes)
  const kind = sniffImage(buf)
  if (!kind) throw new ImageError('not_image', 'El archivo no es una imagen JPG, PNG o WebP')
  return { buf, ...kind, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), ...(imageSize(buf, kind.mime) || {}) }
}

// ¿La dirección devuelve una imagen? (solo los primeros bytes; para limpiar fotos rotas del catálogo)
export async function probeImage(url, { fetchImpl = globalThis.fetch } = {}) {
  if (!isAllowedImageUrl(url)) return 'external'
  try {
    const res = await safeFetch(url, { fetchImpl, headers: { Range: 'bytes=0-63' } })
    if (res.status !== 200 && res.status !== 206) return 'broken'
    return sniffImage(await readHead(res, 64)) ? 'ok' : 'broken'
  } catch {
    return 'broken'
  }
}
