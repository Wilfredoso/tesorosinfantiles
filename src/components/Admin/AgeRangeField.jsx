import React from 'react'
import {
  AGE_MAX_YEARS_INPUT,
  AGE_PRESETS,
  formatAgeRange,
  monthsFromParts,
  partsFromMonths,
  validateAgeRange,
} from '../../lib/ageGroups.js'

// V7 · FASE 1: edad mínima y máxima recomendada (reemplaza los botones «Grupo etario").
// Se usa igual en Productos («Nuevo producto» / «Editar producto») y en Facebook → «Revisar producto».
// value: { min, max } en meses (min null = sin indicar · max null = sin límite). onChange recibe el mismo formato.
const YEARS = Array.from({ length: AGE_MAX_YEARS_INPUT + 1 }, (_, i) => i)
const MONTHS = Array.from({ length: 12 }, (_, i) => i)

export default function AgeRangeField({ idPrefix = 'age', value, onChange, error: externalError }) {
  const min = value?.min ?? null
  const max = value?.max ?? null
  const minP = partsFromMonths(min)
  const maxP = partsFromMonths(max)
  const noLimit = min !== null && max === null
  const error = externalError || validateAgeRange(min, max)
  const preview = formatAgeRange(min, max)

  const setMin = (years, months) => {
    const m = monthsFromParts(years, months)
    if (m === null) return onChange({ min: null, max: null })
    onChange({ min: m, max })
  }
  const setMax = (years, months) => onChange({ min, max: monthsFromParts(years === '' ? 0 : years, months) })
  const toggleNoLimit = (checked) => onChange({ min, max: checked ? null : Math.min((min ?? 0) + 12, 216) })

  const select = 'w-full min-w-0 rounded-xl border-2 border-ink/10 bg-white px-2 py-2 text-sm text-ink transition focus:border-coral-400 disabled:bg-ink/5 disabled:text-ink/40'
  const isPreset = (p) => p.min === min && p.max === max

  return (
    <fieldset aria-describedby={`${idPrefix}-preview`} data-testid="age-range-field">
      <legend className="mb-2 block text-sm font-semibold">Edad recomendada</legend>

      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Atajos de edad">
        {AGE_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            aria-pressed={isPreset(p)}
            onClick={() => onChange({ min: p.min, max: p.max })}
            className={`rounded-full border-2 px-3 py-1 text-xs font-semibold transition ${isPreset(p) ? 'border-navy-500 bg-navy-500 text-white' : 'border-ink/10 hover:border-navy-500'}`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <span className="mb-1 block text-xs font-semibold text-ink/70" id={`${idPrefix}-min-label`}>
            Edad mínima
          </span>
          <div className="flex gap-2">
            <select
              aria-label="Edad mínima: años"
              data-testid="age-min-years"
              value={minP.years}
              onChange={(e) => setMin(e.target.value, e.target.value === '' ? 0 : minP.months)}
              className={select}
            >
              <option value="">Sin indicar</option>
              {YEARS.map((y) => (
                <option key={y} value={y}>
                  {y} {y === 1 ? 'año' : 'años'}
                </option>
              ))}
            </select>
            <select aria-label="Edad mínima: meses" data-testid="age-min-months" value={minP.months} disabled={min === null} onChange={(e) => setMin(minP.years, e.target.value)} className={select}>
              {MONTHS.map((m) => (
                <option key={m} value={m}>
                  {m} {m === 1 ? 'mes' : 'meses'}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <span className="mb-1 block text-xs font-semibold text-ink/70">Edad máxima</span>
          <div className="flex gap-2">
            <select aria-label="Edad máxima: años" data-testid="age-max-years" value={noLimit || min === null ? '' : maxP.years} disabled={min === null || noLimit} onChange={(e) => setMax(e.target.value, maxP.months)} className={select}>
              {(noLimit || min === null) && <option value="">—</option>}
              {YEARS.map((y) => (
                <option key={y} value={y}>
                  {y} {y === 1 ? 'año' : 'años'}
                </option>
              ))}
            </select>
            <select aria-label="Edad máxima: meses" data-testid="age-max-months" value={noLimit || min === null ? 0 : maxP.months} disabled={min === null || noLimit} onChange={(e) => setMax(maxP.years, e.target.value)} className={select}>
              {MONTHS.map((m) => (
                <option key={m} value={m}>
                  {m} {m === 1 ? 'mes' : 'meses'}
                </option>
              ))}
            </select>
          </div>
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" data-testid="age-no-limit" checked={noLimit} disabled={min === null} onChange={(e) => toggleNoLimit(e.target.checked)} />
            Sin límite de edad máxima
          </label>
        </div>
      </div>

      <p id={`${idPrefix}-preview`} className="mt-2 text-xs text-ink/55" data-testid="age-preview">
        {preview ? (
          <>
            Se mostrará: <strong className="text-ink/80">Edad: {preview}</strong>
          </>
        ) : (
          'Sin edad indicada: no se muestra la edad en la tienda.'
        )}
      </p>
      {error && (
        <p role="alert" className="mt-1 text-xs font-semibold text-coral-700" data-testid="age-error">
          {error}
        </p>
      )}
    </fieldset>
  )
}
