import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { fontKey } from '../lib/fonts.js'

// Tipos de letra de Google Fonts añadidos desde el editor (tabla site_fonts, migración 012).
// Público: solo las ACTIVAS (se filtra también aquí, porque un admin con sesión ve todas por RLS).
// La hoja de estilos de una fuente se inyecta SOLO cuando un slide visible la usa.
const TTL_MS = 5 * 60_000
let cache = null // { at, data }
let inflight = null

export function invalidateFontsCache() {
  cache = null
  inflight = null
}

async function fetchActiveFonts() {
  if (cache && Date.now() - cache.at < TTL_MS) return { data: cache.data }
  if (!inflight) {
    inflight = supabase
      .from('site_fonts')
      .select('*')
      .eq('is_active', true)
      .then(({ data, error }) => {
        if (!error) cache = { at: Date.now(), data: data || [] }
        return { data: data || [], error }
      })
      .finally(() => {
        inflight = null
      })
  }
  return inflight
}

// Añade <link rel="stylesheet"> una sola vez por fuente. La URL ya fue validada al guardar
// (solo https://fonts.googleapis.com/css2?…), en la base de datos y al reconstruirla en el editor.
export function ensureFontLoaded(font) {
  if (typeof document === 'undefined' || !font?.css_url || !/^https:\/\/fonts\.googleapis\.com\/css2\?/.test(font.css_url)) return
  if (document.head.querySelector(`link[data-site-font="${font.slug}"]`)) return
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = font.css_url
  link.setAttribute('data-site-font', font.slug)
  document.head.appendChild(link)
}

// keys: ['f:bebas-neue', …]. Sin claves no hace ninguna consulta. Devuelve Map clave -> fuente.
export function useSiteFonts(keys = []) {
  const wanted = useMemo(() => [...new Set(keys.filter((k) => typeof k === 'string' && k.startsWith('f:')))].sort(), [keys.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  const [fonts, setFonts] = useState(() => (cache ? cache.data : []))

  useEffect(() => {
    if (!wanted.length) return undefined
    let alive = true
    fetchActiveFonts().then(({ data, error }) => {
      if (alive && !error) setFonts(data)
    })
    return () => {
      alive = false
    }
  }, [wanted])

  const map = useMemo(() => {
    const m = new Map()
    for (const f of fonts) if (wanted.includes(fontKey(f.slug))) m.set(fontKey(f.slug), f)
    return m
  }, [fonts, wanted])

  useEffect(() => {
    map.forEach((f) => ensureFontLoaded(f))
  }, [map])

  return map
}

// Administración: todas las fuentes (activas e inactivas)
export function useAdminFonts() {
  const [fonts, setFonts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error: err } = await supabase.from('site_fonts').select('*').order('created_at', { ascending: true })
    if (err) {
      console.error(err)
      setError(err)
      setFonts([])
    } else {
      setError(null)
      setFonts(data || [])
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // Para ver la fuente en la lista y en el editor
  useEffect(() => {
    fonts.filter((f) => f.is_active).forEach(ensureFontLoaded)
  }, [fonts])

  return { fonts, loading, error, refetch: load }
}
