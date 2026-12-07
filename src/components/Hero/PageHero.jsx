import React from 'react'
import { useHeroSlides } from '../../hooks/useHeroSlides.js'
import SlideCarousel from './SlideCarousel.jsx'

// Hero de una página (Inicio, Promociones y Ofertas o una categoría). Lee del servidor solo lo
// Publicado + activo + con su fecha cumplida + categoría activa (ver useHeroSlides).
//  - Hay Hero(s): se muestran (varios = carrusel).
//  - No hay (o falló la carga): se muestra `fallback`, y la página sigue funcionando igual.
//  - Mientras carga: `loadingPlaceholder` (por defecto nada).
//  - srHeading: <h1> solo para lectores de pantalla cuando se muestra un Hero (no el respaldo).
export default function PageHero({ pageKey, fallback = null, loadingPlaceholder = null, label = 'Hero de la página', srHeading = null }) {
  const { slides, loading } = useHeroSlides({ kind: 'hero', page: pageKey })
  if (!pageKey) return null
  if (loading) return loadingPlaceholder
  if (slides.length === 0) return fallback
  return (
    <>
      {/* El Hero personalizado reemplaza al respaldo, que traía el <h1> de la página */}
      {srHeading && <h1 className="sr-only">{srHeading}</h1>}
      <SlideCarousel slides={slides} label={label} singleLabel={label} testId="hero-carousel" />
    </>
  )
}
