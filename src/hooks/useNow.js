import { useSyncExternalStore } from 'react'

// Reloj compartido (un solo temporizador para toda la app). Hace que una oferta o promoción que
// vence con la página abierta se actualice sola, sin recargar. El servidor sigue siendo la
// autoridad al confirmar un pedido (trigger de la migración 009).
const TICK_MS = 30_000
let current = Date.now()
const listeners = new Set()
let timer = null

function tick() {
  current = Date.now()
  listeners.forEach((l) => l())
}

function subscribe(listener) {
  listeners.add(listener)
  if (!timer) {
    timer = setInterval(tick, TICK_MS)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', tick)
  }
  tick() // al suscribirse, el valor deja de ser el de la carga del módulo
  return () => {
    listeners.delete(listener)
    if (!listeners.size && timer) {
      clearInterval(timer)
      timer = null
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', tick)
    }
  }
}

export function useNow() {
  return useSyncExternalStore(subscribe, () => current, () => current)
}
