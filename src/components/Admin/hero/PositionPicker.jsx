import React, { useRef } from 'react'
import { POSITIONS, POSITION_LABELS } from '../../../lib/heroLayout.js'

// Selector 3×3 de posición. Grupo de radios con navegación por flechas (un solo tabstop).
export default function PositionPicker({ label, value, onChange, id }) {
  const refs = useRef({})
  const labelId = `${id}-label`

  const onKeyDown = (e, index) => {
    const row = Math.floor(index / 3)
    const col = index % 3
    let nextRow = row
    let nextCol = col
    if (e.key === 'ArrowRight') nextCol = Math.min(2, col + 1)
    else if (e.key === 'ArrowLeft') nextCol = Math.max(0, col - 1)
    else if (e.key === 'ArrowDown') nextRow = Math.min(2, row + 1)
    else if (e.key === 'ArrowUp') nextRow = Math.max(0, row - 1)
    else return
    e.preventDefault()
    const next = POSITIONS[nextRow * 3 + nextCol]
    onChange(next)
    refs.current[next]?.focus()
  }

  return (
    <div>
      <p id={labelId} className="mb-1.5 text-sm font-semibold">
        {label}
      </p>
      <div role="radiogroup" aria-labelledby={labelId} className="inline-grid grid-cols-3 gap-1.5 rounded-2xl bg-ink/5 p-2">
        {POSITIONS.map((pos, i) => {
          const selected = pos === value
          return (
            <button
              key={pos}
              ref={(el) => (refs.current[pos] = el)}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={POSITION_LABELS[pos]}
              title={POSITION_LABELS[pos]}
              tabIndex={selected || (!POSITIONS.includes(value) && i === 6) ? 0 : -1}
              onClick={() => onChange(pos)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border-2 transition focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-coral-500 ${
                selected ? 'border-coral-500 bg-coral-500' : 'border-ink/10 bg-white hover:border-coral-400'
              }`}
            >
              <span className={`h-2.5 w-2.5 rounded-full ${selected ? 'bg-white' : 'bg-ink/25'}`} aria-hidden="true" />
            </button>
          )
        })}
      </div>
      <p className="mt-1 text-xs text-ink/50" aria-live="polite">
        {POSITION_LABELS[value] || POSITION_LABELS['bottom-left']}
      </p>
    </div>
  )
}
