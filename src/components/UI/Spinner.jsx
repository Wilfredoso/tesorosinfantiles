import React from 'react'

export default function Spinner({ label = 'Cargando…' }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-ink/60">
      <div className="h-10 w-10 rounded-full border-4 border-coral-200 border-t-coral-500 animate-spin" />
      <p className="font-body text-sm">{label}</p>
    </div>
  )
}
