// V7 · F9 — Versión visible en el panel, para confirmar qué versión está publicada.
// BUILD_TIME lo inyecta Vite al compilar (vite.config.js → define.__APP_BUILD__).
export const APP_VERSION = 'V7 · F9'

/* global __APP_BUILD__ */
export const BUILD_TIME = typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : null

// «V7 · F9 · publicada el 02/01/2027 01:45» (hora del dispositivo). Sin fecha de compilación: solo la versión.
export function versionLabel(buildTime = BUILD_TIME, timeZone) {
  if (!buildTime) return APP_VERSION
  const d = new Date(buildTime)
  if (Number.isNaN(d.getTime())) return APP_VERSION
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  )
  return `${APP_VERSION} · publicada el ${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`
}
