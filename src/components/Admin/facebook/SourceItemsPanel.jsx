import React, { useCallback, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Search, RefreshCw, Play, CircleStop, ExternalLink, ImageOff, ChevronDown, AlertTriangle, Images, Loader2 } from 'lucide-react'
import Spinner from '../../UI/Spinner.jsx'
import { metaFetch } from '../../../lib/metaApi.js'
import { latestRun, listSourceItems, runFetchLoop, ITEM_FILTERS, SOURCE_TEXT } from '../../../lib/metaSources.js'
import { CALL_ERRORS, fmt } from './ConnectionPanel.jsx'

// V7-M2 — Pestañas «Publicaciones» y «Catálogo»: leer de Facebook por lotes (se puede detener y continuar)
// y revisar lo leído con filtros y paginación. No crea ni modifica productos de la tienda.

const FETCH_ERRORS = {
  ...CALL_ERRORS,
  not_connected: 'Primero conecta la página en la pestaña Conexión.',
  reconnect: 'Facebook pide volver a conectar la página (pestaña Conexión).',
  missing_scope: 'Falta el permiso «Leer publicaciones y fotos»: vuelve a conectar aceptándolo.',
  catalog_not_configured: 'Falta configurar META_CATALOG_ID en Netlify.',
  config_missing: 'Faltan variables de configuración en Netlify.',
}

const STATUS_TEXT = {
  running: 'En curso',
  done: 'Completa',
  partial: 'Detenida',
  error: 'Con error',
}

function RunSummary({ run, text }) {
  if (!run) return <p className="text-sm text-ink/60">Todavía no se leyeron {text.many}.</p>
  return (
    <div className="space-y-1 text-sm" data-testid="fb-run-summary">
      <p>
        <span className="font-semibold">Última lectura:</span> {fmt(run.startedAt)}
        {run.startedBy ? ` · ${run.startedBy}` : ''} ·{' '}
        <span className={run.status === 'error' ? 'font-semibold text-coral-700' : run.status === 'done' ? 'text-[#2B7A5C]' : ''}>{STATUS_TEXT[run.status]}</span>
      </p>
      <p className="text-ink/70">
        Leídas: {run.fetched} · Nuevas: <strong>{run.created}</strong> · Modificadas: <strong>{run.updated}</strong> · Sin cambios: {run.unchanged}
        {run.status === 'done' ? (
          <>
            {' '}
            · Ya no están en Facebook: <strong>{run.missing}</strong>
          </>
        ) : null}
      </p>
      {run.error && (
        <p role="alert" className="flex gap-2 rounded-2xl bg-coral-100/60 p-3 text-coral-700">
          <AlertTriangle size={18} className="shrink-0" aria-hidden="true" /> {run.error}
        </p>
      )}
    </div>
  )
}

