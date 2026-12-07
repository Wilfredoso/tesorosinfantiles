import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Copy, History, Image as ImageIcon, LayoutTemplate, Type } from 'lucide-react'
import { supabase } from '../../lib/supabase.js'
import { invalidateHeroCache } from '../../hooks/useHeroSlides.js'
import BannerSection from '../../components/Admin/settings/BannerSection.jsx'
import TemplatesSection from '../../components/Admin/hero/TemplatesSection.jsx'
import HeroTabs from '../../components/Admin/hero/HeroTabs.jsx'
import FontsSection from '../../components/Admin/hero/FontsSection.jsx'
import HistorySection from '../../components/Admin/hero/HistorySection.jsx'

const TABS = [
  { id: 'hero', label: 'Hero por página', icon: LayoutTemplate },
  { id: 'banner', label: 'Slides del banner', icon: ImageIcon },
  { id: 'plantillas', label: 'Plantillas', icon: Copy },
  { id: 'tipografias', label: 'Tipografías', icon: Type },
  { id: 'historial', label: 'Historial', icon: History },
]

// Editor Hero: administración unificada del contenido visual de la tienda.
//  - Hero por página: cabecera de Inicio, Promociones y Ofertas y cada categoría.
//  - Slides del banner: carrusel de Inicio (V3).
//  - Plantillas: copias reutilizables.
//  - Tipografías: tipos de letra de Google Fonts añadidos desde aquí.
//  - Historial: versiones de cada cambio (ver, simular, publicar una versión Preparada, reutilizar).
// Las siguientes fases añaden el editor visual avanzado, historial y programación aquí mismo.
export default function AdminHero() {
  const [params, setParams] = useSearchParams()
  const requested = params.get('tab')
  const active = TABS.some((t) => t.id === requested) ? requested : 'hero'
  const select = (id) => setParams({ tab: id }, { replace: true })

  // Al abrir el Editor se sincroniza el estado guardado con las fechas (vencimientos y relevos). Es una red de
  // seguridad: la tarea de pg_cron y las visitas ya lo hacen, y lo que ve el público no depende de esto.
  const [syncKey, setSyncKey] = useState(0)
  useEffect(() => {
    let alive = true
    supabase.rpc('hero_rollover_now').then(({ data, error }) => {
      if (!alive || error) return
      if (Number(data) > 0) {
        invalidateHeroCache()
        setSyncKey((k) => k + 1) // vuelve a cargar las listas con el estado actualizado
      }
    })
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="max-w-4xl">
      <h1 className="mb-1 font-display text-2xl font-bold">Editor Hero</h1>
      <p className="mb-6 text-sm text-ink/60">
        Contenido visual de la tienda: Hero de cada página y slides del banner de inicio, con imagen, GIF o vídeo, textos, botones y estados de publicación.
      </p>

      <HeroTabs tabs={TABS} active={active} onChange={select} label="Secciones del Editor Hero" />

      <div role="tabpanel" id={`hero-panel-${active}`} aria-labelledby={`hero-tab-${active}`}>
        {active === 'hero' && <BannerSection key={`hero-${syncKey}`} kind="hero" />}
        {active === 'banner' && <BannerSection key={`banner-${syncKey}`} kind="banner" />}
        {active === 'tipografias' && <FontsSection />}
        {active === 'historial' && <HistorySection />}
        {active === 'plantillas' && <TemplatesSection onCreated={(kind) => select(kind === 'hero' ? 'hero' : 'banner')} />}
      </div>
    </div>
  )
}
