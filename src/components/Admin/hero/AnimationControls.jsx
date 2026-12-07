import React, { useRef, useState } from 'react'
import { Sparkles, Eraser, X } from 'lucide-react'
import {
  ANIMATION_LIMITS,
  ELEMENT_LABEL,
  INITIAL_ANIMATIONS,
  LOOP_ANIMATIONS,
  MAX_ANIMATED_PARTS,
  applyAnimatedPart,
  clearAnimatedParts,
  normalizeAnimatedParts,
  toCodePointIndex,
} from '../../../lib/heroDesign.js'

// V5-3 — Animaciones de un texto del Hero (design.animations.<elemento>):
//   · Animación inicial (al aparecer) y continua (mientras se ve) para TODO el texto.
//   · Partes animadas: una palabra o un fragmento seleccionado en el campo (rangos, nunca HTML; máx. 6).
// Duraciones como opciones cerradas (siempre dentro de los límites que valida la base de datos).
const INITIAL_SPEEDS = [
  [400, 'Rápida'],
  [ANIMATION_LIMITS.initialDuration.def, 'Normal'],
  [1200, 'Lenta'],
  [2000, 'Muy lenta'],
]
const DELAYS = [
  [0, 'Sin retraso'],
  [200, '0,2 s'],
  [500, '0,5 s'],
  [1000, '1 s'],
  [2000, '2 s'],
]
const LOOP_SPEEDS = [
  [1000, 'Rápida'],
  [ANIMATION_LIMITS.loopDuration.def, 'Normal'],
  [4000, 'Lenta'],
]
const MODE_LABEL = { initial: 'Inicial', loop: 'Continua' }
const nameOf = (mode, value) => (mode === 'initial' ? INITIAL_ANIMATIONS : LOOP_ANIMATIONS).find((a) => a.value === value)?.label || value

// Sin nada configurado devuelve undefined (el elemento queda sin animación, como en V4)
function clean(a) {
  const out = {}
  if (a.initial?.type) out.initial = a.initial
  if (a.loop?.type) out.loop = a.loop
  if (a.parts?.length) out.parts = a.parts
  return Object.keys(out).length ? out : undefined
}