function Thumb({ media }) {
  const [broken, setBroken] = useState(false)
  const first = media?.find((m) => m.src)
  if (!first || broken)
    return (
      <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-ink/5 text-ink/30" aria-hidden="true">
        <ImageOff size={22} />
      </div>
    )
  return <img src={first.src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="h-20 w-20 shrink-0 rounded-2xl bg-ink/5 object-cover" />
}

function ItemRow({ item, source, since }) {
  const [open, setOpen] = useState(false)
  const photos = (item.media || []).filter((m) => m.type === 'photo')
  const others = (item.media || []).length - photos.length
  const isNew = since && item.first_seen >= since
  const isChanged = since && !isNew && item.last_changed >= since
  const text = item.message?.trim()
  return (
    <li className="card p-4" data-testid="fb-item">
      <div className="flex gap-4">
        <Thumb media={item.media} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {source === 'post' && <span className="text-ink/55">{fmt(item.created_time)}</span>}
            {source === 'catalog' && item.extra?.price && <span className="font-bold text-coral-700">{item.extra.price}</span>}
            {source === 'catalog' && item.extra?.availability && <span className="text-ink/55">{item.extra.availability}</span>}
            {item.status === 'missing' && <span className="rounded-full bg-ink/10 px-2 py-0.5 font-semibold text-ink/70">Ya no está en Facebook</span>}
            {isNew && <span className="rounded-full bg-mint-100 px-2 py-0.5 font-semibold text-[#2B7A5C]">Nueva</span>}
            {isChanged && <span className="rounded-full bg-sun-100 px-2 py-0.5 font-semibold text-ink">Modificada</span>}
            <span className="inline-flex items-center gap-1 text-ink/55">
              <Images size={13} aria-hidden="true" /> {photos.length} foto{photos.length === 1 ? '' : 's'}
              {others ? ` · ${others} vídeo/otro` : ''}
            </span>
          </div>
          <p className={`whitespace-pre-line break-words text-sm ${open ? '' : 'line-clamp-3'} ${text ? 'text-ink/85' : 'italic text-ink/45'}`}>
            {text || 'Publicación sin texto'}
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="inline-flex items-center gap-1 font-semibold text-coral-700 hover:underline">
              <ChevronDown size={16} className={`transition ${open ? 'rotate-180' : ''}`} aria-hidden="true" /> {open ? 'Ver menos' : 'Ver todo'}
            </button>
            {item.permalink && (
              <a href={item.permalink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-ink/60 hover:text-ink">
                <ExternalLink size={14} aria-hidden="true" /> Ver en Facebook
              </a>
            )}
          </div>
        </div>
      </div>
      {open && (
        <div className="mt-4 space-y-3 border-t border-ink/10 pt-4 text-sm">
          {source === 'catalog' && item.extra?.description && <p className="whitespace-pre-line text-ink/70">{item.extra.description}</p>}
          {item.media?.length > 0 && (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7" aria-label="Fotos de la publicación">
              {item.media.map((m, i) => (
                <li key={`${m.id || m.src}-${i}`} className="space-y-1">
                  {m.src ? (
                    <img src={m.src} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full rounded-xl bg-ink/5 object-cover" />
                  ) : (
                    <div className="aspect-square w-full rounded-xl bg-ink/5" />
                  )}
                  <p className="truncate text-[11px] text-ink/50">
                    {m.type === 'photo' ? 'Foto' : m.type === 'video' ? 'Vídeo' : 'Otro'}
                    {m.width ? ` · ${m.width}×${m.height}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-ink/45">
            ID en Meta: {item.external_id}
            {item.extra?.retailer_id ? ` · retailer_id: ${item.extra.retailer_id}` : ''}
          </p>
        </div>
      )}
    </li>
  )
}

export default function SourceItemsPanel({ source, status, connected }) {
  const text = SOURCE_TEXT[source]
  const [run, setRun] = useState(undefined) // undefined = cargando
  const [fetching, setFetching] = useState(false)
  const [progress, setProgress] = useState(null)
  const stopRef = useRef(false)
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [list, setList] = useState(null)
  const [listError, setListError] = useState(null)

  const catalogMissing = source === 'catalog' && !status.catalogConfigured
  const since = run?.startedAt || null

  const loadRun = useCallback(async () => {
    try {
      setRun(await latestRun(source))
    } catch (e) {
      console.error(e)
      setRun(null)
    }
  }, [source])

  const loadList = useCallback(async () => {
    setListError(null)
    try {
      setList(await listSourceItems({ source, filter, q: query, page, since }))
    } catch (e) {
      console.error(e)
      setListError(e?.code === '42P01' || /meta_source_items/.test(e?.message || '') ? 'Falta ejecutar la migración 021_v7_meta_sources.sql en Supabase.' : 'No se pudo cargar la lista.')
    }
  }, [source, filter, query, page, since])

  useEffect(() => {
    loadRun()
  }, [loadRun])

  useEffect(() => {
    if (run !== undefined) loadList()
  }, [loadList, run])

  // Búsqueda con espera corta (no consulta en cada tecla)
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(q)
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  const startFetch = async (resume = false) => {
    stopRef.current = false
    setFetching(true)
    setProgress({ fetched: resume ? run?.fetched || 0 : 0 })
    try {
      const final = await runFetchLoop({
        source,
        resumeRunId: resume ? run.id : null,
        call: metaFetch,
        onProgress: (r) => setProgress(r),
        shouldStop: () => stopRef.current,
      })
      if (final.status === 'done') toast.success(`Lectura completa. Leídas: ${final.fetched} · Nuevas: ${final.created} · Modificadas: ${final.updated}`)
      else if (final.status === 'partial') toast(final.error || 'Lectura detenida.', { icon: '⏸️' })
      else if (final.status === 'error') toast.error(final.error || 'La lectura terminó con error.')
    } catch (e) {
      toast.error(FETCH_ERRORS[e.code] || e.message || 'No se pudo leer de Facebook')
    } finally {
      setFetching(false)
      setProgress(null)
      setPage(1)
      await loadRun()
    }
  }

  const canResume = run && run.hasMore && (run.status === 'partial' || run.status === 'running')
  const disabledReason = !connected ? 'Primero conecta la página en la pestaña Conexión.' : null

  return (
    <div className="space-y-6" data-testid={`fb-source-${source}`}>
      <section className="card space-y-4 p-5 sm:p-6" aria-labelledby={`fb-read-${source}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id={`fb-read-${source}`} className="font-display text-lg font-semibold">
              {source === 'post' ? 'Leer publicaciones de la página' : 'Leer el catálogo de Meta (secundario)'}
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-ink/60">
              {source === 'post'
                ? 'Trae todas las publicaciones de «Tesoros infantiles Abby» con su texto y sus fotos. Puedes repetirlo cuando quieras: solo se marcan las nuevas y las modificadas.'
                : 'Trae los productos del catálogo que Meta creó automáticamente. Mezcla productos de la tienda con otros (por ejemplo ropa): se filtrarán en la revisión.'}
            </p>
          </div>
        </div>

        {catalogMissing ? (
          <p className="rounded-2xl bg-ink/5 p-4 text-sm" data-testid="fb-catalog-missing">
            Para leer el catálogo agrega en Netlify la variable <code className="rounded bg-white px-1.5">META_CATALOG_ID</code> con el valor{' '}
            <code className="rounded bg-white px-1.5">506616323120998</code> y vuelve a desplegar. Es opcional: las publicaciones son la fuente
            principal.
          </p>
        ) : (
          <>
            {run === undefined ? <Spinner label="Cargando…" /> : <RunSummary run={run} text={text} />}
            {fetching && progress && (
              <p className="flex items-center gap-2 rounded-2xl bg-mint-100/60 p-3 text-sm" role="status" data-testid="fb-progress">
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                Leyendo {text.many}… {progress.fetched ?? 0} hasta ahora{progress.pagesRead ? ` (${progress.pagesRead} páginas de Meta)` : ''}
              </p>
            )}
            {disabledReason && <p className="text-sm font-semibold text-coral-700">{disabledReason}</p>}
            <div className="flex flex-wrap gap-3">
              {!fetching && (
                <button type="button" className="btn-primary" disabled={!connected} onClick={() => startFetch(false)} data-testid="fb-fetch-start">
                  <RefreshCw size={16} aria-hidden="true" /> {text.action}
                </button>
              )}
              {!fetching && canResume && (
                <button type="button" className="btn-secondary" disabled={!connected} onClick={() => startFetch(true)} data-testid="fb-fetch-resume">
                  <Play size={16} aria-hidden="true" /> Continuar lectura
                </button>
              )}
              {fetching && (
                <button type="button" className="btn-secondary" onClick={() => (stopRef.current = true)} data-testid="fb-fetch-stop">
                  <CircleStop size={16} aria-hidden="true" /> Detener
                </button>
              )}
            </div>
          </>
        )}
      </section>

      {!catalogMissing && (
        <section aria-labelledby={`fb-list-${source}`} className="space-y-4">
          <h2 id={`fb-list-${source}`} className="sr-only">
            {text.title} leídas
          </h2>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="relative flex-1">
              <span className="sr-only">Buscar en {text.many}</span>
              <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/40" aria-hidden="true" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Buscar en ${text.many}…`} className="input-field pl-10" data-testid="fb-search" />
            </label>
            <div className="flex gap-1 overflow-x-auto rounded-full bg-ink/5 p-1" role="group" aria-label="Filtrar por estado">
              {ITEM_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  onClick={() => {
                    setFilter(f.id)
                    setPage(1)
                  }}
                  className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition ${filter === f.id ? 'bg-white text-ink shadow-sm' : 'text-ink/60 hover:text-ink'}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          {(filter === 'new' || filter === 'changed') && (
            <p className="text-xs text-ink/50">«Nuevas» y «Modificadas» se refieren a la última lectura{since ? ` (${fmt(since)})` : ''}.</p>
          )}

          {listError && (
            <p role="alert" className="card p-4 text-sm text-coral-700">
              {listError}
            </p>
          )}
          {!list && !listError && <Spinner label="Cargando lista…" />}
          {list && (
            <>
              <p className="text-sm text-ink/60" data-testid="fb-count">
                {list.count} {list.count === 1 ? text.one : text.many}
              </p>
              {list.rows.length === 0 ? (
                <p className="card p-6 text-center text-sm text-ink/60">
                  {run ? `No hay ${text.many} con este filtro.` : `Pulsa «${text.action}» para traerlas desde Facebook.`}
                </p>
              ) : (
                <ul className="space-y-3">
                  {list.rows.map((it) => (
                    <ItemRow key={it.id} item={it} source={source} since={since} />
                  ))}
                </ul>
              )}
              {list.pages > 1 && (
                <nav aria-label="Paginación" className="flex items-center justify-center gap-3 pt-2">
                  <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Anterior
                  </button>
                  <span className="text-sm text-ink/60" data-testid="fb-page">
                    Página {page} de {list.pages}
                  </span>
                  <button type="button" className="btn-secondary" disabled={page >= list.pages} onClick={() => setPage((p) => p + 1)}>
                    Siguiente
                  </button>
                </nav>
              )}
            </>
          )}
        </section>
      )}
    </div>
  )
}
