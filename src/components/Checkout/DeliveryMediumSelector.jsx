import React from 'react'
import { AlertCircle, Bike, Luggage } from 'lucide-react'
import { DELIVERY_MEDIUMS } from '../../lib/checkoutOptions.js'

const OPTIONS = [
  { value: DELIVERY_MEDIUMS.DELIVERY, label: 'Delivery', icon: Bike },
  { value: DELIVERY_MEDIUMS.GUARDA_EQUIPAJE, label: 'Dejar en Guarda Equipaje', icon: Luggage },
]

export default function DeliveryMediumSelector({ value, onChange, error }) {
  return (
    <div>
      <p id="delivery-medium-label" className="text-sm font-bold mb-3">Medio de envío *</p>
      <div role="group" aria-labelledby="delivery-medium-label" className="flex flex-col gap-2">
        {OPTIONS.map((opt) => {
          const selected = value === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(opt.value)}
              className={`flex items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left transition ${
                selected ? 'border-coral-500 bg-coral-50' : 'border-ink/10 hover:border-ink/20'
              }`}
            >
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full border-2 shrink-0 ${
                  selected ? 'border-coral-500' : 'border-ink/25'
                }`}
              >
                {selected && <span className="h-2.5 w-2.5 rounded-full bg-coral-500" />}
              </span>
              <opt.icon size={17} className={selected ? 'text-coral-600' : 'text-ink/50'} />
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
