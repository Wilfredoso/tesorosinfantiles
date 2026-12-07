// Medios de un slide: imagen, GIF animado y vídeo (MP4 / MOV compatible).

const MB = 1024 * 1024
export const MEDIA_RULES = {
  image: { types: ['image/jpeg', 'image/png', 'image/webp'], maxBytes: 5 * MB, label: 'Imagen (JPG, PNG o WebP, máx. 5 MB)' },
  gif: { types: ['image/gif'], maxBytes: 8 * MB, label: 'GIF animado (máx. 8 MB)' },
  video: { types: ['video/mp4', 'video/quicktime'], maxBytes: 20 * MB, label: 'Vídeo MP4 o MOV (máx. 20 MB)' },
}
export const MEDIA_ACCEPT = [...MEDIA_RULES.image.types, ...MEDIA_RULES.gif.types, ...MEDIA_RULES.video.types, '.mov']
export const MEDIA_EXT = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/quicktime': 'mov',
}

const EXT_TO_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', mov: 'video/quicktime' }

// Algunos navegadores entregan type = '' para .mov: se completa por la extensión.
export function resolveMime(file) {
  if (file?.type) return file.type === 'video/mov' ? 'video/quicktime' : file.type
  const ext = (file?.name || '').split('.').pop().toLowerCase()
  return EXT_TO_MIME[ext] || ''
}

export function classifyMime(mime) {
  for (const [kind, rule] of Object.entries(MEDIA_RULES)) if (rule.types.includes(mime)) return kind
  return null
}

const mbText = (bytes) => `${Math.round(bytes / MB)} MB`

export function validateMediaFile(file) {
  const mime = resolveMime(file)
  const kind = classifyMime(mime)
  if (!kind) return { ok: false, error: 'Formato no permitido. Usa JPG, PNG, WebP, GIF, MP4 o MOV.' }
  const rule = MEDIA_RULES[kind]
  if (file.size > rule.maxBytes) {
    const what = kind === 'video' ? 'El vídeo' : kind === 'gif' ? 'El GIF' : 'La imagen'
    return { ok: false, kind, error: `${what} supera los ${mbText(rule.maxBytes)}.` }
  }
  if (!(file.size > 0)) return { ok: false, kind, error: 'El archivo está vacío.' }
  return { ok: true, kind, mime }
}

// Tipo de medio de un slide: 'video' | 'gif' | 'image' | 'none'.
// image_url puede ser la portada/respaldo de un vídeo; el vídeo manda.
export function getMediaKind(slide) {
  if (slide?.video_url?.trim()) return 'video'
  const url = slide?.image_url?.trim()
  if (!url) return 'none'
  return /\.gif($|\?)/i.test(url) ? 'gif' : 'image'
}

export const hasVisual = (slide) =>
  getMediaKind(slide) !== 'none' || Boolean(slide?.background_color?.trim())

// Comprueba que ESTE navegador puede decodificar el vídeo (importante para MOV).
export function probeVideo(file, { timeoutMs = 8000 } = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    let done = false
    const finish = (fn, arg) => {
      if (done) return
      done = true
      clearTimeout(timer)
      video.removeAttribute('src')
      video.load?.()
      URL.revokeObjectURL(url)
      fn(arg)
    }
    const timer = setTimeout(() => finish(reject, new Error('timeout')), timeoutMs)
    video.preload = 'metadata'
    video.muted = true
    video.onloadedmetadata = () =>
      video.videoWidth > 0
        ? finish(resolve, { width: video.videoWidth, height: video.videoHeight, duration: video.duration })
        : finish(reject, new Error('sin imagen'))
    video.onerror = () => finish(reject, new Error('no se puede reproducir'))
    video.src = url
  })
}
