import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { Save, RotateCcw, ShieldCheck, Truck, MessageCircle, Star, ImageOff } from 'lucide-react'
import { useStoreSettings } from '../../../context/StoreSettingsContext.jsx'
import { CATALOG_PDF_LIMITS, DEFAULT_SETTINGS, formatWhatsappDisplay } from '../../../lib/storeSettings.js'
import { limitLines } from '../../../lib/catalogPdf.js'
import { saveStoreSettings, isMissingColumnError } from '../../../lib/storeSettingsApi.js'
import FormField from '../FormField.jsx'

// V7-4 — Configuración → «Catálogo PDF»: nombre, lema y los 3 textos del pie del catálogo PDF.
// Un campo vacío se guarda vacío y ese elemento no se dibuja en el PDF (el nombre, la cinta o el bloque).
// El logo del PDF es el «Logo del encabezado» (pestaña Logo).
const FIELDS = [
  { key: 'catalog_pdf_name', label: 'Nombre del PDF', hint: 'Título grande del encabezado, en mayúsculas. Vacío = el PDF no muestra título.', placeholder: 'TESOROS INFANTILES ABBY' },
  { key: 'catalog_pdf_slogan', label: 'Lema del PDF', hint: 'Texto de la cinta azul bajo el nombre. Vacío = no se muestra la cinta.', placeholder: 'Juguetes que hacen feliz' },
  // V7 · FASE 5 (migración 032): hasta 2 líneas; en el PDF enlaza a la página /tienda
  { key: 'catalog_pdf_store_text', label: 'Tienda online', multiline: true,
    hint: 'Va debajo del nombre y antes del lema, en azul y negrita. Hasta 2 líneas; en el PDF es un enlace a la Tienda. Vacío = no se muestra.',
    placeholder: 'Tienda online Cochabamba - Bolivia' },
]
const FOOTER_FIELDS = [
  { key: 'catalog_pdf_footer_1', label: 'Compras y promociones', icon: ShieldCheck },
  { key: 'catalog_pdf_footer_2', label: 'Envíos a toda Bolivia', icon: Truck },
  { key: 'catalog_pdf_footer_3', label: 'Atención y entregas', icon: MessageCircle },
]
const STORE_TEXT = 'catalog_pdf_store_text'
const ALL_KEYS = [...FIELDS, ...FOOTER_FIELDS].map((f) => f.key)
const pick = (settings) => Object.fromEntries(ALL_KEYS.map((k) => [k, settings[k] ?? '']))

