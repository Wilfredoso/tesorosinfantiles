import React, { useMemo } from 'react'
import { AGE_FILTER_YEARS, ageMatches, normalizeAgeFilter } from '../../lib/ageGroups.js'

// V7 · FASE 1: filtro de edad de la Tienda, con dos modalidades independientes (solo una activa a la vez):
//   A. «Edad mínima»: «X años y más» → productos aptos a partir de esa edad.
//   B. «Rango»: «Desde» / «Hasta» → productos cuyo rango de edad se cruza con el elegido.
// value: { mode: 'min'|'range', min, from, to } (valores en años; '' = sin elegir) · onChange: mismo formato o null.
const yearsLabel = (n) => `${n} ${n === 1 ? 'año' : 'años'}`

export default function AgeFilter({ value, onChange, products }) {
  const mode = value?.mode === 'range' ? 'range' : 'min'
  const active = normalizeAgeFilter(value)

  // Cantidad real de productos para cada «X años y más» (sobre los productos ya cargados: sin consultas extra)
  const minCounts = useMemo(
    () => Object.fromEntries(AGE_FILTER_YEARS.map((y) => [y, (products || []).filter((p) => ageMatches(p, { mode: 'min', min: y })).length])),
    [products]
  )

  const setMode = (m) => {
    if (m === mode) return
    onChange(m === 'min' ? { mode: 'min', min: '' } : { mode: 'range', from: '', to: '' })
  }
  const from = value?.from === '' || value?.from === undefined ? '' : Number(value.from)
  const to = value?.to === '' || value?.to === undefined || value?.to === null ? '' : Number(value.to)

  const tab = (m, label) => (
    <button
      type="button"
      role="radio"
      aria-checked={mode === m}
      onClick={() => setMode(m)}
      data-testid={`age-mode-${m}`}
      className={`flex-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${mode === m ? 'bg-navy-500 text-white' : 'text-ink/60 hover:text-ink'}`}
    >
      {label}
    </button>
  )

  return (
    <div className="flex flex-col gap-3" data-testid="store-age-filter">
      <div role="radiogroup" aria-label="Modo del filtro de edad" className="flex gap-1 rounded-full bg-ink/5 p-1">
        {tab('min', 'Edad mínima')}
        {tab('range', 'Rango')}
      </div>

      {mode === 'min' ? (
        <label className="flex flex-col gap-1 text-xs font-semibold text-ink/60">
          Para niños de
          <select
            value={value?.mode === 'min' && value.min !== '' && value.min !== undefined ? String(value.min) : ''}
            onChange={(e) => onChange(e.target.value === '' ? null : { mode: 'min', min: Number(e.target.value) })}
            className="input-field py-1.5 text-sm font-normal"
            data-testid="age-filter-min"
          >
            <option value="">Cualquier edad</option>
            {AGE_FILTER_YEARS.map((y) => (
              <option key={y} value={y}>
                {yearsLabel(y)} y más ({minCounts[y]})
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className="flex items-end gap-2">
          <label className="flex w-full flex-col gap-1 text-xs font-semibold text-ink/60">
            Desde
            <select
              value={from === '' ? '' : String(from)}
              onChange={(e) => {
                const f = e.target.value === '' ? '' : Number(e.target.value)
                onChange({ mode: 'range', from: f, to: to !== '' && f !== '' && to <= f ? '' : to })
              }}
              className="input-field py-1.5 text-sm font-normal"
              data-testid="age-filter-from"
            >
              <option value="">0 años</option>
              {AGE_FILTER_YEARS.slice(1, -1).map((y) => (
                <option key={y} value={y}>
                  {yearsLabel(y)}
                </option>
              ))}
            </select>
          </label>
          <span className="pb-2 text-ink/30" aria-hidden="true">
            –
          </span>
          <label className="flex w-full flex-col gap-1 text-xs font-semibold text-ink/60">
            Hasta
            <select
              value={to === '' ? '' : String(to)}
              onChange={(e) => onChange({ mode: 'range', from, to: e.target.value === '' ? '' : Number(e.target.value) })}
              className="input-field py-1.5 text-sm font-normal"
              data-testid="age-filter-to"
            >
              <option value="">Sin límite</option>
              {AGE_FILTER_YEARS.slice(1).filter((y) => from === '' || y > from).map((y) => (
                <option key={y} value={y}>
                  {yearsLabel(y)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {active && (
        <button type="button" onClick={() => onChange(mode === 'min' ? { mode: 'min', min: '' } : { mode: 'range', from: '', to: '' })} className="self-start text-xs font-semibold text-coral-700 hover:underline" data-testid="age-filter-clear">
          Quitar filtro de edad
        </button>
      )}
    </div>
  )
}
