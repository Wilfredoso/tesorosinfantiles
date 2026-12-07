import React, { useMemo, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { useStoreSettings } from '../../context/StoreSettingsContext.jsx'
import { getPromoMessages } from '../../lib/storeSettings.js'
import { useRotation } from '../../hooks/useRotation.js'
import useInteractionPause from '../../hooks/useInteractionPause.js'
import usePrefersReducedMotion from '../../hooks/usePrefersReducedMotion.js'

const INTERVAL_MS = 5000
const TEXT = 'px-4 py-2 text-center text-xs font-semibold sm:text-sm'

// Mensajes configurables (hasta 3) desde Administración → Configuración → PromoBar.
//  - 0 mensajes válidos: no se renderiza nada (ni espacio).
//  - 1: fijo.
//  - 2 o 3: se alternan con fundido + desplazamiento horizontal suave; pausa al pasar el
//    mouse / enfocar y botón de pausa (WCAG 2.2.2).
//  - "Reducir movimiento" activado: se muestran todos apilados, sin animación.
export default function PromoBar() {
  const { settings } = useStoreSettings()
  const messages = useMemo(() => getPromoMessages(settings), [settings])
  const reduced = usePrefersReducedMotion()
  const [userPaused, setUserPaused] = useState(false)
  const { interacting, handlers } = useInteractionPause() // mouse encima o foco de teclado dentro

  const rotating = messages.length > 1 && !reduced
  const { index } = useRotation({
    count: messages.length,
    intervalMs: INTERVAL_MS,
    enabled: rotating && !userPaused && !interacting,
  })

  if (messages.length === 0) return null

  if (messages.length === 1) {
    const [m] = messages
    return (
      <div className={TEXT} style={{ backgroundColor: m.color, color: m.textColor }}>
        {m.text}
      </div>
    )
  }

  if (reduced) {
    return (
      <div role="region" aria-label="Promociones">
        {messages.map((m) => (
          <p key={m.id} className={TEXT} style={{ backgroundColor: m.color, color: m.textColor }}>
            {m.text}
          </p>
        ))}
      </div>
    )
  }

  const active = messages[index]
  const prevIndex = (index - 1 + messages.length) % messages.length
  const autoplaying = !userPaused && !interacting

  return (
    <div
      role="region"
      aria-label="Promociones"
      aria-live={autoplaying ? 'off' : 'polite'}
      data-testid="promobar"
      {...handlers}
      style={{ backgroundColor: active.color, color: active.textColor }}
      className="relative transition-colors duration-500"
    >
      {/* Todos los mensajes comparten la misma celda: la altura es la del más largo */}
      <div className="grid overflow-hidden px-10">
        {messages.map((m, i) => {
          const state =
            i === index
              ? 'translate-x-0 opacity-100'
              : i === prevIndex
              ? '-translate-x-6 opacity-0'
              : 'translate-x-6 opacity-0'
          return (
            <p
              key={m.id}
              data-active={i === index}
              className={`${TEXT} col-start-1 row-start-1 transition-all duration-500 ease-in-out ${state}`}
              style={{ color: m.textColor }}
            >
              {m.text}
            </p>
          )
        })}
      </div>
      <button
        type="button"
        onClick={() => setUserPaused((p) => !p)}
        aria-label={userPaused ? 'Reanudar mensajes' : 'Pausar mensajes'}
        className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full hover:bg-black/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-current"
      >
        {userPaused ? <Play size={13} aria-hidden="true" /> : <Pause size={13} aria-hidden="true" />}
      </button>
    </div>
  )
}
