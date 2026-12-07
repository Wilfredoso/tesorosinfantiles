import React, { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, CalendarClock, Eye, EyeOff, Pencil, Play, Plus, Rocket, Trash2, Undo2 } from 'lucide-react'
import { supabase } from '../../../lib/supabase.js'
import { canActivateSlide, useBannerSlides } from '../../../hooks/useBannerSlides.js'
import { invalidateHeroCache } from '../../../hooks/useHeroSlides.js'
import { useCategories } from '../../../hooks/useProducts.js'
import { removeBannerMediaIfUnused } from '../../../lib/bannerStorage.js'
import { getMediaKind } from '../../../lib/media.js'
import { publicButtons } from '../../../lib/heroButtons.js'
import { isMissingTableError } from '../../../lib/storeSettings.js'
import {
  DISPLAY_STATUS_LABEL,
  HERO_KINDS,
  STATUSES,
  displayStatus,
  pageLabel,
  pageOptions,
  visibility,
  heroEditorPath,
} from '../../../lib/heroPages.js'
import { useNow } from '../../../hooks/useNow.js'
import { matchPreset, normalizeSize } from '../../../lib/heroDesign.js'
import { describeSchedule } from '../../../lib/heroSchedule.js'
import ScheduleDialog from '../hero/ScheduleDialog.jsx'
import SimulateDialog from '../hero/SimulateDialog.jsx'
import Spinner from '../../UI/Spinner.jsx'
import ConfirmDialog from '../../UI/ConfirmDialog.jsx'
import BannerSlideView from '../../UI/BannerSlideView.jsx'

const MEDIA_LABEL = { none: 'Solo color de fondo', image: 'Imagen', gif: 'GIF animado', video: 'Vídeo' }
const STATUS_TONE = {
  draft: 'bg-ink/10 text-ink/70',
  ready: 'bg-sun-100 text-ink',
  scheduled: 'bg-sky-100 text-ink',
  published: 'bg-mint-100 text-ink',
  ended: 'bg-coral-100 text-ink',
}

