import React from 'react'
import { AlertCircle } from 'lucide-react'

// Label + control + ayuda + error accesibles. `children` es una función que recibe
// los atributos ARIA que debe llevar el control:  {(a11y) => <input {...a11y} />}
export default function FormField({ id, label, hint, error, required, children }) {
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold mb-1.5">
        {label}
        {required && (
          <span aria-hidden="true" className="text-coral-600">
            {' '}*
          </span>
        )}
      </label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && (
        <p id={hintId} className="mt-1 text-xs text-ink/50">
          {hint}
        </p>
      )}
      {error && (
        <p
          id={errorId}
          role="alert"
          className="mt-1 flex items-center gap-1 text-xs font-semibold text-coral-700"
        >
          <AlertCircle size={13} aria-hidden="true" /> {error}
        </p>
      )}
    </div>
  )
}
