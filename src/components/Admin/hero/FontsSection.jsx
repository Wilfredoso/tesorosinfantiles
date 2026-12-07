import React, { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Eye, EyeOff, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../../../lib/supabase.js'
import { useAdminFonts, invalidateFontsCache } from '../../../hooks/useSiteFonts.js'
import { invalidateHeroCache } from '../../../hooks/useHeroSlides.js'
import { cssFontFamily, fontKey } from '../../../lib/fonts.js'
import { customFontKeys, WEIGHT_LABEL } from '../../../lib/heroDesign.js'
import Spinner from '../../UI/Spinner.jsx'
import ConfirmDialog from '../../UI/ConfirmDialog.jsx'
import AddFontDialog from './AddFontDialog.jsx'

// Pestaña «Tipografías»: tipos de letra de Google Fonts añadidos, disponibles en Hero y slides del banner.
export default function FontsSection() {
  const { fonts, loading, error, refetch } = useAdminFonts()
  const [adding, setAdding] = useState(false)
  const [deleting, setDeleting] = useState(null)
  const [usage, setUsage] = useState({}) // clave -> cantidad de slides/plantillas que la usan
  const [busy, setBusy] = useState(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      const [slides, templates] = await Promise.all([
        supabase.from('banner_slides').select('id, design, buttons'),
        supabase.from('hero_templates').select('id, snapshot'),
      ])
      if (!alive) return
      const counts = {}
      for (const row of slides.data || []) for (const k of customFontKeys(row)) counts[k] = (counts[k] || 0) + 1
      for (const row of templates.data || []) for (const k of customFontKeys(row.snapshot || {})) counts[k] = (counts[k] || 0) + 1
      setUsage(counts)
    })()
    return () => {
      alive = false
    }
  }, [fonts])

  const toggle = async (font) => {
    setBusy(font.id)
    const { error: err } = await supabase.from('site_fonts').update({ is_active: !font.is_active }).eq('id', font.id)
    setBusy(null)
    if (err) {
      toast.error('No se pudo cambiar el estado del tipo de letra')
      return
    }
    invalidateFontsCache()
    invalidateHeroCache()
    toast.success(font.is_active ? 'Tipo de letra desactivado' : 'Tipo de letra activado')
    refetch()
  }

  const confirmDelete = async () => {
    const { error: err } = await supabase.from('site_fonts').delete().eq('id', deleting.id)
    if (err) return { ok: false, message: 'No se pudo eliminar el tipo de letra. Inténtalo nuevamente.' }
    invalidateFontsCache()
    invalidateHeroCache()
    toast.success('Tipo de letra eliminado')
    refetch()
    return { ok: true }
  }

  if (loading) return <Spinner label="Cargando tipos de letra…" />
  if (error) {
    return (
      <div role="alert" className="card space-y-3 p-6">
        <p className="font-semibold">No se pudieron cargar los tipos de letra.</p>
        {['42P01', 'PGRST205'].includes(error.code) && (
          <p className="text-sm text-ink/60">
            Falta ejecutar la migración <code>012_v4_hero_design_fonts.sql</code> en Supabase.
          </p>
        )}
        <button onClick={refetch} className="btn-secondary">
          Reintentar
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold">Tipografías</h2>
          <p className="mt-1 text-sm text-ink/60">
            Además de «Redondeada» y «Texto normal» puedes añadir hasta 12 tipos de letra de Google Fonts. Quedan disponibles en Hero, slides del banner y botones.
          </p>
        </div>
        <button onClick={() => setAdding(true)} className="btn-primary">
          <Plus size={17} aria-hidden="true" /> Añadir tipo de letra
        </button>
      </div>

      {fonts.length === 0 ? (
        <div className="card p-8 text-center text-ink/60">
          <p className="font-semibold">Aún no añadiste tipos de letra.</p>
          <p className="mt-1 text-sm">Copia el código desde fonts.google.com y pégalo aquí: el editor lo registra por ti.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {fonts.map((f) => {
            const used = usage[fontKey(f.slug)] || 0
            return (
              <li key={f.id} className={`card p-4 ${f.is_active ? '' : 'opacity-70'}`}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
                      {f.family}
                      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${f.is_active ? 'bg-mint-100 text-ink' : 'bg-ink/10 text-ink/60'}`}>{f.is_active ? 'Activa' : 'Inactiva'}</span>
                    </p>
                    <p className="mt-1 text-2xl leading-tight" style={{ fontFamily: cssFontFamily(f), fontWeight: f.default_weight, fontStyle: f.style }}>
                      Tesoros Infantiles 123
                    </p>
                    <p className="mt-1 text-xs text-ink/60">
                      Pesos: {f.weights.map((w) => `${w} (${WEIGHT_LABEL[w]})`).join(', ')} · {used === 0 ? 'Sin uso todavía' : `Usada en ${used} ${used === 1 ? 'elemento' : 'elementos'} (Hero, slides o plantillas)`}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button onClick={() => toggle(f)} disabled={busy === f.id} className="btn-secondary !px-3 !py-1.5 text-sm">
                      {f.is_active ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                      {f.is_active ? 'Desactivar' : 'Activar'}
                    </button>
                    <button onClick={() => setDeleting(f)} className="btn-secondary !px-3 !py-1.5 text-sm hover:!border-coral-600" aria-label={`Eliminar el tipo de letra ${f.family}`}>
                      <Trash2 size={15} aria-hidden="true" /> Eliminar
                    </button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {adding && <AddFontDialog onClose={() => setAdding(false)} onAdded={() => refetch()} />}

      {deleting && (
        <ConfirmDialog title={`¿Eliminar el tipo de letra «${deleting.family}»?`} confirmLabel="Eliminar" onConfirm={confirmDelete} onClose={() => setDeleting(null)}>
          <p>
            {(usage[fontKey(deleting.slug)] || 0) > 0
              ? `Se usa en ${usage[fontKey(deleting.slug)]} ${usage[fontKey(deleting.slug)] === 1 ? 'elemento' : 'elementos'}: esos textos se mostrarán con el tipo de letra normal.`
              : 'No se usa en ningún Hero ni slide.'}
          </p>
          <p>Si solo quieres dejar de ofrecerla al editar, usa «Desactivar».</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
