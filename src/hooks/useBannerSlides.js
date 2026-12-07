import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { hasVisual } from '../lib/media.js'

// Un slide se dibuja si tiene un medio (imagen/GIF/vídeo), un color de fondo o, como tolerancia
// con filas anteriores a la migración 010, algún texto. Nunca se muestran slides vacíos.
export function isSlideValid(slide) {
  return Boolean(hasVisual(slide) || slide?.title?.trim() || slide?.subtitle?.trim())
}

// Regla para ACTIVAR (V4): imagen, GIF, vídeo o color de fondo. Los textos son opcionales.
// La base de datos la exige igual (banner_slides_active_has_visual, migración 010).
export function canActivateSlide(slide) {
  return hasVisual(slide)
}

// SOLO administración: lee la tabla directamente (el admin ve borradores y programados por RLS).
// El sitio público NO usa este hook: lee con useHeroSlides (función del servidor).
// kind: 'banner' | 'hero' | null (todos)
export function useBannerSlides({ onlyActive = true, kind = null } = {}) {
  const [slides, setSlides] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const fetchSlides = useCallback(async () => {
    setLoading(true)
    let query = supabase
      .from('banner_slides')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
    if (onlyActive) query = query.eq('is_active', true)
    if (kind) query = query.eq('kind', kind)
    const { data, error: err } = await query
    if (err) {
      console.error('No se pudo cargar banner_slides:', err)
      setError(err)
      setSlides([])
    } else {
      setError(null)
      setSlides(data || [])
    }
    setLoading(false)
  }, [onlyActive, kind])

  useEffect(() => {
    fetchSlides()
  }, [fetchSlides])

  return { slides, loading, error, refetch: fetchSlides }
}
