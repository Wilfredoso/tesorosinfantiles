import React, { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { useRotation } from '../../hooks/useRotation.js'
import useInteractionPause from '../../hooks/useInteractionPause.js'
import usePrefersReducedMotion from '../../hooks/usePrefersReducedMotion.js'
import BannerSlideView from '../UI/BannerSlideView.jsx'
import { isFullBleed, normalizeSize } from '../../lib/heroDesign.js'

const INTERVAL_MS = 6000
// V5-4: con el cursor quieto encima del Hero durante 15 s, la rotación automática se reanuda
export const IDLE_RESUME_MS = 15000
const SWIPE_PX = 50

// Marco (ancho) del Hero. container = el ancho del sitio de siempre; el resto sale del contenedor.
function frameFor(spec) {
  const width = spec?.width || 'container'
  if (width === 'container') return { className: 'container-page py-4', style: undefined }
  if (width === 'full') return { className: 'w-full', style: undefined }
  return { className: 'mx-auto w-full', style: { maxWidth: width === 'wide1600' ? 1600 : 1920 } }
}

const ctrl =
  'flex h-10 w-10 items-center justify-center rounded-full bg-ink/45 text-white backdrop-blur-sm transition hover:bg-ink/65 ' +
  'focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-white'

// Carrusel de slides compartido por el Banner de Inicio y por el Hero de cada página.
//  - 0 slides: no renderiza nada ni reserva espacio.
//  - 1 slide: estático, sin controles.
//  - varios: carrusel automático con fundido; pausa al pasar el mouse/enfocar, botón de
//    pausa, flechas, puntos, deslizar en pantallas táctiles. Con el cursor quieto 15 s encima,
//    la rotación se reanuda (V5-4); al moverlo de nuevo vuelve a pausarse. Con "Reducir movimiento":
//    sin avance automático ni transiciones (solo navegación manual).
export default function SlideCarousel({ slides, label = 'Promociones destacadas', singleLabel = 'Promoción destacada', testId = 'banner-carousel' }) {
  const reduced = usePrefersReducedMotion()
  const [userPaused, setUserPaused] = useState(false)
  const { interacting, handlers } = useInteractionPause({ idleResumeMs: IDLE_RESUME_MS })
  const touchStartX = useRef(null)

  const multiple = slides.length > 1
  const autoplaying = multiple && !reduced && !userPaused && !interacting
  const { index, goTo, next, prev } = useRotation({
    count: slides.length,
    intervalMs: INTERVAL_MS,
    enabled: autoplaying,
  })

  if (slides.length === 0) return null

  // Un Hero puede tener su propio tamaño (ancho completo, pantalla completa…); el banner conserva 8:3.
  // En un carrusel todos miden igual: manda el tamaño del PRIMER Hero.
  const spec = slides[0].kind === 'hero' ? normalizeSize(slides[0].design?.size) : null
  const frame = frameFor(spec)

  if (!multiple) {
    return (
      <section className={frame.className} style={frame.style} aria-label={singleLabel}>
        <BannerSlideView slide={slides[0]} sizeSpec={spec} priority />
      </section>
    )
  }

  const onTouchEnd = (e) => {
    if (touchStartX.current === null) return
    const delta = e.changedTouches[0].clientX - touchStartX.current
    touchStartX.current = null
    if (Math.abs(delta) >= SWIPE_PX) (delta < 0 ? next : prev)()
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      next()
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      prev()
    }
  }

  return (
    <section className={frame.className} style={frame.style}>
      <div
        role="region"
        aria-roledescription="carrusel"
        aria-label={label}
        data-testid={testId}
        className={`relative ${spec && isFullBleed(spec) ? 'rounded-none' : 'rounded-3xl'} focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-coral-500`}
        tabIndex={0}
        {...handlers}
        onTouchStart={(e) => (touchStartX.current = e.touches[0].clientX)}
        onTouchEnd={onTouchEnd}
        onKeyDown={onKeyDown}
      >
        <div className="grid" aria-live={autoplaying ? 'off' : 'polite'}>
          {slides.map((slide, i) => (
            <div
              key={slide.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} de ${slides.length}`}
              aria-hidden={i === index ? undefined : true}
              // inert: un slide oculto no recibe clics ni foco (sus botones llevan pointer-events-auto)
              inert={i === index ? undefined : ''}
              data-active={i === index}
              className={`col-start-1 row-start-1 transition-opacity duration-700 motion-reduce:transition-none ${
                i === index ? 'opacity-100' : 'pointer-events-none opacity-0'
              }`}
            >
              <BannerSlideView slide={slide} sizeSpec={spec} className="h-full" carousel active={i === index} priority={i === 0} />
            </div>
          ))}
        </div>

        <button type="button" onClick={prev} aria-label="Slide anterior" className={`${ctrl} absolute left-3 top-1/2 z-20 -translate-y-1/2`}>
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <button type="button" onClick={next} aria-label="Slide siguiente" className={`${ctrl} absolute right-3 top-1/2 z-20 -translate-y-1/2`}>
          <ChevronRight size={20} aria-hidden="true" />
        </button>

        <div className="absolute right-3 top-3 z-20 flex items-center gap-1 rounded-full bg-ink/45 px-1.5 py-0.5 backdrop-blur-sm">
          {!reduced && (
            <button
              type="button"
              onClick={() => setUserPaused((p) => !p)}
              aria-label={userPaused ? 'Reanudar carrusel' : 'Pausar carrusel'}
              className="flex h-8 w-8 items-center justify-center rounded-full text-white hover:bg-white/20 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-white"
            >
              {userPaused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
            </button>
          )}
          {slides.map((slide, i) => (
            <button
              key={slide.id}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Ir al slide ${i + 1} de ${slides.length}`}
              aria-current={i === index ? 'true' : undefined}
              className="flex h-8 w-6 items-center justify-center focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-white"
            >
              <span className={`h-2.5 rounded-full transition-all motion-reduce:transition-none ${i === index ? 'w-5 bg-white' : 'w-2.5 bg-white/50'}`} />
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
