import React, { useEffect, useId, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { X } from 'lucide-react'
import Modal from '../../UI/Modal.jsx'
import { supabase } from '../../../lib/supabase.js'
import { parseGoogleFont, cssFontFamily } from '../../../lib/fonts.js'
import { ensureFontLoaded, invalidateFontsCache } from '../../../hooks/useSiteFonts.js'
import { WEIGHT_LABEL } from '../../../lib/heroDesign.js'

// Añadir un tipo de letra de Google Fonts: se pega lo que entrega fonts.google.com y el editor lo registra
// automáticamente para usarlo en Hero y slides del banner.
export default function AddFontDialog({ onClose, onAdded }) {
  const titleId = useId()
  const [snippet, setSnippet] = useState('')
  const [cssClass, setCssClass] = useState('')
  const [saving, setSaving] = useState(false)
  const [serverError, setServerError] = useState(null)

  const parsed = useMemo(() => (snippet.trim() ? parseGoogleFont({ snippet, cssClass }) : null), [snippet, cssClass])
  const font = parsed?.ok ? parsed.font : null

  // Para ver el ejemplo con la fuente real
  useEffect(() => {
    if (font) ensureFontLoaded({ ...font })
  }, [font?.css_url]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!font) return
    setSaving(true)
    setServerError(null)
    const { error } = await supabase.from('site_fonts').insert({ ...font, is_active: true })
    setSaving(false)
    if (error) {
      console.error(error)
      setServerError(
        error.code === '23505'
          ? `«${font.family}» ya está añadida.`
          : error.code === '23514' && /Máximo 12/.test(error.message || '')
          ? 'Máximo 12 tipos de letra añadidos. Elimina alguno para añadir otro.'
          : ['42P01', 'PGRST205'].includes(error.code)
          ? 'Falta ejecutar la migración 012_v4_hero_design_fonts.sql en Supabase.'
          : 'No se pudo guardar el tipo de letra. Inténtalo nuevamente.'
      )
      return
    }
    invalidateFontsCache()
    toast.success(`«${font.family}» añadida: ya puedes usarla en Hero y slides`)
    onAdded?.(font)
    onClose()
  }

  return (
    <Modal onClose={onClose} labelledBy={titleId} size="max-w-2xl" dismissible={!saving}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <h2 id={titleId} className="font-display text-xl font-bold">
          Añadir tipo de letra (Google Fonts)
        </h2>
        <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-full p-2 hover:bg-ink/5">
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-ink/70">
        <li>
          Entra a <a href="https://fonts.google.com/" target="_blank" rel="noopener noreferrer" className="font-semibold text-coral-600 underline">fonts.google.com</a> y elige un tipo de letra.
        </li>
        <li>Copia el código de «Embed» (el <code>&lt;link …&gt;</code> o el <code>@import</code>) y pégalo en el primer campo.</li>
        <li>Copia también la «CSS class» y pégala en el segundo campo (es opcional, pero define el respaldo y el peso).</li>
      </ol>

      <div className="space-y-4">
        <div>
          <label htmlFor="font-snippet" className="mb-1 block text-sm font-semibold">
            Código de Google Fonts (link o @import)
          </label>
          <textarea
            id="font-snippet"
            value={snippet}
            onChange={(e) => setSnippet(e.target.value)}
            rows={5}
            spellCheck={false}
            placeholder={'<link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&display=swap" rel="stylesheet">'}
            className="input-field font-mono text-xs"
          />
        </div>
        <div>
          <label htmlFor="font-class" className="mb-1 block text-sm font-semibold">
            Clase CSS
          </label>
          <textarea
            id="font-class"
            value={cssClass}
            onChange={(e) => setCssClass(e.target.value)}
            rows={5}
            spellCheck={false}
            placeholder={'.bebas-neue-regular {\n  font-family: "Bebas Neue", sans-serif;\n  font-weight: 400;\n  font-style: normal;\n}'}
            className="input-field font-mono text-xs"
          />
        </div>

        {parsed && !parsed.ok && (
          <p role="alert" className="rounded-xl bg-coral-50 p-3 text-sm font-semibold text-coral-700">
            {parsed.error}
          </p>
        )}
        {font && (
          <div className="space-y-2 rounded-2xl border-2 border-mint-500/40 bg-mint-100/40 p-4" aria-live="polite">
            <p className="text-sm font-bold">Se añadirá: {font.family}</p>
            <p className="text-xs text-ink/70">
              Pesos disponibles: {font.weights.map((w) => `${w} (${WEIGHT_LABEL[w]})`).join(', ')} · Respaldo: {font.fallback} · Estilo: {font.style === 'italic' ? 'cursiva' : 'normal'}
            </p>
            <p className="text-2xl leading-tight" style={{ fontFamily: cssFontFamily(font), fontWeight: font.default_weight, fontStyle: font.style }}>
              Tesoros Infantiles · Libros y juguetes 123
            </p>
            {parsed.warnings.map((w) => (
              <p key={w} className="text-xs text-ink/60">
                {w}
              </p>
            ))}
            <p className="text-xs text-ink/50">Los visitantes descargarán este tipo de letra desde Google Fonts solo en las páginas donde se use.</p>
          </div>
        )}
        {serverError && (
          <p role="alert" className="text-sm font-semibold text-coral-700">
            {serverError}
          </p>
        )}
      </div>

      <div className="mt-5 flex gap-3">
        <button type="button" onClick={onClose} disabled={saving} className="btn-secondary flex-1">
          Cancelar
        </button>
        <button type="button" onClick={save} disabled={!font || saving} className="btn-primary flex-1">
          {saving ? 'Guardando…' : 'Añadir tipo de letra'}
        </button>
      </div>
    </Modal>
  )
}
