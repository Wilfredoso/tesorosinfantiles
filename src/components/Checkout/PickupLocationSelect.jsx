import React from 'react'
import { PICKUP_LOCATIONS } from '../../lib/checkoutOptions.js'
import FormField from '../Admin/FormField.jsx'

export default function PickupLocationSelect({ value, onChange, error, onBlur }) {
  return (
    <FormField id="co-pickupLocation" label="Lugar de retiro" error={error} required>
      {(a11y) => (
        <select
          {...a11y}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          className="input-field text-sm font-semibold"
        >
          <option value="" disabled>
            Selecciona un lugar…
          </option>
          {PICKUP_LOCATIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      )}
    </FormField>
  )
}
