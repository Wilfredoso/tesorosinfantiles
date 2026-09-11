import React from 'react'
import { CONDITION_STYLES, DEFAULT_CONDITION } from '../../lib/conditions.js'

export default function ConditionBadge({ condition, className = '' }) {
  const style = CONDITION_STYLES[condition] || CONDITION_STYLES[DEFAULT_CONDITION]

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${style.bg} ${style.text} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {condition || DEFAULT_CONDITION}
    </span>
  )
}
