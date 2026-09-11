import React from 'react'
import { PICKUP_LOCATIONS } from '../../lib/checkoutOptions.js'

export default function PickupLocationSelect({ value, onChange }) {
  return (
    <div>
      <label className="text-sm font-bold mb-1.5 block">Lugar de retiro *</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="input-field text-sm font-semibold"
        required
      >
        <option value="" disabled>Selecciona un lugar…</option>
        {PICKUP_LOCATIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    </div>
  )
}
