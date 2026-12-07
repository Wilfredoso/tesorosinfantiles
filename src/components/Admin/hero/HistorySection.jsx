import React, { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Eye, History, Play, RotateCcw, Rocket, Trash2 } from 'lucide-react'
import { supabase } from '../../../lib/supabase.js'
import { invalidateHeroCache } from '../../../hooks/useHeroSlides.js'
import { useCategories } from '../../../hooks/useProducts.js'
import { contentFrom } from '../../../lib/heroContent.js'
import { DISPLAY_STATUS_LABEL, HERO_KINDS, STATUSES, pageLabel, pageOptions } from '../../../lib/heroPages.js'
import { describeSchedule, partsOf } from '../../../lib/heroSchedule.js'
import Spinner from '../../UI/Spinner.jsx'
import Modal from '../../UI/Modal.jsx'
import ConfirmDialog from '../../UI/ConfirmDialog.jsx'
import PreviewFrame from './PreviewFrame.jsx'
import SimulateDialog from './SimulateDialog.jsx'

const PAGE_SIZE = 25
const SOURCE_LABEL = { 'auto-end': 'Vencimiento automático', 'auto-start': 'Relevo automático' }
const when = (iso) => {
  const { date, time } = partsOf(iso)
  const [y, m, d] = date.split('-')
  return `${d}/${m}/${y} ${time}`
}
const nameOf = (v) => v.snapshot?.name || v.snapshot?.title || 'Sin nombre'

