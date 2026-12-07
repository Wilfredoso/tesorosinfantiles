import React, { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { supabase } from '../../lib/supabase.js'
import { useBannerSlides } from '../../hooks/useBannerSlides.js'
import { invalidateHeroCache } from '../../hooks/useHeroSlides.js'
import { HERO_KINDS, heroEditorPath } from '../../lib/heroPages.js'
import BannerSlideModal from '../../components/Admin/settings/BannerSlideModal.jsx'
import Spinner from '../../components/UI/Spinner.jsx'

// V5-5 — Crear y editar Hero / slides del banner como PÁGINAS administrativas (antes: ventana).
//   /admin/hero/nuevo               Hero nuevo  (?pagina=<clave> preselecciona la página)
//   /admin/hero/:id/editar          editar un Hero
//   /admin/hero/slides/nuevo        slide nuevo del banner de Inicio
//   /admin/hero/slides/:id/editar   editar un slide
// Usa el MISMO editor (BannerSlideModal en modo página): no hay un segundo sistema Hero ni Banner.
// Al volver se regresa a la lista con su pestaña y filtros (state.from, o la pestaña del tipo).

export default function AdminHeroEditor({ kind }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const isHero = kind === HERO_KINDS.HERO
  const noun = isHero ? 'Hero' : 'slide'

  // Solo se acepta volver a una ruta del propio Editor Hero
  const from = typeof location.state?.from === 'string' && location.state.from.startsWith('/admin/hero') ? location.state.from : null
  const returnTo = from || `/admin/hero?tab=${isHero ? 'hero' : 'banner'}`

  const [slide, setSlide] = useState(null)
  const [loadingSlide, setLoadingSlide] = useState(Boolean(id))
  const [loadError, setLoadError] = useState(null)
  const { slides, loading: loadingList, error: listError } = useBannerSlides({ onlyActive: false, kind })

  useEffect(() => {
    if (!id) return
    let alive = true
    setLoadingSlide(true)
    supabase
      .from('banner_slides')
      .select('*')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return
        setLoadError(error || (data ? null : 'not-found'))
        setSlide(data || null)
        setLoadingSlide(false)
      })
    return () => {
      alive = false
    }
  }, [id])

  const back = () => navigate(returnTo)
  const nextOrderFor = (pageKey) => {
    const siblings = slides.filter((s) => s.page_key === pageKey)
    return siblings.length ? Math.max(...siblings.map((s) => s.sort_order)) + 1 : 0
  }

  // Un enlace de Hero que en realidad es un slide (o al revés) se corrige a la ruta correcta
  if (slide && slide.kind !== kind) return <Navigate to={heroEditorPath(slide.kind, slide.id)} replace state={location.state} />

  const backLink = (
    <Link to={returnTo} className="inline-flex items-center gap-1 text-sm font-semibold text-coral-700 hover:underline">
      <ArrowLeft size={16} aria-hidden="true" /> Volver al Editor Hero
    </Link>
  )

  if (loadingSlide || loadingList) return <Spinner label={`Cargando ${noun}…`} />

  if (loadError || listError) {
    const missing = loadError === 'not-found'
    return (
      <div className="max-w-xl space-y-4">
        {backLink}
        <div role="alert" className="card space-y-2 p-6">
          <p className="font-semibold">{missing ? `Este ${noun} no existe o fue eliminado.` : `No se pudo cargar el ${noun}.`}</p>
          {!missing && <p className="text-sm text-ink/60">Revisa tu conexión e inténtalo nuevamente.</p>}
        </div>
      </div>
    )
  }

  return (
    <BannerSlideModal
      key={slide?.id || 'new'}
      asPage
      backLabel="Volver al Editor Hero"
      kind={kind}
      slide={slide}
      defaultPage={params.get('pagina') || 'inicio'}
      allSlides={slides}
      nextOrderFor={nextOrderFor}
      onClose={back}
      onSaved={() => {
        invalidateHeroCache()
        back()
      }}
    />
  )
}
