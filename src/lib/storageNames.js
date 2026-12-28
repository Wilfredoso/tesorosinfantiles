// V7-M5f: nombres de archivo que Supabase Storage acepta.
// Storage rechaza (400 InvalidKey) tildes, «ñ», «ü», emojis y casi todos los signos: «Fábulas_de_Granja.png» no se
// podía subir. Se conserva el nombre original de la foto, sin esos caracteres: «Fabulas_de_Granja.png».
const NAME_MAX = 80

export function safeStorageName(fileName, fallback = 'imagen') {
  const raw = String(fileName ?? '').trim()
  const dot = raw.lastIndexOf('.')
  const hasExt = dot > 0 && dot < raw.length - 1
  const clean = (s) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // tildes y diéresis («á» → «a», «ñ» → «n», «ü» → «u»)
      .replace(/[^A-Za-z0-9_-]+/g, '-') // espacios, emojis y signos → «-»
      .replace(/-{2,}/g, '-')
      .replace(/^[-_]+|[-_]+$/g, '')
  const ext = hasExt ? clean(raw.slice(dot + 1)).toLowerCase().slice(0, 10) : ''
  const base = clean(hasExt ? raw.slice(0, dot) : raw).slice(0, NAME_MAX).replace(/[-_]+$/g, '') || fallback
  return ext ? `${base}.${ext}` : base
}

// Sufijo corto aleatorio: dos fotos con el mismo nombre subidas en el mismo milisegundo nunca chocan.
export function shortId() {
  const c = globalThis.crypto
  if (c?.randomUUID) return c.randomUUID().slice(0, 8)
  return Math.random().toString(36).slice(2, 10)
}

// «products/1797945164317-ab12cd34-Fabulas_de_Granja.png»
export function storagePathFor(folder, fileName, now = Date.now(), id = shortId()) {
  return `${folder}/${now}-${id}-${safeStorageName(fileName)}`
}

// Motivo legible de un error de subida de Supabase Storage.
export function uploadErrorReason(error) {
  const t = `${error?.message || ''} ${error?.error || ''} ${error?.statusCode || ''}`
  if (/exceed|too large|payload|413/i.test(t)) return 'el archivo es demasiado grande'
  if (/mime|content.?type|not supported/i.test(t)) return 'ese tipo de archivo no está permitido'
  if (/invalid ?key/i.test(t)) return 'el nombre del archivo no es válido'
  if (/network|fetch|timeout/i.test(t)) return 'falló la conexión; inténtalo de nuevo'
  return 'inténtalo de nuevo'
}
