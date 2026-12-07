import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { useStoreSettings } from '../../context/StoreSettingsContext.jsx'
import { PRODUCT_DISPLAY_OPTIONS } from '../../lib/storeSettings.js'
import { saveStoreSettings, isMissingColumnError } from '../../lib/storeSettingsApi.js'
import LowStockControl from './LowStockControl.jsx'

// V6-3 — Controles de visualización de las tarjetas públicas (Tienda y «Productos destacados» de Inicio).
// Cada selector se guarda al cambiarlo, por separado, en store_settings (fila id = 1, migración 017):
// persiste al recargar, al cerrar sesión, en otro dispositivo y tras un nuevo despliegue.
// Solo controlan la visualización: nunca modifican los productos.
// V7-1: viven en la pestaña «Configurar vista» de Productos, junto al nuevo campo «Stock bajo».
// Mismos selectores, opciones, textos y guardado que en V6; solo cambia la maquetación.
const CONTROLS = [
  { key: 'product_stock_display', label: 'Control de stock', short: 'Stock' },
  { key: 'product_dimensions_display', label: 'Control de dimensión', short: 'Dimensión' },
  { key: 'product_category_display', label: 'Control de categoría', short: 'Categoría' },
]

export default function ProductDisplayControls() {
  const { settings, applySettings } = useStoreSettings()
  const [saving, setSaving] = useState(null) // clave que se está guardando

  const save = async (key, value) => {
    if (value === settings[key] || saving) return
    setSaving(key)
    const { data, error } = await saveStoreSettings({ [key]: value })
    setSaving(null)
    if (error) {
      console.error(error)
      toast.error(isMissingColumnError(error) ? 'Falta ejecutar la migración 017_v6_product_display_settings.sql en Supabase' : 'No se pudo guardar la configuración')
      return
    }
    applySettings(data)
    toast.success('Configuración de las tarjetas guardada')
  }

  return (
    <div className="card max-w-3xl space-y-6 p-5 sm:p-6" data-testid="product-view-settings">
      <section aria-labelledby="view-stock-title">
        <h2 id="view-stock-title" className="mb-1 font-display text-lg font-bold text-navy-500">Inventario</h2>
        <p className="mb-3 text-xs text-ink/50">Define desde cuántas unidades un producto se considera con stock bajo.</p>
        <LowStockControl />
      </section>

      <section aria-labelledby="view-cards-title" className="border-t border-ink/10 pt-5">
        <h2 id="view-cards-title" className="mb-1 font-display text-lg font-bold text-navy-500">Tarjetas de productos</h2>
        <fieldset className="mt-3 grid gap-4 sm:grid-cols-3" aria-describedby="display-controls-help">
          <legend className="sr-only">Qué se muestra en las tarjetas de la Tienda y de Productos destacados</legend>
          {CONTROLS.map(({ key, label, short }) => (
            <label key={key} htmlFor={`display-${key}`} className="block text-sm font-semibold text-ink/80">
              {short}
              <select
                id={`display-${key}`}
                aria-label={label}
                value={settings[key]}
                disabled={Boolean(saving)}
                aria-busy={saving === key || undefined}
                onChange={(e) => save(key, e.target.value)}
                className="input-field mt-1 block !py-2 text-sm disabled:opacity-60"
              >
                {PRODUCT_DISPLAY_OPTIONS[key].map((o) => (
                  <option key={o.value} value={o.value} title={o.label}>
                    {o.short}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </fieldset>
        <p id="display-controls-help" className="mt-3 text-xs text-ink/50">
          Stock, dimensión y categoría: se aplica a las tarjetas de la Tienda y de «Productos destacados» en Inicio. No cambia los datos de los productos.
        </p>
      </section>
    </div>
  )
}
