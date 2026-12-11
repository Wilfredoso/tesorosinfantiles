// V7-M1 — Verificación de administrador en el servidor: JWT de Supabase válido + correo en ADMIN_EMAILS.
export class HttpError extends Error {
  constructor(status, code, message, extra = null) {
    super(message || code)
    this.status = status
    this.code = code
    this.extra = extra // p. ej. { errors: { campo: 'mensaje' } } (V7-M4)
  }
}

export const parseAdminEmails = (raw) =>
  [...new Set(String(raw ?? '').split(/[,;\s]+/).map((e) => e.trim().toLowerCase()).filter((e) => e.includes('@')))]

export const isAdminEmail = (email, list) => !!email && list.includes(String(email).trim().toLowerCase())

export function bearerToken(req) {
  const h = req.headers.get('authorization') || ''
  const m = /^Bearer\s+(.+)$/i.exec(h)
  return m ? m[1].trim() : ''
}

// verifyJwt(jwt) → { id, email } | null (en producción: supabase.auth.getUser)
export async function requireAdmin(req, { verifyJwt, adminEmails }) {
  const jwt = bearerToken(req)
  if (!jwt) throw new HttpError(401, 'no_session', 'Inicia sesión en el panel')
  const user = await verifyJwt(jwt).catch(() => null)
  if (!user?.id) throw new HttpError(401, 'no_session', 'La sesión caducó: vuelve a iniciar sesión')
  const list = parseAdminEmails(adminEmails)
  if (!list.length) throw new HttpError(503, 'config_missing', 'Falta ADMIN_EMAILS en Netlify')
  if (!isAdminEmail(user.email, list)) throw new HttpError(403, 'not_allowed', 'Tu cuenta no está autorizada para el módulo de Facebook')
  return { id: user.id, email: String(user.email).toLowerCase() }
}
