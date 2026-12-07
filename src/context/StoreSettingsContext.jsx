import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { DEFAULT_SETTINGS, normalizeSettings } from '../lib/storeSettings.js'

const StoreSettingsContext = createContext(null)

// Última configuración pública conocida. Se usa al arrancar para que el PromoBar y los datos
// de la tienda aparezcan de inmediato (sin empujar la página cuando llega la respuesta de red).
// Siempre se vuelve a consultar y se sobrescribe con lo que diga Supabase.
export const SETTINGS_CACHE_KEY = 'tesoros-store-settings-v1'

function readCachedSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_CACHE_KEY)
    return raw ? normalizeSettings(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

function writeCachedSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings))
  } catch {
    /* almacenamiento no disponible: se ignora */
  }
}

// Carga UNA vez la configuración global (1 fila). Si falla, la app sigue con
// valores de respaldo (WhatsApp histórico) en lugar de romperse.
export function StoreSettingsProvider({ children }) {
  const [settings, setSettings] = useState(() => readCachedSettings() ?? DEFAULT_SETTINGS)
  const [status, setStatus] = useState('loading') // 'loading' | 'ready' | 'error'
  const [error, setError] = useState(null)
  const mounted = useRef(true)

  const refresh = useCallback(async () => {
    setStatus((s) => (s === 'ready' ? s : 'loading'))
    const { data, error: err } = await supabase
      .from('store_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle()
    if (!mounted.current) return
    if (err) {
      console.error('No se pudo cargar store_settings:', err)
      setError(err)
      setStatus('error')
      return
    }
    const next = normalizeSettings(data)
    writeCachedSettings(next)
    setError(null)
    setSettings(next)
    setStatus('ready')
  }, [])

  useEffect(() => {
    mounted.current = true
    refresh()
    return () => {
      mounted.current = false
    }
  }, [refresh])

  // Favicon dinámico: si hay uno configurado se usa en el navegador; si no, se deja
  // el favicon.svg estático de index.html (no se toca el <link> en ese caso).
  useEffect(() => {
    if (!settings.site_favicon_url) return
    let link = document.querySelector('link[rel="icon"]')
    if (!link) {
      link = document.createElement('link')
      link.rel = 'icon'
      document.head.appendChild(link)
    }
    link.href = settings.site_favicon_url
  }, [settings.site_favicon_url])

  // El admin llama a esto tras guardar para que toda la tienda se actualice sin recargar.
  const applySettings = useCallback((row) => {
    const next = normalizeSettings(row)
    writeCachedSettings(next)
    setSettings(next)
    setError(null)
    setStatus('ready')
  }, [])

  const value = useMemo(
    () => ({ settings, status, error, loading: status === 'loading', refresh, applySettings }),
    [settings, status, error, refresh, applySettings]
  )

  return <StoreSettingsContext.Provider value={value}>{children}</StoreSettingsContext.Provider>
}

export function useStoreSettings() {
  const ctx = useContext(StoreSettingsContext)
  if (!ctx) throw new Error('useStoreSettings debe usarse dentro de <StoreSettingsProvider>')
  return ctx
}
