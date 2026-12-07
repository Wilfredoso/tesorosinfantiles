import React, { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import usePrefersReducedMotion from '../../hooks/usePrefersReducedMotion.js'
import { useStillFrame } from '../../hooks/useStillFrame.js'
import { getMediaKind } from '../../lib/media.js'

const mimeFromUrl = (url) => (/\.mov($|\?)/i.test(url) ? 'video/quicktime' : 'video/mp4')

// Capa de medio de un slide: imagen, GIF o vídeo. Siempre DETRÁS del texto y SOBRE el color de fondo
// (el color solo se ve mientras carga o si el medio falla). `active`: en un carrusel, solo el slide
// visible reproduce su vídeo. El vídeo también se pausa fuera de la pantalla.
export default function SlideMedia({ slide, active = true, priority = false, overlay = null, focal = '50% 50%' }) {
  const kind = getMediaKind(slide)
  const reduced = usePrefersReducedMotion()
  const [failed, setFailed] = useState(false)
  const [manual, setManual] = useState(null) // null = automático | 'play' | 'pause' (decisión del visitante)
  const [inView, setInView] = useState(true)
  const videoRef = useRef(null)
  const wrapRef = useRef(null)

  const videoUrl = slide?.video_url?.trim()
  const imageUrl = slide?.image_url?.trim()
  const still = useStillFrame(imageUrl, kind === 'gif' && reduced)

  useEffect(() => setFailed(false), [videoUrl, imageUrl])

  // Solo reproducir lo que se ve
  useEffect(() => {
    const el = wrapRef.current
    if (kind !== 'video' || !el || typeof IntersectionObserver === 'undefined') return undefined
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.25 })
    io.observe(el)
    return () => io.disconnect()
  }, [kind])

  const shouldPlay = active && inView && (manual ? manual === 'play' : !reduced)

  useEffect(() => {
    const v = videoRef.current
    if (!v || kind !== 'video' || failed) return
    if (shouldPlay) {
      const p = v.play?.()
      if (p && typeof p.catch === 'function') p.catch(() => {}) // autoplay bloqueado: queda la portada
    } else {
      v.pause?.()
    }
  }, [shouldPlay, kind, failed])

  if (kind === 'none') return null

  const asImage = (src) => (
    <img
      src={src}
      alt=""
      decoding="async"
      loading={priority ? 'eager' : 'lazy'}
      className="absolute inset-0 h-full w-full object-cover"
      style={{ objectPosition: focal }}
    />
  )

  let content = null
  if (kind === 'video' && !failed) {
    content = (
      <video
        ref={videoRef}
        muted
        loop
        playsInline
        preload="metadata"
        poster={imageUrl || undefined}
        aria-hidden="true"
        onError={() => setFailed(true)}
        className="absolute inset-0 h-full w-full object-cover"
        style={{ objectPosition: focal }}
      >
        <source src={videoUrl} type={mimeFromUrl(videoUrl)} onError={() => setFailed(true)} />
      </video>
    )
  } else if (kind === 'video' && imageUrl) {
    content = asImage(imageUrl) // el vídeo falló: se muestra la portada
  } else if (kind === 'gif') {
    content = asImage(reduced && still ? still : imageUrl)
  } else if (kind === 'image') {
    content = asImage(imageUrl)
  }

  const playing = kind === 'video' && !failed && shouldPlay

  return (
    <div ref={wrapRef} className="absolute inset-0" data-media-kind={kind} data-media-failed={failed || undefined}>
      {content}
      {content && overlay && <div className="absolute inset-0" style={overlay} data-overlay />}
      {kind === 'video' && !failed && (
        <button
          type="button"
          onClick={() => setManual(playing ? 'pause' : 'play')}
          aria-label={playing ? 'Pausar vídeo' : 'Reproducir vídeo'}
          className="pointer-events-auto absolute left-3 top-3 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-ink/55 text-white backdrop-blur-sm hover:bg-ink/75 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-white"
        >
          {playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
        </button>
      )}
    </div>
  )
}
