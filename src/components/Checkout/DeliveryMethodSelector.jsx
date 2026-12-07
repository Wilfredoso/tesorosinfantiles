import React from 'react'
import { Truck, Store } from 'lucide-react'
import { DELIVERY_METHODS } from '../../lib/checkoutOptions.js'

const OPTIONS = [
  { value: DELIVERY_METHODS.DELIVERY, label: 'Envío a Domicilio / Departamento', icon: Truck },
  { value: DELIVERY_METHODS.PICKUP, label: 'Retiro en Tienda / Lugar Específico', icon: Store },
]

export default function DeliveryMethodSelector({ value, onChange }) {
  return (
    <div>
      <p id="delivery-method-label" className="text-sm font-bold mb-3">Método de entrega</p>
      <div role="group" aria-labelledby="delivery-method-label" className="grid sm:grid-cols-2 gap-3">
        {OPTIONS.map((opt) => {
          const selected = value === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(opt.value)}
              className={`flex flex-col items-center gap-2 rounded-2xl border-2 px-4 py-6 text-center transition ${
                selected
                  ? 'border-coral-500 bg-coral-50 text-coral-700'
                  : 'border-ink/10 hover:border-ink/20 text-ink/70'
              }`}
            >
              <opt.icon size={24} />
              <span className="font-bold text-sm leading-snug">{opt.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
