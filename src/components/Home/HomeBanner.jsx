import React from 'react'
import { useHeroSlides } from '../../hooks/useHeroSlides.js'
import SlideCarousel from '../Hero/SlideCarousel.jsx'

// Banner de Inicio (carrusel bajo el Hero), administrable en Editor Hero → Slides del banner.
// Cargando, con error o sin slides publicados: no renderiza nada ni reserva espacio.
export default function HomeBanner() {
  const { slides, loading } = useHeroSlides({ kind: 'banner', page: 'inicio' })
  if (loading) return null
  return <SlideCarousel slides={slides} />
}