export default function CatalogPdfSection() {
  const { settings, applySettings } = useStoreSettings()
  const [values, setValues] = useState(() => pick(settings))
  const [saving, setSaving] = useState(false)

  const saved = pick(settings)
  const dirty = ALL_KEYS.some((k) => values[k].trim() !== saved[k])
  const isDefault = ALL_KEYS.every((k) => values[k].trim() === DEFAULT_SETTINGS[k])
  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: limitLines(e.target.value, 2).slice(0, CATALOG_PDF_LIMITS[key]) }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    const payload = Object.fromEntries(ALL_KEYS.map((k) => [k, values[k].trim().slice(0, CATALOG_PDF_LIMITS[k])]))
    // «Tienda online» (032) se envía solo si cambió: los demás textos se pueden guardar aunque falte la 032
    const storeTextChanged = payload[STORE_TEXT] !== saved[STORE_TEXT]
    if (!storeTextChanged) delete payload[STORE_TEXT]
    const { data, error } = await saveStoreSettings(payload)
    setSaving(false)
    if (error) {
      console.error(error)
      const missing = storeTextChanged ? 'Falta ejecutar la migración 032_v7_catalog_pdf.sql en Supabase' : 'Falta ejecutar la migración 019_v7_settings.sql en Supabase'
      toast.error(isMissingColumnError(error) ? missing : 'No se pudo guardar el Catálogo PDF')
      return
    }
    applySettings(data)
    setValues(pick({ ...settings, ...data }))
    toast.success('Textos del Catálogo PDF guardados')
  }

  const counter = (key) => (
    <span className="text-[11px] font-normal tabular-nums text-ink/45">
      {values[key].length}/{CATALOG_PDF_LIMITS[key]}
    </span>
  )

  const input = (f) => (
    <FormField key={f.key} id={`pdf-${f.key}`} label={<span className="flex items-center justify-between gap-2">{f.label}{counter(f.key)}</span>} hint={f.hint ?? 'Vacío = este bloque no se muestra en el pie del PDF.'}>
      {(a11y) => f.multiline ? (
        <textarea {...a11y} rows={2} className="input-field resize-none leading-snug" maxLength={CATALOG_PDF_LIMITS[f.key]} placeholder={f.placeholder ?? DEFAULT_SETTINGS[f.key]} value={values[f.key]} onChange={set(f.key)} data-testid={`pdf-field-${f.key}`} />
      ) : (
        <input {...a11y} type="text" className="input-field" maxLength={CATALOG_PDF_LIMITS[f.key]} placeholder={f.placeholder ?? DEFAULT_SETTINGS[f.key]} value={values[f.key]} onChange={set(f.key)} data-testid={`pdf-field-${f.key}`} />
      )}
    </FormField>
  )

  const name = values.catalog_pdf_name.trim()
  const slogan = values.catalog_pdf_slogan.trim()
  const storeText = values[STORE_TEXT].trim()
  const whatsapp = formatWhatsappDisplay(settings.whatsapp_number || '')
  const footer = FOOTER_FIELDS.map((f) => ({ ...f, text: values[f.key].trim() })).filter((f) => f.text)

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6" data-testid="catalog-pdf-settings">
      <div className="card space-y-5 p-5 sm:p-6">
        <div>
          <h2 className="font-display text-lg font-semibold">Encabezado del catálogo</h2>
          <p className="mt-1 text-sm text-ink/60">
            El logo del PDF es el <strong>Logo del encabezado</strong> (pestaña Logo). Sin logo, se dibujan las iniciales del nombre.
          </p>
        </div>
        {FIELDS.map(input)}
      </div>

      <div className="card space-y-5 p-5 sm:p-6">
        <h2 className="font-display text-lg font-semibold">Pie de página del catálogo</h2>
        {FOOTER_FIELDS.map(input)}
        <p className="text-sm text-ink/60" data-testid="pdf-whatsapp-note">
          {whatsapp ? (
            <>Después de estos textos, el PDF agrega <strong>«Pedidos al Número {whatsapp}»</strong>, con enlace a WhatsApp. </>
          ) : (
            <>No hay un número de WhatsApp configurado: el PDF no muestra «Pedidos al Número». </>
          )}
          El número se cambia en <strong>Configuración → Tienda → Celular / WhatsApp de la tienda</strong>.
        </p>
      </div>

      {/* Vista previa esquemática (no es el PDF: muestra qué elementos aparecerán) */}
      <div className="card overflow-hidden p-0" aria-label="Vista previa del encabezado y pie del PDF">
        <p className="border-b border-ink/10 px-5 py-2 text-xs font-semibold uppercase tracking-wide text-ink/50">Vista previa</p>
        <div className="bg-gradient-to-b from-sky-200 to-sky-50 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-sky-300 bg-white">
              {settings.site_logo_url ? (
                <img src={settings.site_logo_url} alt="" className="h-10 w-10 object-contain" />
              ) : (
                <ImageOff size={20} className="text-ink/30" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              {name ? (
                <p className="break-words text-center font-sans text-lg font-bold uppercase leading-tight text-[#144AA8]" data-testid="pdf-preview-name">{name}</p>
              ) : (
                <p className="text-xs italic text-ink/50">Sin título</p>
              )}
              {storeText && (
                <p className="mt-1 whitespace-pre-line break-words text-center text-sm font-bold leading-snug text-[#1F3A5F] underline decoration-[#1F3A5F]/30" data-testid="pdf-preview-store-text">{storeText}</p>
              )}
              {slogan && (
                <p className="mt-1 inline-flex max-w-full items-center gap-1.5 rounded-full bg-[#183E8C] px-3 py-1 text-xs font-bold text-white" data-testid="pdf-preview-slogan">
                  <Star size={12} className="shrink-0 fill-sun-400 text-sun-400" aria-hidden="true" />
                  <span className="truncate">{slogan}</span>
                </p>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 bg-pink-100 px-4 py-3">
          {footer.length ? (
            footer.map(({ key, icon: Icon, text }) => (
              <span key={key} className="flex min-w-0 flex-1 basis-32 items-center gap-1.5 text-xs font-bold text-navy-600">
                <Icon size={16} className="shrink-0" aria-hidden="true" />
                <span className="break-words">{text}</span>
              </span>
            ))
          ) : (
            !whatsapp && <span className="flex-1 text-xs italic text-ink/50">Pie sin textos</span>
          )}
          {whatsapp && (
            <span className="flex min-w-0 flex-1 basis-32 items-center gap-1.5 text-xs font-bold text-navy-600" data-testid="pdf-preview-whatsapp">
              <MessageCircle size={16} className="shrink-0 text-[#25D366]" aria-hidden="true" />
              <span className="break-words">Pedidos al Número {whatsapp}</span>
            </span>
          )}
          <span className="ml-auto rounded-full bg-pink-500 px-3 py-1 text-xs font-bold text-white">Página 1 de 1</span>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn-primary" disabled={!dirty || saving} data-testid="pdf-save">
          <Save size={16} aria-hidden="true" /> {saving ? 'Guardando…' : 'Guardar'}
        </button>
        <button type="button" className="btn-secondary" disabled={!dirty || saving} onClick={() => setValues(saved)}>
          Descartar cambios
        </button>
        <button type="button" className="btn-secondary" disabled={isDefault || saving} onClick={() => setValues(pick(DEFAULT_SETTINGS))} data-testid="pdf-defaults">
          <RotateCcw size={16} aria-hidden="true" /> Restaurar textos por defecto
        </button>
      </div>
    </form>
  )
}
