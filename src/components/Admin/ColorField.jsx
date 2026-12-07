import React from 'react'
import { Check } from 'lucide-react'
import FormField from './FormField.jsx'
import { BRAND_COLORS, HEX_COLOR_RE, getReadableTextColor } from '../../lib/storeSettings.js'

// Selector de color: paleta de la marca + selector nativo + código #RRGGBB editable.
export default function ColorField({ id, label, value, onChange, error, fallback = '#FFFFFF' }) {
  const isValid = HEX_COLOR_RE.test(value)
  const current = isValid ? value.toUpperCase() : null

  return (
    <FormField id={id} label={label} error={error}>
      {(a11y) => (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="color"
              aria-label={`${label}: selector de color`}
              value={(isValid ? value : fallback).toLowerCase()}
              onChange={(e) => onChange(e.target.value.toUpperCase())}
              className="h-10 w-12 shrink-0 cursor-pointer rounded-xl border-2 border-ink/10 bg-white p-1"
            />
            <input
              {...a11y}
              type="text"
              inputMode="text"
              autoComplete="off"
              spellCheck={false}
              maxLength={7}
              placeholder="#RRGGBB"
              value={value}
              onChange={(e) => onChange(e.target.value.trim())}
              className="input-field !w-32 font-mono uppercase"
            />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${label}: colores de la marca`}>
            {BRAND_COLORS.map((c) => {
              const selected = current === c.hex
              return (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => onChange(c.hex)}
                  aria-label={`${c.name} (${c.hex})`}
                  aria-pressed={selected}
                  title={c.name}
                  style={{ backgroundColor: c.hex, color: getReadableTextColor(c.hex) }}
                  className={`flex h-7 w-7 items-center justify-center rounded-full border-2 transition hover:scale-110 ${
                    selected ? 'border-ink' : 'border-ink/15'
                  }`}
                >
                  {selected && <Check size={14} aria-hidden="true" />}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </FormField>
  )
}
