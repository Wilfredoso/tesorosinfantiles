// V7-M1 — Respuestas HTTP de las funciones de Meta: sin caché y sin filtrar detalles internos a los logs.
import { HttpError } from './auth.mjs'
import { redactSecrets } from './graph.mjs'

const BASE_HEADERS = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' }

export const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...BASE_HEADERS, 'Content-Type': 'application/json; charset=utf-8' } })

export const redirect = (location) => new Response(null, { status: 303, headers: { ...BASE_HEADERS, Location: location } })

// Registra solo el nombre y un mensaje saneado (nunca el objeto de error completo ni la petición).
export function logError(where, e) {
  console.error(`[meta:${where}] ${e?.name || 'Error'} ${redactSecrets(e?.code ?? '')} ${redactSecrets(e?.message || '')}`.trim())
}

export function errorResponse(where, e) {
  if (e instanceof HttpError) return json(e.status, { error: e.code, message: e.message, ...(e.extra || {}) })
  logError(where, e)
  return json(500, { error: 'internal', message: 'Error interno. Revisa el registro de funciones en Netlify.' })
}
