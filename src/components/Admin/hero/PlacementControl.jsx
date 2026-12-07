import React from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react'
import PositionPicker from './PositionPicker.jsx'
import { isPoint, isPosition, splitPosition, normalizePoint, POINT_MIN, POINT_MAX } from '../../../lib/heroLayout.js'

// V5-3 — Posición de un texto: una de las 9 posiciones (PositionPicker de V4) o «Personalizada»:
// un punto libre { x, y } en % del área del Hero. Se mueve arrastrando el texto en la vista previa
// o, como alternativa accesible, con estos campos y botones de flecha (Mayús = 5 %).
const H_X = { left: 0, center: 50, right: 100 }
const V_Y = { top: 0, middle: 50, bottom: 100 }

// Al pasar a «Personalizada» el punto parte de la posición predefinida actual (nada salta)
export function pointFromPosition(position) {
  const { v, h } = splitPosition(position)
  return { x: H_X[h], y: V_Y[v] }
}
// Al volver a «Predefinida» se elige la más cercana al punto
export function positionFromPoint(point) {
  const near = (n, map) => Object.entries(map).reduce((best, [k, val]) => (Math.abs(val - n) < Math.abs(map[best] - n) ? k : best), Object.keys(map)[0])
  return `${near(point.y, V_Y)}-${near(point.x, H_X)}`
}

// subject: lo que se mueve, para el texto de ayuda («el texto», «el botón»)
export default function PlacementControl({ id, label, value, onChange, subject = 'el texto' }) {
  const custom = isPoint(value)
  const preset = isPosition(value) ? value : custom ? positionFromPoint(value) : 'bottom-left'
  const point = custom ? value : pointFromPosition(preset)

  const setPoint = (p) => onChange(normalizePoint(p))
  const nudge = (dx, dy) => (e) => {
    const step = e?.shiftKey ? 5 : 1
    setPoint({ x: point.x + dx * step, y: point.y + dy * step })
  }
  const numberField = (axis, text) => (
    <label htmlFor={`${id}-${axis}`} className="block text-xs font-semibold">
      {text}
      <span className="mt-1 flex items-center gap-1">
        <input
          id={`${id}-${axis}`}
          type="number"
          inputMode="decimal"
          min={POINT_MIN}
          max={POINT_MAX}
          step="0.5"
          value={point[axis]}
          onChange={(e) => {
            const n = Number(e.target.value)
            if (e.target.value !== '' && Number.isFinite(n)) setPoint({ ...point, [axis]: n })
          }}
          className="input-field !w-24 !py-1.5 text-sm"
        />
        <span className="text-xs text-ink/50">%</span>
      </span>
    </label>
  )

  return (
    <div className="space-y-2">
      <p id={`${id}-title`} className="text-sm font-semibold">
        {label}
      </p>
      <div role="radiogroup" aria-labelledby={`${id}-title`} className="flex w-fit gap-1 rounded-full bg-ink/5 p-1">
        {[
          [false, 'Predefinida'],
          [true, 'Personalizada'],
        ].map(([isCustom, text]) => (
          <button
            key={text}
            type="button"
            role="radio"
            aria-checked={custom === isCustom}
            onClick={() => onChange(isCustom ? (custom ? value : pointFromPosition(preset)) : preset)}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-coral-500 ${
              custom === isCustom ? 'bg-white shadow-sm' : 'text-ink/60 hover:text-ink'
            }`}
          >
            {text}
          </button>
        ))}
      </div>

      {custom ? (
        <div className="space-y-2" role="group" aria-label={`${label}: posición personalizada`}>
          <div className="flex flex-wrap items-end gap-3">
            {numberField('x', 'Horizontal (0 = izquierda, 100 = derecha)')}
            {numberField('y', 'Vertical (0 = arriba, 100 = abajo)')}
            <div className="grid grid-cols-3 gap-1" aria-label="Mover con flechas">
              <span />
              <button type="button" onClick={nudge(0, -1)} aria-label="Mover arriba" className="btn-secondary !p-1.5">
                <ArrowUp size={14} aria-hidden="true" />
              </button>
              <span />
              <button type="button" onClick={nudge(-1, 0)} aria-label="Mover a la izquierda" className="btn-secondary !p-1.5">
                <ArrowLeft size={14} aria-hidden="true" />
              </button>
              <button type="button" onClick={nudge(0, 1)} aria-label="Mover abajo" className="btn-secondary !p-1.5">
                <ArrowDown size={14} aria-hidden="true" />
              </button>
              <button type="button" onClick={nudge(1, 0)} aria-label="Mover a la derecha" className="btn-secondary !p-1.5">
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
          <p className="text-[11px] text-ink/50">Arrastra {subject} en la vista previa, o selecciónalo allí y usa las flechas del teclado (Mayús = 5 %). Siempre queda dentro del Hero.</p>
        </div>
      ) : (
        <PositionPicker id={id} label="Posición predefinida" value={preset} onChange={onChange} />
      )}
    </div>
  )
}
