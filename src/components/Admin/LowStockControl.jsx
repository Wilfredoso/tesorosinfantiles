import React, { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useStoreSettings } from '../../context/StoreSettingsContext.jsx'
import { saveStoreSettings, isMissingColumnError } from '../../lib/storeSettingsApi.js'
import { LOW_STOCK_LIMITS, parseLowStockInput } from '../../lib/stock.js'

// V7-1 — «Stock bajo»: rango 1 a N (el 1 es fijo; el 0 pertenece a «Stock 0»). Se guarda en
// store_settings.low_stock_max (migración 019). Lo usan el Dashboard y el aviso «¡Últimas N!» de la tienda.
// Se guarda al salir del campo o con Enter, solo si el valor es válido y distinto del actual.
export default function LowStockControl() {
  const { settings, applySettings } = useStoreSettings()
  const current = settings.low_stock_max
  const [value, setValue] = useState(String(current))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // Si cambia desde fuera (otra pestaña, recarga de configuración), se refleja en el campo
  useEffect(() => {
    setValue(String(current))
    setError('')
  }, [current])

  const commit = async () => {
    if (saving) return
    const n = parseLowStockInput(value)
    if (n === null) {
      setError(`Escribe un número entero entre ${LOW_STOCK_LIMITS.min} y ${LOW_STOCK_LIMITS.max}.`)
      return
    }
    setError('')
    setValue(String(n))
    if (n === current) return
    setSaving(true)
    const { data, error: err } = await saveStoreSettings({ low_stock_max: n })
    setSaving(false)
    if (err) {
      console.error(err)
      setValue(String(current))
      toast.error(isMissingColumnError(err) ? 'Falta ejecutar la migración 019_v7_settings.sql en Supabase' : 'No se pudo guardar «Stock bajo»')
      return
    }
    applySettings(data)
    toast.success(`Stock bajo guardado: 1 a ${n}`)
  }

  return (
    <div>
      <label htmlFor="low-stock-max" className="block text-sm font-semibold text-ink/80">
        Stock bajo
      </label>
      <div className="mt-1 flex items-center gap-2">
        <span className="rounded-xl bg-ink/5 px-3 py-2 text-sm font-bold text-ink/70" aria-hidden="true">
          1 –
        </span>
        <input
          id="low-stock-max"
          type="number"
          inputMode="numeric"
          min={LOW_STOCK_LIMITS.min}
          max={LOW_STOCK_LIMITS.max}
          step={1}
          value={value}
          disabled={saving}
          aria-busy={saving || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={`low-stock-help${error ? ' low-stock-error' : ''}`}
          onChange={(e) => setValue(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            }
          }}
          className="input-field !w-24 !py-2 text-sm disabled:opacity-60"
        />
        <span className="text-sm text-ink/60">unidades</span>
      </div>
      {error && (
        <p id="low-stock-error" role="alert" className="mt-1 text-xs font-semibold text-coral-700">
          {error}
        </p>
      )}
      <p id="low-stock-help" className="mt-1 text-xs text-ink/50">
        Rango actual: 1 a {current}. Productos activos con 1 a {current} unidades = «Stock bajo» en el Dashboard y «¡Últimas N!» en la tienda. El 0 se cuenta aparte como «Stock 0».
      </p>
    </div>
  )
}