// Gestor de slides. kind = 'banner' (carrusel de Inicio, V3) o 'hero' (cabecera de cada página).
// Es el MISMO componente y el MISMO editor para ambos: no hay sistemas paralelos.
export default function BannerSection({ kind = HERO_KINDS.BANNER }) {
  const isHero = kind === HERO_KINDS.HERO
  const noun = isHero ? 'Hero' : 'slide'
  const { slides, loading, error, refetch } = useBannerSlides({ onlyActive: false, kind })
  const { categories } = useCategories({ includeInactive: true })
  const now = useNow()
  const [busyId, setBusyId] = useState(null)
  const [deleting, setDeleting] = useState(null)
  // V5-5: los filtros viven en la URL, así se conservan al volver de la página de edición
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const pageFilter = params.get('pagina') || 'all'
  const statusFilter = params.get('estado') || 'all'
  const setFilter = (key, value) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value === 'all') next.delete(key)
        else next.set(key, value)
        return next
      },
      { replace: true }
    )
  const setPageFilter = (v) => setFilter('pagina', v)
  const setStatusFilter = (v) => setFilter('estado', v)
  // Volver = esta misma lista, con su pestaña y filtros
  const backState = { from: `${location.pathname}${location.search}` }
  const [scheduling, setScheduling] = useState(null) // registro que se está programando
  const [simulating, setSimulating] = useState(null) // { pageKey }
  const [confirming, setConfirming] = useState(null) // { type: 'publish' | 'unpublish' | 'cancel', slide }

  // Grupos por página (el banner es un único grupo). El orden se administra DENTRO de cada grupo.
  const groups = useMemo(() => {
    const filtered = slides.filter(
      (s) => (pageFilter === 'all' || s.page_key === pageFilter) && (statusFilter === 'all' || s.status === statusFilter)
    )
    const keys = isHero ? pageOptions(categories).map((p) => p.key) : ['inicio']
    const extra = [...new Set(filtered.map((s) => s.page_key))].filter((k) => !keys.includes(k))
    return [...keys, ...extra]
      .map((key) => ({
        key,
        slides: filtered.filter((s) => s.page_key === key).sort((a, b) => a.sort_order - b.sort_order),
      }))
      .filter((g) => g.slides.length > 0)
  }, [slides, categories, pageFilter, statusFilter, isHero])

  const nextOrderFor = (pageKey) => {
    const siblings = slides.filter((s) => s.page_key === pageKey)
    return siblings.length ? Math.max(...siblings.map((s) => s.sort_order)) + 1 : 0
  }

  const done = () => {
    invalidateHeroCache()
    refetch()
  }

  // V5-5: crear y editar abren páginas administrativas (antes: ventana)
  const createPath = `${heroEditorPath(kind)}${isHero && pageFilter !== 'all' ? `?pagina=${encodeURIComponent(pageFilter)}` : ''}`

  const toggleActive = async (slide) => {
    if (!slide.is_active && !canActivateSlide(slide)) {
      toast.error(`Agrega una imagen, GIF, vídeo o un color de fondo antes de activar el ${noun}`)
      return
    }
    setBusyId(slide.id)
    const { error: err } = await supabase.from('banner_slides').update({ is_active: !slide.is_active }).eq('id', slide.id)
    setBusyId(null)
    if (err) {
      console.error(err)
      toast.error(`No se pudo actualizar el ${noun}`)
      return
    }
    toast.success(slide.is_active ? `${isHero ? 'Hero desactivado' : 'Slide desactivado'}` : `${isHero ? 'Hero activado' : 'Slide activado'}`)
    done()
  }

  // Publicación: Publicar ahora · Despublicar · Programar · Cancelar programación
  const applyChanges = async (slide, changes, success) => {
    setBusyId(slide.id)
    const { error: err } = await supabase.from('banner_slides').update(changes).eq('id', slide.id)
    setBusyId(null)
    if (err) {
      console.error(err)
      return {
        ok: false,
        message:
          err.code === '23514'
            ? 'Los datos no son válidos para publicar (revisa el contenido y las fechas).'
            : ['42703', 'PGRST204'].includes(err.code)
            ? 'Falta ejecutar la migración 013_v4_hero_scheduling.sql en Supabase.'
            : 'No se pudo actualizar. Inténtalo nuevamente.',
      }
    }
    toast.success(success)
    done()
    return { ok: true }
  }
  const NO_SCHEDULE = { publish_at: null, unpublish_at: null, then_publish_id: null }
  const confirmAction = () => {
    const { type, slide } = confirming
    if (type === 'publish') return applyChanges(slide, { status: 'published', is_active: true, ...NO_SCHEDULE }, `${isHero ? 'Hero publicado' : 'Slide publicado'} ahora`)
    if (type === 'unpublish') return applyChanges(slide, { status: 'ready', ...NO_SCHEDULE }, 'Despublicado: queda como Preparado')
    return applyChanges(slide, { status: 'ready', ...NO_SCHEDULE }, 'Programación cancelada: queda como Preparado')
  }
  const askPublish = (slide) => {
    if (!canActivateSlide(slide)) {
      toast.error('Agrega una imagen, GIF, vídeo o un color de fondo antes de publicar')
      return
    }
    setConfirming({ type: 'publish', slide })
  }
  const scheduleConfirm = async (fields) => {
    const result = await applyChanges(scheduling, { status: 'published', is_active: true, ...fields }, fields.publish_at ? 'Publicación programada' : 'Publicado')
    if (result.ok) setScheduling(null)
    return result
  }

  // Eliminar: confirmación accesible. Los archivos se borran del storage solo si NADIE más los usa:
  // otros slides, versiones del historial o plantillas (ver bannerStorage.isMediaReferenced).
  const confirmDelete = async () => {
    const slide = deleting
    setBusyId(slide.id)
    const { error: err } = await supabase.from('banner_slides').delete().eq('id', slide.id)
    if (err) {
      console.error(err)
      setBusyId(null)
      return { ok: false, message: `No se pudo eliminar el ${noun}. Inténtalo nuevamente.` }
    }
    await removeBannerMediaIfUnused(slide.image_url)
    await removeBannerMediaIfUnused(slide.video_url)
    setBusyId(null)
    toast.success(isHero ? 'Hero eliminado' : 'Slide eliminado')
    done()
    return { ok: true }
  }

  // Reordenar dentro del grupo: sort_order = posición para los afectados
  const move = async (group, index, direction) => {
    const target = index + direction
    if (target < 0 || target >= group.slides.length) return
    const reordered = [...group.slides]
    ;[reordered[index], reordered[target]] = [reordered[target], reordered[index]]
    const changes = reordered.map((s, i) => ({ id: s.id, sort_order: i, changed: s.sort_order !== i })).filter((c) => c.changed)
    setBusyId(group.slides[index].id)
    const results = await Promise.all(changes.map((c) => supabase.from('banner_slides').update({ sort_order: c.sort_order }).eq('id', c.id)))
    setBusyId(null)
    if (results.some((r) => r.error)) {
      console.error(results.find((r) => r.error).error)
      toast.error('No se pudo cambiar el orden')
    }
    done()
  }

  if (loading && !slides.length) return <Spinner label={isHero ? 'Cargando Hero…' : 'Cargando slides…'} />

  if (error) {
    return (
      <div role="alert" className="card p-6 space-y-3">
        <p className="font-semibold">No se pudieron cargar los {isHero ? 'Hero' : 'slides'}.</p>
        {isMissingTableError(error) && (
          <p className="text-sm text-ink/60">
            Falta ejecutar la migración <code>005_v3_settings.sql</code> en Supabase.
          </p>
        )}
        {['42703', 'PGRST204', 'PGRST200'].includes(error.code) && (
          <p className="text-sm text-ink/60">
            Falta ejecutar la migración <code>011_v4_hero_infrastructure.sql</code> en Supabase.
          </p>
        )}
        <button onClick={refetch} className="btn-secondary">
          Reintentar
        </button>
      </div>
    )
  }

  const visibleCount = slides.filter((s) => visibility(s, categories, now).visible).length
  const bannerSummary =
    visibleCount === 0
      ? 'Sin slides activos: el banner no se mostrará en la tienda.'
      : visibleCount === 1
      ? '1 slide activo: se mostrará fijo, sin carrusel.'
      : `${visibleCount} slides activos: se mostrarán en carrusel automático.`
  const heroSummary =
    visibleCount === 0
      ? 'Ningún Hero se muestra ahora: cada página usa su respaldo.'
      : `${visibleCount} ${visibleCount === 1 ? 'Hero visible' : 'Hero visibles'} ahora en la tienda.`

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold">{isHero ? 'Hero por página' : 'Slides del banner'}</h2>
          <p className="mt-1 text-sm text-ink/60">{isHero ? heroSummary : bannerSummary}</p>
        </div>
        <Link to={createPath} state={backState} className="btn-primary">
          <Plus size={17} aria-hidden="true" /> {isHero ? 'Nuevo Hero' : 'Nuevo slide'}
        </Link>
      </div>

      {isHero && (
        <div className="flex flex-wrap gap-3">
          <div>
            <label htmlFor="hero-filter-page" className="mb-1 block text-xs font-semibold">
              Página
            </label>
            <select id="hero-filter-page" value={pageFilter} onChange={(e) => setPageFilter(e.target.value)} className="input-field !py-1.5">
              <option value="all">Todas las páginas</option>
              {pageOptions(categories).map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="hero-filter-status" className="mb-1 block text-xs font-semibold">
              Estado
            </label>
            <select id="hero-filter-status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input-field !py-1.5">
              <option value="all">Todos los estados</option>
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {groups.length === 0 ? (
        <div className="card p-8 text-center text-ink/60">
          {slides.length === 0 ? (
            <>
              <p className="font-semibold">{isHero ? 'Aún no hay Hero.' : 'Aún no hay slides.'}</p>
              <p className="mt-1 text-sm">
                {isHero
                  ? 'Mientras no haya uno publicado, cada página muestra su cabecera de siempre.'
                  : 'Crea el primero para mostrar un banner en la página de inicio.'}
              </p>
            </>
          ) : (
            <p className="font-semibold">Ningún Hero coincide con los filtros.</p>
          )}
        </div>
      ) : (
        groups.map((group) => (
          <section key={group.key} aria-label={isHero ? `Hero de ${pageLabel(group.key, categories)}` : undefined} className="space-y-3">
            {isHero && (
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="font-display text-base font-semibold">
                  {pageLabel(group.key, categories)}
                  {pageOptions(categories).find((p) => p.key === group.key)?.inactive && (
                    <span className="ml-2 rounded-full bg-ink/10 px-2 py-0.5 text-xs font-semibold text-ink/60">Categoría inactiva</span>
                  )}
                </h3>
                <button type="button" onClick={() => setSimulating({ pageKey: group.key })} className="btn-secondary !px-3 !py-1 text-xs" aria-label={`Simular la página ${pageLabel(group.key, categories)}`}>
                  <Play size={13} aria-hidden="true" /> Simular página
                </button>
              </div>
            )}
            <ul className="space-y-4">
              {group.slides.map((slide, index) => {
                const shown = displayStatus(slide, now)
                const vis = visibility(slide, categories, now)
                return (
                  <li key={slide.id} className={`card p-4 ${vis.visible ? '' : 'opacity-80'}`}>
                    <div className="grid gap-4 md:grid-cols-[minmax(0,20rem)_1fr]">
                      <BannerSlideView slide={slide} preview sizeSpec={null} />
                      <div className="flex flex-col justify-between gap-3">
                        <div>
                          <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
                            {isHero ? slide.name || `Hero ${index + 1}` : `Slide ${index + 1}`}
                            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_TONE[shown]}`}>{DISPLAY_STATUS_LABEL[shown]}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-xs font-bold ${slide.is_active ? 'bg-mint-100 text-ink' : 'bg-ink/10 text-ink/60'}`}
                            >
                              {slide.is_active ? 'Activo' : 'Inactivo'}
                            </span>
                          </p>
                          {describeSchedule(slide, slides) && (
                            <p className="mt-1 text-xs text-ink/70" data-testid="schedule-summary">
                              Programación: {describeSchedule(slide, slides)}
                            </p>
                          )}
                          <p className="mt-1 text-xs font-semibold">
                            {vis.visible ? (
                              <span className="text-mint-600">Visible ahora en la tienda</span>
                            ) : (
                              <span className="text-ink/60">No visible: {vis.reason}</span>
                            )}
                          </p>
                          <p className="mt-1 flex flex-wrap gap-1.5 text-xs text-ink/60">
                            <span className="rounded-full bg-ink/5 px-2 py-0.5">{MEDIA_LABEL[getMediaKind(slide)]}</span>
                            {isHero && normalizeSize(slide.design?.size) && (
                              <span className="rounded-full bg-ink/5 px-2 py-0.5">Tamaño: {matchPreset(slide.design.size)?.label || 'Personalizado'}</span>
                            )}
                            {publicButtons(slide).length > 0 && (
                              <span className="rounded-full bg-ink/5 px-2 py-0.5">
                                {publicButtons(slide).length} {publicButtons(slide).length === 1 ? 'botón' : 'botones'}
                              </span>
                            )}
                          </p>
                          {!canActivateSlide(slide) && (
                            <p className="mt-1 text-xs font-semibold text-coral-700">
                              Sin imagen, GIF, vídeo ni color de fondo: agrega uno para poder activarlo y publicarlo.
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => move(group, index, -1)}
                            disabled={index === 0 || busyId === slide.id}
                            aria-label={`Subir ${noun} ${index + 1}${isHero ? ` de ${pageLabel(group.key, categories)}` : ''}`}
                            className="btn-secondary !px-3 !py-1.5"
                          >
                            <ArrowUp size={15} aria-hidden="true" />
                          </button>
                          <button
                            onClick={() => move(group, index, 1)}
                            disabled={index === group.slides.length - 1 || busyId === slide.id}
                            aria-label={`Bajar ${noun} ${index + 1}${isHero ? ` de ${pageLabel(group.key, categories)}` : ''}`}
                            className="btn-secondary !px-3 !py-1.5"
                          >
                            <ArrowDown size={15} aria-hidden="true" />
                          </button>
                          <button
                            onClick={() => toggleActive(slide)}
                            disabled={busyId === slide.id}
                            className="btn-secondary !px-3 !py-1.5 text-sm"
                          >
                            {slide.is_active ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                            {slide.is_active ? 'Desactivar' : 'Activar'}
                          </button>
                          <Link to={heroEditorPath(kind, slide.id)} state={backState} className="btn-secondary !px-3 !py-1.5 text-sm">
                            <Pencil size={15} aria-hidden="true" /> Editar
                          </Link>
                          <button
                            onClick={() => setDeleting(slide)}
                            disabled={busyId === slide.id}
                            className="btn-secondary !px-3 !py-1.5 text-sm hover:!border-coral-600"
                          >
                            <Trash2 size={15} aria-hidden="true" /> Eliminar
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-2 border-t border-ink/5 pt-2" role="group" aria-label={`Publicación de ${slide.name || 'slide'}`}>
                          {(slide.status !== 'published' || shown === 'ended') && (
                            <button onClick={() => askPublish(slide)} disabled={busyId === slide.id} className="btn-primary !px-3 !py-1.5 text-sm">
                              <Rocket size={15} aria-hidden="true" /> Publicar ahora
                            </button>
                          )}
                          {slide.status === 'published' && shown !== 'scheduled' && (
                            <button onClick={() => setConfirming({ type: 'unpublish', slide })} disabled={busyId === slide.id} className="btn-secondary !px-3 !py-1.5 text-sm">
                              <Undo2 size={15} aria-hidden="true" /> Despublicar
                            </button>
                          )}
                          {shown === 'scheduled' && (
                            <button onClick={() => setConfirming({ type: 'cancel', slide })} disabled={busyId === slide.id} className="btn-secondary !px-3 !py-1.5 text-sm">
                              <Undo2 size={15} aria-hidden="true" /> Cancelar programación
                            </button>
                          )}
                          <button onClick={() => (canActivateSlide(slide) ? setScheduling(slide) : toast.error('Agrega una imagen, GIF, vídeo o un color de fondo antes de programar'))} disabled={busyId === slide.id} className="btn-secondary !px-3 !py-1.5 text-sm">
                            <CalendarClock size={15} aria-hidden="true" /> Programar…
                          </button>
                          <button onClick={() => setSimulating({ pageKey: slide.page_key })} className="btn-secondary !px-3 !py-1.5 text-sm">
                            <Play size={15} aria-hidden="true" /> Simular
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        ))
      )}

      {confirming && (
        <ConfirmDialog
          title={
            confirming.type === 'publish' ? `¿Publicar «${confirming.slide.name || 'este elemento'}» ahora?` : confirming.type === 'unpublish' ? `¿Despublicar «${confirming.slide.name || 'este elemento'}»?` : '¿Cancelar la programación?'
          }
          confirmLabel={confirming.type === 'publish' ? 'Publicar ahora' : confirming.type === 'unpublish' ? 'Despublicar' : 'Cancelar programación'}
          onConfirm={confirmAction}
          onClose={() => setConfirming(null)}
        >
          {confirming.type === 'publish' && <p>Se mostrará en la tienda de inmediato, sin fecha de fin. Si tenía fechas programadas, se descartan.</p>}
          {confirming.type === 'unpublish' && <p>Deja de verse en la tienda y queda como <strong>Preparado</strong>: el contenido se conserva y puedes publicarlo otra vez.</p>}
          {confirming.type === 'cancel' && <p>No se publicará en la fecha indicada y queda como <strong>Preparado</strong>.</p>}
        </ConfirmDialog>
      )}

      {scheduling && <ScheduleDialog slide={scheduling} allSlides={slides} onClose={() => setScheduling(null)} onConfirm={scheduleConfirm} />}

      {simulating && <SimulateDialog slides={slides} categories={categories} kind={kind} pageKey={simulating.pageKey} onClose={() => setSimulating(null)} />}

      {deleting && (
        <ConfirmDialog
          title={isHero ? `¿Eliminar el Hero «${deleting.name || 'sin nombre'}»?` : `¿Eliminar el slide ${(slides.filter((s) => s.page_key === deleting.page_key).sort((a, b) => a.sort_order - b.sort_order).findIndex((s) => s.id === deleting.id)) + 1}?`}
          confirmLabel="Eliminar"
          onConfirm={confirmDelete}
          onClose={() => setDeleting(null)}
        >
          <p>Esta acción no se puede deshacer. Su historial de versiones se conserva.</p>
          <p>Si lo desactivas en lugar de eliminarlo, se conserva y puedes volver a activarlo.</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