// Historial de versiones: cada cambio de contenido, estado, página o fecha.
// V5-5: un administrador puede eliminar UNA versión (con confirmación) mediante la función segura
// admin_delete_hero_version (migración 016); el Hero/Slide principal y las demás versiones no se tocan.
// La versión más reciente de un elemento que existe es su estado actual y no se puede eliminar.
// Acciones: Ver · Simular · Publicar una versión Preparada · Reutilizar como Borrador nuevo. Nada se sobrescribe:
// publicar una versión crea, a su vez, una versión nueva.
export default function HistorySection() {
  const { categories } = useCategories({ includeInactive: true })
  const [versions, setVersions] = useState([])
  const [authors, setAuthors] = useState({})
  const [existing, setExisting] = useState({}) // slide_id -> true si el slide original aún existe
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(false)
  const [error, setError] = useState(null)
  const [pageFilter, setPageFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [viewing, setViewing] = useState(null)
  const [simulating, setSimulating] = useState(null)
  const [publishing, setPublishing] = useState(null)
  const [reusing, setReusing] = useState(null)
  const [removing, setRemoving] = useState(null) // V5-5: versión que se va a eliminar
  const [latest, setLatest] = useState({}) // slide_id -> número de su versión más reciente
  const [allSlides, setAllSlides] = useState([])
  const [device, setDevice] = useState('desktop')

  const load = useCallback(
    async (offset = 0) => {
      setLoading(true)
      let q = supabase.from('banner_slide_versions').select('*').order('created_at', { ascending: false }).range(offset, offset + PAGE_SIZE - 1)
      if (pageFilter !== 'all') q = q.eq('page_key', pageFilter)
      if (statusFilter !== 'all') q = q.eq('status', statusFilter)
      const { data, error: err } = await q
      if (err) {
        console.error(err)
        setError(err)
        setLoading(false)
        return
      }
      setError(null)
      const rows = data || []
      setVersions((prev) => (offset === 0 ? rows : [...prev, ...rows]))
      setMore(rows.length === PAGE_SIZE)

      // Autores (correo) y qué slides originales siguen existiendo
      const ids = [...new Set(rows.map((r) => r.created_by).filter(Boolean))]
      if (ids.length) {
        const { data: a } = await supabase.rpc('get_version_authors', { p_ids: ids })
        if (a) setAuthors((prev) => ({ ...prev, ...Object.fromEntries(a.map((x) => [x.id, x.email])) }))
      }
      const slideIds = [...new Set(rows.map((r) => r.slide_id).filter(Boolean))]
      if (slideIds.length) {
        const { data: s } = await supabase.from('banner_slides').select('id').in('id', slideIds)
        if (s) setExisting((prev) => ({ ...prev, ...Object.fromEntries(s.map((x) => [x.id, true])) }))
        // Versión más reciente de cada elemento (no se puede eliminar)
        const { data: nums } = await supabase.from('banner_slide_versions').select('slide_id, version_no').in('slide_id', slideIds)
        if (nums) {
          const max = {}
          for (const n of nums) max[n.slide_id] = Math.max(max[n.slide_id] ?? 0, n.version_no)
          setLatest((prev) => ({ ...prev, ...max }))
        }
      }
      setLoading(false)
    },
    [pageFilter, statusFilter]
  )

  useEffect(() => {
    load(0)
  }, [load])

  // Para el simulador (necesita el resto de la página)
  useEffect(() => {
    supabase.from('banner_slides').select('*').then(({ data }) => setAllSlides(data || []))
  }, [])

  const authorOf = (v) => (v.source && v.source !== 'manual' ? SOURCE_LABEL[v.source] : v.created_by ? authors[v.created_by] || 'Administrador' : 'Administrador')
  const isLatest = (v) => Boolean(v.slide_id && existing[v.slide_id] && latest[v.slide_id] === v.version_no)

  // V5-5: elimina solo esta versión (lo valida también la base de datos)
  const removeVersion = async () => {
    const v = removing
    const { error: err } = await supabase.rpc('admin_delete_hero_version', { p_version_id: v.id })
    if (err) {
      console.error(err)
      const message =
        err.code === 'PGRST202' || err.code === '42883'
          ? 'Falta ejecutar la migración 016 en Supabase.'
          : err.code === '22023'
          ? 'La versión más reciente es el estado actual y no se puede eliminar.'
          : err.code === '42501'
          ? 'No tienes permiso para eliminar versiones.'
          : err.code === 'P0002'
          ? 'Esta versión ya no existe.'
          : 'No se pudo eliminar la versión. Inténtalo nuevamente.'
      return { ok: false, message }
    }
    setVersions((list) => list.filter((x) => x.id !== v.id))
    setViewing((cur) => (cur?.id === v.id ? null : cur))
    toast.success(`Versión ${v.version_no} eliminada del historial`)
    return { ok: true }
  }

  const canPublish = (v) => v.status === 'ready' && v.slide_id && existing[v.slide_id]

  const publishVersion = async () => {
    const v = publishing
    const { error: err } = await supabase
      .from('banner_slides')
      .update({ ...contentFrom(v.snapshot), name: v.snapshot.name ?? null, status: 'published', is_active: true, publish_at: null, unpublish_at: null, then_publish_id: null })
      .eq('id', v.slide_id)
    if (err) {
      console.error(err)
      return { ok: false, message: 'No se pudo publicar esta versión. Revisa que el contenido siga siendo válido.' }
    }
    invalidateHeroCache()
    toast.success('Versión publicada. Lo que estaba antes queda en el historial.')
    setViewing(null)
    load(0)
    return { ok: true }
  }

  const reuseVersion = async () => {
    const v = reusing
    const kind = v.snapshot.kind || v.kind
    const page = kind === HERO_KINDS.BANNER ? 'inicio' : v.snapshot.page_key || v.page_key
    const { data: last } = await supabase.from('banner_slides').select('sort_order').eq('kind', kind).eq('page_key', page)
    const sort_order = last?.length ? Math.max(...last.map((r) => r.sort_order)) + 1 : 0
    const { error: err } = await supabase.from('banner_slides').insert({
      ...contentFrom(v.snapshot),
      kind,
      page_key: page,
      name: `Copia de ${v.snapshot.name || v.snapshot.title || 'versión'}`.slice(0, 80),
      status: 'draft', // nunca toca lo publicado
      is_active: true,
      sort_order,
    })
    if (err) {
      console.error(err)
      return { ok: false, message: 'No se pudo crear el Borrador. Inténtalo nuevamente.' }
    }
    invalidateHeroCache()
    toast.success('Creado como Borrador nuevo. Lo encuentras en su lista.')
    setViewing(null)
    return { ok: true }
  }

  const candidateFor = (v) => ({
    ...v.snapshot,
    id: v.slide_id || `version-${v.id}`,
    kind: v.snapshot.kind || v.kind,
    page_key: v.snapshot.page_key || v.page_key,
    status: 'published',
    is_active: true,
    publish_at: null,
    unpublish_at: null,
    then_publish_id: null,
    sort_order: v.snapshot.sort_order ?? 0,
    created_at: v.snapshot.created_at || v.created_at,
  })

  const pages = useMemo(() => pageOptions(categories), [categories])

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-lg font-semibold">Historial de versiones</h2>
        <p className="mt-1 text-sm text-ink/60">
          Cada cambio de contenido, estado, página o fecha queda registrado y no se puede modificar. Puedes eliminar una versión concreta que ya no necesites (la más reciente de cada elemento es su estado actual y se conserva). Los cambios automáticos (vencimientos y relevos) aparecen con su origen. Hora de Bolivia (La Paz).
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <div>
          <label htmlFor="hist-page" className="mb-1 block text-xs font-semibold">
            Página
          </label>
          <select id="hist-page" value={pageFilter} onChange={(e) => setPageFilter(e.target.value)} className="input-field !py-1.5">
            <option value="all">Todas las páginas</option>
            {pages.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="hist-status" className="mb-1 block text-xs font-semibold">
            Estado de la versión
          </label>
          <select id="hist-status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input-field !py-1.5">
            <option value="all">Todos los estados</option>
            {STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <div role="alert" className="card space-y-3 p-6">
          <p className="font-semibold">No se pudo cargar el historial.</p>
          {['42P01', 'PGRST205', '42703'].includes(error.code) && (
            <p className="text-sm text-ink/60">
              Falta ejecutar las migraciones <code>011</code> y <code>013</code> en Supabase.
            </p>
          )}
          <button onClick={() => load(0)} className="btn-secondary">
            Reintentar
          </button>
        </div>
      ) : loading && versions.length === 0 ? (
        <Spinner label="Cargando historial…" />
      ) : versions.length === 0 ? (
        <div className="card p-8 text-center text-ink/60">
          <History className="mx-auto mb-2" size={22} aria-hidden="true" />
          <p className="font-semibold">Aún no hay versiones.</p>
          <p className="mt-1 text-sm">Aparecen aquí cuando crees o edites un Hero o slide.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {versions.map((v) => (
            <li key={v.id} className="card p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
                    {nameOf(v)}
                    <span className="rounded-full bg-ink/5 px-2 py-0.5 text-xs font-semibold">v{v.version_no}</span>
                    <span className="rounded-full bg-ink/10 px-2 py-0.5 text-xs font-semibold">{DISPLAY_STATUS_LABEL[v.status]}</span>
                  </p>
                  <p className="mt-1 text-xs text-ink/60">
                    {when(v.created_at)} · {v.kind === HERO_KINDS.HERO ? 'Hero' : 'Banner'} · {pageLabel(v.page_key, categories)} · {authorOf(v)}
                  </p>
                  {(v.snapshot?.publish_at || v.snapshot?.unpublish_at) && <p className="mt-0.5 text-xs text-ink/50">Programación: {describeSchedule(v.snapshot, [])}</p>}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <button onClick={() => setViewing(v)} className="btn-secondary !px-3 !py-1.5 text-sm" aria-label={`Ver la versión ${v.version_no} de ${nameOf(v)}`}>
                    <Eye size={15} aria-hidden="true" /> Ver versión
                  </button>
                  {isLatest(v) ? (
                    <span className="self-center text-xs text-ink/50">Versión actual</span>
                  ) : (
                    <button
                      onClick={() => setRemoving(v)}
                      className="btn-secondary !px-3 !py-1.5 text-sm hover:!border-coral-600"
                      aria-label={`Eliminar la versión ${v.version_no} de ${nameOf(v)}`}
                    >
                      <Trash2 size={15} aria-hidden="true" /> Eliminar
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {more && !error && (
        <button onClick={() => load(versions.length)} disabled={loading} className="btn-secondary">
          {loading ? 'Cargando…' : 'Cargar más'}
        </button>
      )}

      {viewing && (
        <Modal onClose={() => setViewing(null)} labelledBy="version-title" size="max-w-3xl">
          <h2 id="version-title" className="font-display text-xl font-bold">
            {nameOf(viewing)} · versión {viewing.version_no}
          </h2>
          <p className="mb-3 text-sm text-ink/60">
            {when(viewing.created_at)} · {authorOf(viewing)} · {DISPLAY_STATUS_LABEL[viewing.status]} · {pageLabel(viewing.page_key, categories)}
          </p>
          <PreviewFrame slide={{ ...viewing.snapshot, kind: viewing.snapshot.kind || viewing.kind }} device={device} onDeviceChange={setDevice} />
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={() => setSimulating(viewing)} className="btn-secondary !py-2 text-sm">
              <Play size={15} aria-hidden="true" /> Simular esta versión
            </button>
            {canPublish(viewing) ? (
              <button onClick={() => setPublishing(viewing)} className="btn-primary !py-2 text-sm">
                <Rocket size={15} aria-hidden="true" /> Publicar esta versión
              </button>
            ) : (
              <p className="self-center text-xs text-ink/50">
                {viewing.status !== 'ready' ? 'Solo se puede publicar una versión en estado Preparado.' : 'El elemento original ya no existe: reutilízala como Borrador.'}
              </p>
            )}
            <button onClick={() => setReusing(viewing)} className="btn-secondary !py-2 text-sm">
              <RotateCcw size={15} aria-hidden="true" /> Reutilizar como Borrador nuevo
            </button>
            <button onClick={() => setViewing(null)} className="btn-secondary !py-2 text-sm ml-auto">
              Cerrar
            </button>
          </div>
        </Modal>
      )}

      {simulating && (
        <SimulateDialog
          slides={allSlides}
          categories={categories}
          kind={simulating.snapshot.kind || simulating.kind}
          pageKey={simulating.snapshot.page_key || simulating.page_key}
          candidate={candidateFor(simulating)}
          title="Simular esta versión publicada"
          onClose={() => setSimulating(null)}
        />
      )}

      {publishing && (
        <ConfirmDialog title="¿Publicar esta versión?" confirmLabel="Publicar versión" onConfirm={publishVersion} onClose={() => setPublishing(null)}>
          <p>El contenido de «{nameOf(publishing)}» se reemplaza por el de esta versión y se publica ahora.</p>
          <p>Lo que estaba antes no se pierde: queda en el historial.</p>
        </ConfirmDialog>
      )}

      {removing && (
        <ConfirmDialog
          title={`¿Eliminar la versión ${removing.version_no} de «${nameOf(removing)}»?`}
          confirmLabel="Eliminar versión"
          onConfirm={removeVersion}
          onClose={() => setRemoving(null)}
        >
          <p>Se elimina solo esta versión del historial. Esta acción no se puede deshacer.</p>
          <p>El {removing.kind === HERO_KINDS.HERO ? 'Hero' : 'slide'} y sus demás versiones no cambian.</p>
        </ConfirmDialog>
      )}

      {reusing && (
        <ConfirmDialog title="¿Reutilizar como Borrador nuevo?" confirmLabel="Crear Borrador" onConfirm={reuseVersion} onClose={() => setReusing(null)}>
          <p>Se crea una copia nueva como Borrador, en su misma página. No se publica ni se toca nada de lo que ya está publicado.</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
