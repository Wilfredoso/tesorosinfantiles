import React, { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { X, RefreshCw, Loader2, Check } from 'lucide-react'
import { metaFetch } from '../../../lib/metaApi.js'
import { listGallery, runFetchLoop } from '../../../lib/metaSources.js'
import SafeImg from './SafeImg.jsx'
import { fmt } from './ConnectionPanel.jsx'

// V7-M5 — Galería de las fotos subidas de la página (≈724), para elegir imágenes de un producto.
// Solo MUESTRA las fotos desde Facebook: no copia nada. Al Storage se copian únicamente las que el producto
// tenga elegidas, y solo cuando se importa.
export default function GalleryPicker({ chosen, max, onToggle, onClose }) {
  const [page, setPage] = useState(1)
  const [list, setList] = useState(null)
  const [reading, setReading] = useState(null)

  const load = useCallback(async () => {
    try {
      setList(await listGallery({ page }))
    } catch (e) {
      console.error(e)
      setList({ rows: [], count: 0, pages: 1, error: /photo|source/.test(e?.message || '') ? 'Falta ejecutar la migración 024 en Supabase.' : 'No se pudo cargar la galería.' })
    }
  }, [page])
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !reading && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, reading])

  const read = async () => {
    setReading({ fetched: 0 })
    try {
      const r = await runFetchLoop({ source: 'photo', call: metaFetch, onProgress: setReading })
      toast.success(`Galería leída: ${r.fetched} fotos (${r.created} nuevas).`)
    } catch (e) {
      toast.error(e.message || 'No se pudo leer la galería')
    } finally {
      setReading(null)
      setPage(1)
      await load()
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-ink/50 p-4" data-testid="fb-gallery">
      <div role="dialog" aria-modal="true" aria-labelledby="gal-title" className="card my-8 w-full max-w-4xl">
        <div className="flex items-center justify-between gap-3 border-b border-ink/5 px-6 py-4">
          <div>
            <h2 id="gal-title" className="font-display text-lg font-bold">
              Fotos de la página
            </h2>
            <p className="text-xs text-ink/50">Elige fotos para este producto ({chosen.length}/{max}). Solo se copiarán a tu Storage las elegidas, al importar.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-ink/5">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-4 p-6">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-ink/60">{list ? `${list.count} fotos leídas` : 'Cargando…'}</span>
            <button type="button" onClick={read} disabled={!!reading} className="btn-secondary px-3 py-1.5 text-sm" data-testid="fb-gallery-read">
              {reading ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />}
              {reading ? `Leyendo… ${reading.fetched || 0}` : list?.count ? 'Volver a leer la galería' : 'Leer fotos de la página'}
            </button>
          </div>
          {list?.error && <p className="text-sm text-coral-700">{list.error}</p>}
          {list && !list.rows.length && !list.error && <p className="rounded-2xl bg-ink/5 p-4 text-sm text-ink/60">Todavía no se leyó la galería. Pulsa «Leer fotos de la página».</p>}
          {list?.rows.length > 0 && (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6" data-testid="fb-gallery-grid">
              {list.rows.map((g) => {
                const ref = `g:${g.id}`
                const pos = chosen.indexOf(ref)
                return (
                  <li key={g.id}>
                    <button type="button" onClick={() => onToggle(ref, g.media?.[0]?.src)} aria-pressed={pos >= 0} aria-label={pos >= 0 ? 'Quitar esta foto' : 'Elegir esta foto'} className={`relative block w-full overflow-hidden rounded-xl border-2 ${pos >= 0 ? 'border-coral-500' : 'border-transparent hover:border-ink/20'}`}>
                      <SafeImg src={g.media?.[0]?.src} className="aspect-square w-full" />
                      {pos >= 0 && (
                        <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-coral-500 text-white">
                          <Check size={12} aria-hidden="true" />
                        </span>
                      )}
                    </button>
                    <p className="mt-0.5 truncate text-[10px] text-ink/45">{g.created_time ? fmt(g.created_time).split(' a las')[0] : ''}</p>
                  </li>
                )
              })}
            </ul>
          )}
          {list?.pages > 1 && (
            <nav aria-label="Paginación de la galería" className="flex items-center justify-center gap-3">
              <button type="button" className="btn-secondary px-3 py-1.5 text-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Anterior
              </button>
              <span className="text-sm text-ink/60">
                Página {page} de {list.pages}
              </span>
              <button type="button" className="btn-secondary px-3 py-1.5 text-sm" disabled={page >= list.pages} onClick={() => setPage((p) => p + 1)}>
                Siguiente
              </button>
            </nav>
          )}
        </div>
        <div className="flex justify-end border-t border-ink/5 px-6 py-4">
          <button type="button" onClick={onClose} className="btn-primary" data-testid="fb-gallery-done">
            Listo
          </button>
        </div>
      </div>
    </div>
  )
}
