import React from 'react'
import { AlertCircle, MapPin, Bus } from 'lucide-react'
import { ADDRESS_TYPES } from '../../lib/checkoutOptions.js'

const OPTIONS = [
  { value: ADDRESS_TYPES.CERCADO, label: 'Cercado / Cochabamba', icon: MapPin },
  { value: ADDRESS_TYPES.PROVINCIA, label: 'Provincia / Otro Departamento', icon: Bus },
]

export default function AddressTypeSelector({ value, onChange, error }) {
  return (
    <div>
      <p id="address-type-label" className="text-sm font-bold mb-3">Dirección de envío *</p>
      <div role="group" aria-labelledby="address-type-label" className="grid sm:grid-cols-2 gap-3">
        {OPTIONS.map((opt) => {
          const selected = value === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(opt.value)}
              className={`flex items-center gap-3 rounded-2xl border-2 px-4 py-3.5 text-left transition ${
                selected
                  ? 'border-coral-500 bg-coral-50 text-coral-700'
                  : 'border-ink/10 hover:border-ink/20 text-ink/70'
              }`}
            >
              <opt.icon size={18} />
              <span className="font-semibold text-sm">{opt.label}</span>
            </button>
          )
        })}
      </div>
      {error && (
        <p role="alert" className="mt-2 flex items-center gap-1 text-xs font-semibold text-coral-700">
          <AlertCircle size={13} aria-hidden="true" /> {error}
        </p>
      )}
    </div>
  )
}