function Select({ id, label, value, onChange, options, disabled = false }) {
  return (
    <label htmlFor={id} className="block text-xs font-semibold">
      {label}
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="input-field mt-1 !py-1.5 text-sm disabled:opacity-50">
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}

export function ElementAnimation({ id, element, animation, onChange, text = '', inputRef, onMessage }) {
  const a = animation || {}
  const [partMode, setPartMode] = useState('initial')
  const [partAnim, setPartAnim] = useState({ initial: INITIAL_ANIMATIONS[0].value, loop: LOOP_ANIMATIONS[0].value })
  const parts = normalizeAnimatedParts(a.parts, text)
  const chars = Array.from(text)
  const statusRef = useRef(null)

  const update = (patch) => onChange(clean({ ...a, ...patch }))
  const selection = () => {
    const el = inputRef?.current
    if (!el) return null
    const start = toCodePointIndex(text, el.selectionStart ?? 0)
    const end = toCodePointIndex(text, el.selectionEnd ?? 0)
    return start < end ? { start, end } : null
  }
  const animateSelection = () => {
    const sel = selection()
    if (!sel) return onMessage?.(`Selecciona primero una palabra o un fragmento en «${ELEMENT_LABEL[element]}»`)
    const next = applyAnimatedPart(parts, sel.start, sel.end, partAnim[partMode], partMode)
    if (!next) return onMessage?.(`Máximo ${MAX_ANIMATED_PARTS} partes animadas por texto`)
    update({ parts: next })
  }
  const clearSelection = () => {
    const sel = selection()
    if (!sel) return onMessage?.(`Selecciona primero el fragmento del que quieres quitar la animación`)
    update({ parts: clearAnimatedParts(parts, sel.start, sel.end) })
  }
  const removePart = (i) => update({ parts: parts.filter((_, k) => k !== i) })

  const L = ANIMATION_LIMITS
  const initialOptions = [['', 'Ninguna'], ...INITIAL_ANIMATIONS.map((x) => [x.value, x.label])]
  const loopOptions = [['', 'Ninguna'], ...LOOP_ANIMATIONS.map((x) => [x.value, x.label])]

  return (
    <fieldset className="space-y-3 rounded-2xl border border-ink/10 p-3" aria-describedby={`${id}-help`}>
      <legend className="px-1 text-sm font-bold">{ELEMENT_LABEL[element]}</legend>
      {!text.trim() && (
        <p id={`${id}-help`} className="text-xs text-ink/50">
          Escribe primero este texto en «Textos» para poder animarlo.
        </p>
      )}

      <div className="grid gap-2 sm:grid-cols-3">
        <Select
          id={`${id}-initial`}
          label="Animación inicial (todo el texto)"
          value={a.initial?.type || ''}
          options={initialOptions}
          onChange={(type) => update({ initial: type ? { ...(a.initial || {}), type } : undefined })}
        />
        <Select
          id={`${id}-initial-duration`}
          label="Velocidad"
          disabled={!a.initial?.type}
          value={a.initial?.duration ?? L.initialDuration.def}
          options={INITIAL_SPEEDS}
          onChange={(v) => update({ initial: { ...a.initial, duration: Number(v) } })}
        />
        <Select
          id={`${id}-initial-delay`}
          label="Retraso"
          disabled={!a.initial?.type}
          value={a.initial?.delay ?? L.delay.def}
          options={DELAYS}
          onChange={(v) => update({ initial: { ...a.initial, delay: Number(v) } })}
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <Select
          id={`${id}-loop`}
          label="Animación continua (todo el texto)"
          value={a.loop?.type || ''}
          options={loopOptions}
          onChange={(type) => update({ loop: type ? { ...(a.loop || {}), type } : undefined })}
        />
        <Select
          id={`${id}-loop-duration`}
          label="Velocidad"
          disabled={!a.loop?.type}
          value={a.loop?.duration ?? L.loopDuration.def}
          options={LOOP_SPEEDS}
          onChange={(v) => update({ loop: { ...a.loop, duration: Number(v) } })}
        />
      </div>

      <div className="rounded-xl bg-ink/[0.03] p-2" role="group" aria-label={`Partes animadas de ${ELEMENT_LABEL[element].toLowerCase()}`}>
        <p className="mb-1 text-xs font-semibold">Animar una palabra o un fragmento</p>
        <div className="flex flex-wrap items-end gap-2">
          <div role="radiogroup" aria-label="Tipo de animación de la parte" className="flex gap-1 rounded-full bg-white p-1">
            {['initial', 'loop'].map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={partMode === m}
                onClick={() => setPartMode(m)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${partMode === m ? 'bg-coral-500 text-white' : 'text-ink/60 hover:text-ink'}`}
              >
                {MODE_LABEL[m]}
              </button>
            ))}
          </div>
          <label htmlFor={`${id}-part-anim`} className="sr-only">
            Animación de la parte
          </label>
          <select
            id={`${id}-part-anim`}
            value={partAnim[partMode]}
            onChange={(e) => setPartAnim((p) => ({ ...p, [partMode]: e.target.value }))}
            className="input-field !w-auto !py-1 text-xs"
          >
            {(partMode === 'initial' ? INITIAL_ANIMATIONS : LOOP_ANIMATIONS).map((x) => (
              <option key={x.value} value={x.value}>
                {x.label}
              </option>
            ))}
          </select>
          <button type="button" onClick={animateSelection} disabled={!text.trim()} className="btn-secondary !px-3 !py-1 text-xs">
            <Sparkles size={13} aria-hidden="true" /> Animar selección
          </button>
          <button type="button" onClick={clearSelection} disabled={!parts.length} className="btn-secondary !px-3 !py-1 text-xs">
            <Eraser size={13} aria-hidden="true" /> Quitar animación
          </button>
        </div>
        <p className="mt-1 text-[11px] text-ink/50">
          Selecciona en el campo de «Textos» y pulsa «Animar selección». Máximo {MAX_ANIMATED_PARTS} partes. Una parte puede tener animación inicial y continua a la vez.
        </p>
        {parts.length > 0 && (
          <ul ref={statusRef} className="mt-1 flex flex-wrap gap-1.5" aria-label="Partes animadas">
            {parts.map((p, i) => (
              <li key={`${p.mode}-${p.start}`} className="flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-xs shadow-sm">
                <span className="max-w-[9rem] truncate font-semibold">«{chars.slice(p.start, p.end).join('')}»</span>
                <span className="text-ink/60">
                  {MODE_LABEL[p.mode]}: {nameOf(p.mode, p.animation)}
                </span>
                <button
                  type="button"
                  onClick={() => removePart(i)}
                  aria-label={`Quitar animación de «${chars.slice(p.start, p.end).join('')}»`}
                  className="rounded-full p-0.5 text-ink/50 hover:bg-coral-50 hover:text-coral-700"
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </fieldset>
  )
}
