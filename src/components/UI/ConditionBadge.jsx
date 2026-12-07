import React from 'react'
import { CONDITION_STYLES, DEFAULT_CONDITION } from '../../lib/conditions.js'

// Sin condición (p. ej. una oferta vencida) no se dibuja nada.
// V5-6: label (opcional) = texto a mostrar, p. ej. «Usado En Buen estado»; el color sigue a la condición.
export default function ConditionBadge({ condition, label = null, className = '' }) {
  if (!condition) return null
  const style = CONDITION_STYLES[condition] || CONDITION_STYLES[DEFAULT_CONDITION]

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${style.bg} ${style.text} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {label || condition}
    </span>
  )
}
