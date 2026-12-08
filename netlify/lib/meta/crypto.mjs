// V7-M1 — Cifrado de tokens de Meta (solo servidor). AES-256-GCM con la clave META_TOKEN_KEY.
// Formato guardado: «v1.<iv>.<tag>.<cifrado>» en base64url. El texto en claro solo existe en memoria.
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const VERSION = 'v1'

// Acepta la clave como base64 (44 caracteres) o hex (64 caracteres) de 32 bytes exactos.
export function parseTokenKey(raw) {
  const s = String(raw ?? '').trim()
  if (!s) throw new Error('META_TOKEN_KEY no está configurada')
  let key = null
  if (/^[0-9a-fA-F]{64}$/.test(s)) key = Buffer.from(s, 'hex')
  else if (/^[A-Za-z0-9+/_-]+={0,2}$/.test(s)) key = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
  if (!key || key.length !== 32) throw new Error('META_TOKEN_KEY debe tener 32 bytes (base64 de 44 caracteres o hex de 64)')
  return key
}

// `context` (p. ej. «page:327206857146318») se autentica junto al cifrado: un token copiado a otra
// fila o usado con otro propósito no se puede descifrar.
export function encryptSecret(plain, key, context = '') {
  if (typeof plain !== 'string' || !plain) throw new Error('Nada que cifrar')
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(String(context), 'utf8'))
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [VERSION, iv.toString('base64url'), tag.toString('base64url'), ct.toString('base64url')].join('.')
}

export function decryptSecret(blob, key, context = '') {
  const parts = String(blob ?? '').split('.')
  if (parts.length !== 4 || parts[0] !== VERSION) throw new Error('Formato de secreto no válido')
  const [, iv, tag, ct] = parts.map((p, i) => (i === 0 ? p : Buffer.from(p, 'base64url')))
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAAD(Buffer.from(String(context), 'utf8'))
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8')
}

// «state» de OAuth: 32 bytes aleatorios; en la base solo se guarda su SHA-256.
export const randomState = () => randomBytes(32).toString('base64url')
export const hashState = (state) => createHash('sha256').update(String(state), 'utf8').digest('hex')

export function safeEqual(a, b) {
  const x = Buffer.from(String(a))
  const y = Buffer.from(String(b))
  return x.length === y.length && timingSafeEqual(x, y)
}
