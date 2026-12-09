import React, { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Filter, X, Plus, Save, Loader2 } from 'lucide-react'
import { metaCandidates } from '../../../lib/metaApi.js'
import { loadRules } from '../../../lib/metaSources.js'

// V7-M3 — Reglas para filtrar el catálogo de Meta: palabras que lo marcan como de la tienda («incluir»)
// o como ajeno («excluir»). Con vista previa de cuántos productos cambiarían antes de guardar.
const norm = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

function TermList({ kind, title, hint, terms, onChange }) {
  const [value, setValue] = useState('')
  const add = () => {
    const parts = value.split(/[,;\n]/).map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => t.length >= 2 && t.length <= 40)
    const keys = new Set(terms.map(norm))
    const fresh = parts.filter((t) => !keys.has(norm(t)) && keys.add(norm(t)))
    if (fresh.length) onChange([...terms, ...fresh])
    setValue('')
  }
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="text-xs text-ink/55">{hint}</p>
      <ul className="flex flex-wrap gap-1.5" aria-label={title}>
        {terms.map((t) => (
          <li key={t} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${kind === 'exclude' ? 'bg-coral-100 text-coral-700' : 'bg-mint-100 text-[#2B7A5C]'}`}>
            {t}
            <button type="button" onClick={() => onChange(terms.filter((x) => x !== t))} aria-label={`Quitar «${t}»`} className="rounded-full hover:bg-white/60">
              <X size={12} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <label className="flex-1">
          <span className="sr-only">Agregar palabra a «{title}»</span>
          <input
            type="text"
            value={value}
            maxLength={200}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
            placeholder="Escribe una palabra (o varias separadas por coma)"
            className="input-field py-2 text-sm"
            data-testid={`fb-rule-input-${kind}`}
          />
        </label>
        <button type="button" onClick={add} className="btn-secondary px-3 py-2 text-sm" disabled={!value.trim()}>
          <Plus size={14} aria-hidden="true" /> Agregar
        </button>
      </div>
    </div>
  )
}

export default function CatalogRulesCard({ onSaved }) {
  const [saved, setSaved] = useState(null)
  const [rules, setRules] = useState(null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    loadRules()
      .then((r) => {
        setSaved(r)
        setRules(r)
      })
      .catch((e) => console.error(e))
  }, [])

  const dirty = useMemo(() => rules && saved && JSON.stringify(rules) !== JSON.stringify(saved), [rules, saved])

  // Vista previa (con espera corta) cada vez que cambian las reglas
  useEffect(() => {
    if (!dirty) return setPreview(null)
    const t = setTimeout(() => {
      metaCandidates({ action: 'rules-preview', rules })
        .then(setPreview)
        .catch(() => setPreview(null))
    }, 500)
    return () => clearTimeout(t)
  }, [rules, dirty])

  const save = async () => {
    setBusy(true)
    try {
      const r = await metaCandidates({ action: 'rules-save', rules })
      setSaved(r.rules)
      setRules(r.rules)
      toast.success('Reglas guardadas. Reclasificando el catálogo…')
      await onSaved?.()
    } catch (e) {
      toast.error(e.message || 'No se pudieron guardar las reglas')
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className="card p-5 sm:p-6" data-testid="fb-rules">
      <summary className="flex cursor-pointer items-center gap-2 font-display text-base font-semibold">
        <Filter size={18} aria-hidden="true" /> Reglas para filtrar el catálogo
        {saved && (
          <span className="text-xs font-normal text-ink/50">
            ({saved.include.length} para incluir · {saved.exclude.length} para excluir)
          </span>
        )}
      </summary>
      {!rules ? (
        <p className="mt-4 text-sm text-ink/60">Cargando reglas…</p>
      ) : (
        <div className="mt-5 space-y-6">
          <p className="text-sm text-ink/60">
            Se buscan en el nombre y la descripción de cada producto del catálogo, sin importar mayúsculas, tildes ni plurales. El nombre manda
            sobre la descripción. Si hay palabras de las dos listas, o de ninguna, el producto queda <strong>«Por revisar»</strong>. Lo que
            marques a mano («Mantener» o «Descartar») siempre gana a las reglas.
          </p>
          <TermList kind="include" title="Incluir (es de la tienda)" hint="Ej.: libro, juguete, niño, bebé, rompecabezas." terms={rules.include} onChange={(include) => setRules({ ...rules, include })} />
          <TermList kind="exclude" title="Excluir (no es de la tienda)" hint="Ej.: jean, polera, mujer, hombre, adulto." terms={rules.exclude} onChange={(exclude) => setRules({ ...rules, exclude })} />
          {dirty && (
            <div className="rounded-2xl bg-ink/5 p-3 text-sm" role="status" data-testid="fb-rules-preview">
              {preview ? (
                <>
                  Con estas reglas: <strong>{preview.draft.relevant}</strong> relacionados · <strong>{preview.draft.review}</strong> por revisar ·{' '}
                  <strong>{preview.draft.excluded}</strong> descartados <span className="text-ink/50">(ahora: {preview.current.relevant} · {preview.current.review} · {preview.current.excluded})</span>
                </>
              ) : (
                'Calculando vista previa…'
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn-primary" onClick={save} disabled={!dirty || busy} data-testid="fb-rules-save">
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />} Guardar reglas
            </button>
            <button type="button" className="btn-secondary" onClick={() => setRules(saved)} disabled={!dirty || busy}>
              Descartar cambios
            </button>
          </div>
        </div>
      )}
    </details>
  )
}
