import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { isSlideValid } from './useBannerSlides.js'

// Lectura PÚBLICA de banner/Hero. Siempre pasa por la función del servidor get_public_hero_slides():
// ella decide con la hora del SERVIDOR qué se ve (activo + publicado + fecha cumplida + categoría
// activa). Así un administrador con sesión abierta ve lo mismo que un visitante.
//
// Caché en memoria 60 s por (tipo, página), renovación al volver a la pestaña y cada 3 minutos
// (para que lo programado aparezca sin recargar). Se invalida al guardar desde administración.
const TTL_MS = 60_000
const REFRESH_MS = 3 * 60_000
const cache = new Map() // `${kind}:${page}` -> { at, data }
const inflight = new Map()

export function invalidateHeroCache() {
  cache.clear()
  inflight.clear()
}

const keyOf = (kind, page) => `${kind}:${page}`
const fresh = (key) => {
  const hit = cache.get(key)
  return hit && Date.now() - hit.at < TTL_MS ? hit : null
}

async function fetchHeroSlides(kind, page, { force = false } = {}) {
  const key = keyOf(kind, page)
  if (!force && fresh(key)) return { data: cache.get(key).data }
  if (!inflight.has(key)) {
    inflight.set(
      key,
      supabase
        .rpc('get_public_hero_slides', { p_kind: kind, p_page: page })
        .then(({ data, error }) => {
          if (!error) cache.set(key, { at: Date.now(), data: data || [] })
          return { data: data || [], error }
        })
        .finally(() => inflight.delete(key))
    )
  }
  return inflight.get(key)
}

export function useHeroSlides({ kind, page }) {
  const key = keyOf(kind, page)
  const initial = page ? fresh(key) : null
  const [slides, setSlides] = useState(initial ? initial.data.filter(isSlideValid) : [])
  const [loading, setLoading] = useState(Boolean(page) && !initial)
  const [error, setError] = useState(null)

  const load = useCallback(
    async ({ silent = false, force = false } = {}) => {
      if (!page) return
      // Con caché fresca se usa al instante: nada de parpadeo en blanco al volver a una página
      const hit = !force && fresh(key)
      if (hit) {
        setError(null)
        setSlides(hit.data.filter(isSlideValid))
        setLoading(false)
        return
      }
      if (!silent) setLoading(true)
      const { data, error: err } = await fetchHeroSlides(kind, page, { force })
      if (err) {
        console.error('No se pudo cargar el Hero/banner:', err)
        setError(err)
        if (!silent) setSlides([])
      } else {
        setError(null)
        setSlides((data || []).filter(isSlideValid))
      }
      if (!silent) setLoading(false)
    },
    [kind, page, key]
  )

  useEffect(() => {
    setSlides(page && fresh(key) ? fresh(key).data.filter(isSlideValid) : [])
    load()
  }, [key, page, load])

  // Lo programado o recién publicado aparece sin recargar la página
  useEffect(() => {
    if (!page) return undefined
    const timer = setInterval(() => load({ silent: true, force: true }), REFRESH_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !fresh(key)) load({ silent: true, force: true })
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [key, page, load])

  return { slides, loading, error, refetch: () => load({ force: true }) }
}
