import React, { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { AlertTriangle, Save } from 'lucide-react'
import { supabase } from '../../../lib/supabase.js'
import { useStoreSettings } from '../../../context/StoreSettingsContext.jsx'
import FormField from '../FormField.jsx'
import ColorField from '../ColorField.jsx'
import {
  HEX_COLOR_RE,
  PROMO_SLOTS,
  PROMO_TEXT_MAX,
  bestContrast,
  getPromoMessages,
} from '../../../lib/storeSettings.js'

const initialRows = (s) =>
  PROMO_SLOTS.map((i) => ({ text: s[`promo_text_${i}`] ?? '', color: s[`promo_color_${i}`] }))

export default function PromoBarSection() {
  const { settings, applySettings } = useStoreSettings()
  const [rows, setRows] = useState(() => initialRows(settings))
  const [saving, setSaving] = useState(false)

  const setRow = (index, patch) =>
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)))

  const errors = useMemo(
    () =>
      rows.map((r) => ({
        text: r.text.length > PROMO_TEXT_MAX ? `Máximo ${PROMO_TEXT_MAX} caracteres` : null,
        color: HEX_COLOR_RE.test(r.color) ? null : 'Usa el formato #RRGGBB (ej. #5FCBA0)',
      })),
    [rows]
  )
  const hasErrors = errors.some((e) => e.text || e.color)

  const saved = initialRows(settings)
  const dirty = rows.some(
    (r, i) => r.text.trim() !== saved[i].text || r.color.toUpperCase() !== saved[i].color.toUpperCase()
  )

  // Vista previa con la MISMA lógica que usará el PromoBar público
  const previewSettings = {}
  rows.forEach((r, i) => {
    previewSettings[`promo_text_${i + 1}`] = r.text
    previewSettings[`promo_color_${i + 1}`] = r.color
  })
  const preview = getPromoMessages(previewSettings)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (hasErrors) {
      toast.error('Revisa los campos marcados')
      return
    }
    setSaving(true)
    const payload = {}
    rows.forEach((r, i) => {
      payload[`promo_text_${i + 1}`] = r.text.trim() || null
      payload[`promo_color_${i + 1}`] = r.color.toUpperCase()
    })
    let { data, error } = await supabase.from('store_settings').update(payload).eq('id', 1).select().maybeSingle()
    if (!error && !data) {
      ;({ data, error } = await supabase.from('store_settings').insert({ id: 1, ...payload }).select().single())
    }
    setSaving(false)
    if (error || !data) {
      console.error(error)
      toast.error('No se pudo guardar el PromoBar')
      return
    }
    applySettings(data)
    setRows(initialRows({ ...settings, ...data }))
    toast.success('PromoBar guardado')
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      <div className="card p-5 sm:p-6 space-y-6">
        <div>
          <h2 className="font-display font-semibold text-lg">Mensajes del PromoBar</h2>
          <p className="text-sm text-ink/60 mt-1">
            Hasta 3 mensajes. Los vacíos no se muestran; con 2 o 3 se alternan automáticamente. Si dejas los
            tres vacíos, la barra se oculta.
          </p>
        </div>

        {rows.map((row, i) => {
          const contrast = bestContrast(row.color)
          return (
            <fieldset key={i} className="rounded-2xl border-2 border-ink/5 p-4 space-y-4">
              <legend className="px-2 text-sm font-bold">Mensaje {i + 1}</legend>
              <FormField
                id={`promo-text-${i + 1}`}
                label="Texto"
                hint={`${row.text.length}/${PROMO_TEXT_MAX} caracteres`}
                error={errors[i].text}
              >
                {(a11y) => (
                  <input
                    {...a11y}
                    type="text"
                    placeholder="Ej.: Envío gratis en pedidos desde Bs 350"
                    value={row.text}
                    onChange={(e) => setRow(i, { text: e.target.value })}
                    className="input-field"
                  />
                )}
              </FormField>
              <ColorField
                id={`promo-color-${i + 1}`}
                label="Color de fondo"
                value={row.color}
                onChange={(color) => setRow(i, { color })}
                error={errors[i].color}
                fallback="#5FCBA0"
              />
              {!errors[i].color && contrast < 4.5 && (
                <p className="flex items-center gap-1.5 text-xs font-semibold text-coral-700" role="status">
                  <AlertTriangle size={14} aria-hidden="true" />
                  Contraste bajo: el texto podría costar leerse con este color. Prueba uno más claro u oscuro.
                </p>
              )}
            </fieldset>
          )
        })}
      </div>

      <div className="card p-5 sm:p-6 space-y-3" aria-live="polite">
        <h2 className="font-display font-semibold text-lg">Vista previa</h2>
        {preview.length === 0 ? (
          <p className="text-sm text-ink/60 rounded-2xl bg-ink/5 px-4 py-3">
            Sin mensajes: el PromoBar no se mostrará en la tienda.
          </p>
        ) : (
          <>
            <div className="space-y-2">
              {preview.map((m) => (
                <div
                  key={m.id}
                  style={{ backgroundColor: m.color, color: m.textColor }}
                  className="rounded-xl px-3 py-2 text-center text-xs font-semibold"
                >
                  {m.text}
                </div>
              ))}
            </div>
            <p className="text-xs text-ink/50">
              {preview.length === 1
                ? 'Se mostrará fijo.'
                : `Se alternarán ${preview.length} mensajes con transición horizontal.`}
            </p>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving || !dirty} className="btn-primary">
          <Save size={17} aria-hidden="true" /> {saving ? 'Guardando…' : 'Guardar cambios'}
        </button>
        {dirty && (
          <>
            <button type="button" onClick={() => setRows(initialRows(settings))} className="btn-secondary">
              Descartar
            </button>
            <span className="text-xs font-semibold text-ink/60" role="status">
              Hay cambios sin guardar
            </span>
          </>
        )}
      </div>
    </form>
  )
}
