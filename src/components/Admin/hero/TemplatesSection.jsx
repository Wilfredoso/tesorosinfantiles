import React, { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Copy, Trash2 } from 'lucide-react'
import { supabase } from '../../../lib/supabase.js'
import { invalidateHeroCache } from '../../../hooks/useHeroSlides.js'
import { useCategories } from '../../../hooks/useProducts.js'
import { removeBannerMediaIfUnused } from '../../../lib/bannerStorage.js'
import { HERO_KINDS, pageOptions } from '../../../lib/heroPages.js'
import { CONTENT_FIELDS } from '../../../lib/heroContent.js'
import Spinner from '../../UI/Spinner.jsx'
import ConfirmDialog from '../../UI/ConfirmDialog.jsx'
import BannerSlideView from '../../UI/BannerSlideView.jsx'

// Plantillas: copias independientes. «Crear desde plantilla» genera un registro NUEVO en Borrador
// (nunca publica nada) con una copia del contenido; después de eso, plantilla y Hero no se afectan.
export default function TemplatesSection({ onCreated }) {
  const { categories } = useCategories({ includeInactive: true })
  const [templates, setTemplates] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [creating, setCreating] = useState(null) // plantilla elegida
  const [form, setForm] = useState({ name: '', page: 'inicio' })
  const [deleting, setDeleting] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error: err } = await supabase.from('hero_templates').select('*').order('created_at', { ascending: false })
    if (err) {
      console.error(err)
      setError(err)
      setTemplates([])
    } else {
      setError(null)
      setTemplates(data || [])
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const openCreate = (tpl) => {
    setCreating(tpl)
    setForm({ name: `Copia de ${tpl.name}`.slice(0, 80), page: 'inicio' })
  }

  // Devuelve { ok, message }: ConfirmDialog solo se cierra si ok (si falla, muestra el motivo)
  const create = async () => {
    const tpl = creating
    const isHero = tpl.kind === HERO_KINDS.HERO
    if (isHero && !form.name.trim()) return { ok: false, message: 'El nombre interno es obligatorio.' }
    const page = isHero ? form.page : 'inicio'
    const { data: last } = await supabase
      .from('banner_slides')
      .select('sort_order')
      .eq('kind', tpl.kind)
      .eq('page_key', page)
      .order('sort_order', { ascending: false })
    const sort_order = last?.length ? Math.max(...last.map((r) => r.sort_order)) + 1 : 0
    const content = Object.fromEntries(CONTENT_FIELDS.filter((k) => tpl.snapshot[k] !== undefined).map((k) => [k, tpl.snapshot[k]]))
    const { error: err } = await supabase.from('banner_slides').insert({
      ...content,
      kind: tpl.kind,
      page_key: page,
      name: form.name.trim() || null,
      status: 'draft', // una plantilla NUNCA publica nada por sí sola
      is_active: true,
      sort_order,
    })
    if (err) {
      console.error(err)
      return { ok: false, message: 'No se pudo crear desde la plantilla. Inténtalo nuevamente.' }
    }
    invalidateHeroCache()
    toast.success('Creado como Borrador. Revísalo y publícalo cuando esté listo.')
    onCreated?.(tpl.kind)
    return { ok: true }
  }

  const confirmDelete = async () => {
    const tpl = deleting
    const { error: err } = await supabase.from('hero_templates').delete().eq('id', tpl.id)
    if (err) return { ok: false, message: 'No se pudo eliminar la plantilla. Inténtalo nuevamente.' }
    // Sus medios solo se borran si nada más (slides, versiones, otras plantillas) los usa
    await removeBannerMediaIfUnused(tpl.snapshot?.image_url)
    await removeBannerMediaIfUnused(tpl.snapshot?.video_url)
    toast.success('Plantilla eliminada')
    load()
    return { ok: true }
  }

  if (loading) return <Spinner label="Cargando plantillas…" />
  if (error) {
    return (
      <div role="alert" className="card space-y-3 p-6">
        <p className="font-semibold">No se pudieron cargar las plantillas.</p>
        {['42P01', 'PGRST205'].includes(error.code) && (
          <p className="text-sm text-ink/60">
            Falta ejecutar la migración <code>011_v4_hero_infrastructure.sql</code> en Supabase.
          </p>
        )}
        <button onClick={load} className="btn-secondary">
          Reintentar
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-lg font-semibold">Plantillas</h2>
        <p className="mt-1 text-sm text-ink/60">
          Se crean desde el editor con «Guardar como plantilla». Son copias independientes: nunca se publican solas.
        </p>
      </div>

      {templates.length === 0 ? (
        <div className="card p-8 text-center text-ink/60">
          <p className="font-semibold">Aún no hay plantillas.</p>
          <p className="mt-1 text-sm">Abre un Hero o slide y usa «Guardar como plantilla».</p>
        </div>
      ) : (
        <ul className="space-y-4">
          {templates.map((tpl) => (
            <li key={tpl.id} className="card p-4">
              <div className="grid gap-4 md:grid-cols-[minmax(0,20rem)_1fr]">
                <BannerSlideView slide={{ ...tpl.snapshot, is_active: true }} preview sizeSpec={null} />
                <div className="flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold">{tpl.name}</p>
                    <p className="mt-1 text-xs text-ink/60">
                      {tpl.kind === HERO_KINDS.HERO ? 'Hero' : 'Slide del banner'} · creada el {new Date(tpl.created_at).toLocaleDateString('es-BO')}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => openCreate(tpl)} className="btn-secondary !px-3 !py-1.5 text-sm">
                      <Copy size={15} aria-hidden="true" /> {tpl.kind === HERO_KINDS.HERO ? 'Crear Hero desde plantilla' : 'Crear slide desde plantilla'}
                    </button>
                    <button onClick={() => setDeleting(tpl)} className="btn-secondary !px-3 !py-1.5 text-sm hover:!border-coral-600">
                      <Trash2 size={15} aria-hidden="true" /> Eliminar plantilla
                    </button>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {creating && (
        <ConfirmDialog
          title={`Crear desde «${creating.name}»`}
          confirmLabel="Crear como Borrador"
          onConfirm={create}
          onClose={() => setCreating(null)}
        >
          {creating.kind === HERO_KINDS.HERO && (
            <>
              <div>
                <label htmlFor="tpl-name" className="mb-1 block text-sm font-semibold">
                  Nombre interno
                </label>
                <input id="tpl-name" type="text" value={form.name} maxLength={80} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="input-field" />
              </div>
              <div>
                <label htmlFor="tpl-page" className="mb-1 block text-sm font-semibold">
                  Página
                </label>
                <select id="tpl-page" value={form.page} onChange={(e) => setForm((f) => ({ ...f, page: e.target.value }))} className="input-field">
                  {pageOptions(categories).map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
          <p className="text-xs text-ink/60">Se crea una copia nueva como Borrador: no se publica nada.</p>
        </ConfirmDialog>
      )}

      {deleting && (
        <ConfirmDialog title={`¿Eliminar la plantilla «${deleting.name}»?`} confirmLabel="Eliminar" onConfirm={confirmDelete} onClose={() => setDeleting(null)}>
          <p>Los Hero y slides creados a partir de ella no se ven afectados.</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
