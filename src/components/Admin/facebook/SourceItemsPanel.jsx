import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Search, RefreshCw, Play, CircleStop, ExternalLink, ImageOff, ChevronDown, AlertTriangle, Images, Loader2, PackageSearch, Ban, Check, Wand2, CheckCircle2, ListChecks, Copy } from 'lucide-react'
import Spinner from '../../UI/Spinner.jsx'
import { metaFetch, metaCandidates, metaImport } from '../../../lib/metaApi.js'
import {
  latestRun, listSourceItems, runFetchLoop, ITEM_FILTERS, SOURCE_TEXT,
  candidatesFor, detectionStats, relevanceStats, runDetectLoop, RELEVANCE_FILTERS, DETECTED_FILTERS,
  STRUCTURE_OPTIONS, CONFIRMED_FILTERS, loadCategories, loadDuplicateIndex, duplicateInfo,
  MARKETPLACE_FILTERS, runCatalogPhotosLoop, fichaLinks, itemStoreStatus, autoPostLinks, loadRelatedLinks, loadDuplicateTargets, dupDiscardedCount,
} from '../../../lib/metaSources.js'
import { CALL_ERRORS, fmt } from './ConnectionPanel.jsx'
import CandidateList from './CandidateList.jsx'
import CatalogRulesCard from './CatalogRulesCard.jsx'
import CandidateEditor from './CandidateEditor.jsx'
import SafeImg from './SafeImg.jsx'
import GroupPicker from './GroupPicker.jsx'

// V7-M2 — Pestañas «Publicaciones» y «Catálogo»: leer de Facebook por lotes (se puede detener y continuar)
// y revisar lo leído con filtros y paginación. No crea ni modifica productos de la tienda.
// V7-M3: productos detectados por publicación, filtro del catálogo por reglas y «Mantener» / «Descartar».
// V7-M4: confirmar a mano «Varios / Un / Sin productos» por publicación y revisar cada ficha (CandidateEditor).

const FETCH_ERRORS = {
  ...CALL_ERRORS,
  not_connected: 'Primero conecta la página en la pestaña Conexión.',
  reconnect: 'Facebook pide volver a conectar la página (pestaña Conexión).',
  missing_scope: 'Falta el permiso «Leer publicaciones y fotos»: vuelve a conectar aceptándolo.',
  catalog_not_configured: 'Falta configurar META_CATALOG_ID en Netlify.',
  config_missing: 'Faltan variables de configuración en Netlify.',
}

// Disponibilidad tal como la manda Meta → español
const AVAILABILITY = { 'in stock': 'En stock', 'out of stock': 'Agotado', preorder: 'Preventa', 'available for order': 'Por pedido', discontinued: 'Descontinuado', pending: 'Pendiente' }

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
  const first = media?.find((m) => m.src)
  return <SafeImg src={first?.src} className="h-20 w-20 shrink-0 rounded-2xl" label={false} />
}

// V7-M5c (punto 4) — Enlace «Ver en Facebook» de un producto del catálogo, puesto a mano. Si ya hay uno automático
// (de la publicación con el mismo producto), solo se ofrece cambiarlo.
export function PostLink({ item, auto, onSaved }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(item.post_url || '')
  const [busy, setBusy] = useState(false)
  const save = async (url) => {
    setBusy(true)
    try {
      await metaCandidates({ action: 'post-link', itemId: item.id, url })
      toast.success(url ? 'Enlace de la publicación guardado' : 'Enlace quitado')
      setEditing(false)
      await onSaved?.()
    } catch (e) {
      toast.error(e.message || 'No se pudo guardar')
    } finally {
      setBusy(false)
    }
  }
  if (editing)
    return (
      <form
        className="mt-2 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          save(value.trim() || null)
        }}
      >
        <label className="min-w-[16rem] flex-1">
          <span className="sr-only">Enlace de la publicación en Facebook</span>
          <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://www.facebook.com/…/posts/…" className="input-field py-1.5 text-sm" data-testid="fb-post-input" />
        </label>
        <button type="submit" disabled={busy} className="btn-primary px-3 py-1.5 text-sm" data-testid="fb-post-save">
          Guardar
        </button>
        <button type="button" onClick={() => setEditing(false)} className="btn-secondary px-3 py-1.5 text-sm">
          Cancelar
        </button>
      </form>
    )
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
      {item.post_url ? (
        <>
          <span className="text-ink/55">Enlace de la publicación puesto a mano</span>
          <button type="button" onClick={() => setEditing(true)} className="text-ink/55 hover:underline">
            Cambiar
          </button>
          <button type="button" onClick={() => save(null)} disabled={busy} className="text-ink/55 hover:underline">
            Quitar
          </button>
        </>
      ) : auto ? (
        <button type="button" onClick={() => setEditing(true)} className="text-ink/55 hover:underline" title="El enlace se tomó de la publicación con el mismo producto">
          Enlace tomado de la publicación del mismo producto · Cambiar
        </button>
      ) : (
        <>
          <span className="text-ink/45">Sin enlace a la publicación</span>
          <button type="button" onClick={() => setEditing(true)} className="font-semibold text-ink/60 hover:underline" data-testid="fb-post-add">
            + Agregar enlace de la publicación
          </button>
        </>
      )}
    </div>
  )
}

// V7-M5 — Enlace de Marketplace agregado a mano (Meta no lo entrega por la API)
export function MarketplaceLink({ item, onSaved }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(item.marketplace_url || '')
  const [busy, setBusy] = useState(false)
  const save = async (url) => {
    setBusy(true)
    try {
      await metaCandidates({ action: 'marketplace', itemId: item.id, url })
      toast.success(url ? 'Enlace de Marketplace guardado' : 'Enlace quitado')
      setEditing(false)
      await onSaved?.()
    } catch (e) {
      toast.error(e.message || 'No se pudo guardar')
    } finally {
      setBusy(false)
    }
  }
  if (editing)
    return (
      <form
        className="mt-2 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          save(value.trim() || null)
        }}
      >
        <label className="min-w-[16rem] flex-1">
          <span className="sr-only">Enlace de la publicación en Marketplace</span>
          <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://www.facebook.com/marketplace/item/…" className="input-field py-1.5 text-sm" data-testid="fb-mk-input" />
        </label>
        <button type="submit" disabled={busy} className="btn-primary px-3 py-1.5 text-sm" data-testid="fb-mk-save">
          Guardar
        </button>
        <button type="button" onClick={() => setEditing(false)} className="btn-secondary px-3 py-1.5 text-sm">
          Cancelar
        </button>
      </form>
    )
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
      {item.marketplace_url ? (
        <>
          <span className="rounded-full bg-navy-500 px-2 py-0.5 font-semibold text-white" data-testid="fb-mk-badge">
            En Marketplace
          </span>
          <button type="button" onClick={() => setEditing(true)} className="text-ink/55 hover:underline">
            Cambiar enlace
          </button>
          <button type="button" onClick={() => save(null)} disabled={busy} className="text-ink/55 hover:underline">
            Quitar
          </button>
        </>
      ) : (
        <button type="button" onClick={() => setEditing(true)} className="font-semibold text-ink/60 hover:underline" data-testid="fb-mk-add">
          + Agregar enlace de Marketplace
        </button>
      )}
    </div>
  )
}

// V7-M4 — «¿Cuántos productos tiene esta publicación?» Confirmación manual que gana a la detección automática
export function StructureControl({ item, onStructure }) {
  const detected = item.candidate_count > 1 ? 'multi' : item.candidate_count === 1 ? 'single' : 'none'
  const current = item.structure_override || detected
  const confirmed = !!item.structure_override
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink/5 pt-3 text-xs" data-testid="fb-structure">
      <span className="font-semibold text-ink/60">¿Cuántos productos tiene?</span>
      <div className="flex gap-1 rounded-full bg-ink/5 p-0.5" role="group" aria-label="Productos en esta publicación">
        {STRUCTURE_OPTIONS.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={current === o.id}
            onClick={() => onStructure(item, o.id)}
            className={`rounded-full px-3 py-1 font-semibold transition ${current === o.id ? (confirmed ? 'bg-navy-500 text-white' : 'bg-white text-ink shadow-sm') : 'text-ink/55 hover:text-ink'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {confirmed ? (
        <>
          <span className="inline-flex items-center gap-1 font-semibold text-[#2B7A5C]" title={item.structure_confirmed_by ? `Confirmada por ${item.structure_confirmed_by}` : undefined}>
            <CheckCircle2 size={13} aria-hidden="true" /> Confirmada
          </span>
          <button type="button" onClick={() => onStructure(item, null)} className="text-ink/50 hover:underline">
            Volver a automático
          </button>
        </>
      ) : (
        <span className="text-ink/45">Detección automática · elige una opción para confirmarla</span>
      )}
    </div>
  )
}

// V7-M5b: también se usa en «Posibles duplicados». related = enlaces que vienen de fichas descartadas como duplicado.
export function ItemRow({ item, source, since, candidates, onOverride, onStructure, onEdit, onDiscard, onAdd, duplicates, onReload, related, dupTargets, onShowDuplicates, defaultOpen = false, dupIndex = null, onEmojis, onGroup }) {
  const [open, setOpen] = useState(defaultOpen)
  const photos = (item.media || []).filter((m) => m.type === 'photo')
  // V7-M5c: «Ver en Facebook» del catálogo = enlace a mano, o el de la publicación con el mismo producto (punto 4)
  const links = fichaLinks(item, related, source === 'catalog' ? autoPostLinks(dupIndex, candidates) : []).filter((l) => !(source === 'post' && l.href === item.permalink))
  const store = dupIndex ? itemStoreStatus(dupIndex, candidates) : null // punto 1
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
            {source === 'catalog' && item.extra?.availability && <span className="text-ink/55">{AVAILABILITY[String(item.extra.availability).toLowerCase()] || item.extra.availability}</span>}
            {item.status === 'missing' && <span className="rounded-full bg-ink/10 px-2 py-0.5 font-semibold text-ink/70">Ya no está en Facebook</span>}
            {isNew && <span className="rounded-full bg-mint-100 px-2 py-0.5 font-semibold text-[#2B7A5C]">Nueva</span>}
            {isChanged && <span className="rounded-full bg-sun-100 px-2 py-0.5 font-semibold text-ink">Modificada</span>}
            {source === 'post' && item.candidate_count != null && (
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${item.candidate_count > 1 ? 'bg-navy-500 text-white' : item.candidate_count === 1 ? 'bg-ink/10 text-ink/80' : 'bg-ink/5 text-ink/50'}`} data-testid="fb-item-count">
                <PackageSearch size={12} aria-hidden="true" />
                {item.candidate_count === 0 ? 'Sin productos' : item.candidate_count === 1 ? '1 producto' : `${item.candidate_count} productos`}
              </span>
            )}
            {store && (
              <span
                className={`rounded-full px-2 py-0.5 font-bold ${store.inStore === store.total ? 'bg-mint-100 text-[#2B7A5C]' : store.inStore ? 'bg-sun-100 text-ink' : 'bg-ink/5 text-ink/60'}`}
                title={store.imported < store.inStore ? 'Hay en la tienda un producto con el mismo nombre' : undefined}
                data-testid="fb-item-store"
              >
                {store.inStore === 0
                  ? 'No existe en la tienda'
                  : store.total === 1 || store.inStore === store.total
                    ? `Ya existe en la tienda${store.imported < store.inStore ? ' (mismo nombre)' : ''}`
                    : `${store.inStore} de ${store.total} ya existen en la tienda`}
              </span>
            )}
            {item.dup_discarded_count > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-ink/10 px-2 py-0.5 font-semibold text-ink/70" data-testid="fb-item-dupcount">
                <Copy size={12} aria-hidden="true" /> {item.dup_discarded_count} descartado{item.dup_discarded_count === 1 ? '' : 's'} por duplicado
              </span>
            )}
            {source === 'catalog' && item.relevance_reason && (
              <span className={`rounded-full px-2 py-0.5 ${item.relevance === 'relevant' ? 'bg-mint-100 text-[#2B7A5C]' : item.relevance === 'excluded' ? 'bg-coral-100 text-coral-700' : 'bg-sun-100 text-ink'}`} data-testid="fb-item-reason">
                {item.relevance_reason}
              </span>
            )}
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
            {source === 'catalog' && onOverride && (
              <>
                {item.relevance !== 'relevant' && (
                  <button type="button" onClick={() => onOverride(item, 'keep')} className="inline-flex items-center gap-1 font-semibold text-[#2B7A5C] hover:underline" data-testid="fb-keep">
                    <Check size={14} aria-hidden="true" /> Mantener
                  </button>
                )}
                {item.relevance !== 'excluded' && (
                  <button type="button" onClick={() => onOverride(item, 'discard')} className="inline-flex items-center gap-1 font-semibold text-coral-700 hover:underline" data-testid="fb-discard">
                    <Ban size={14} aria-hidden="true" /> Descartar
                  </button>
                )}
                {item.relevance_override && (
                  <button type="button" onClick={() => onOverride(item, null)} className="text-ink/55 hover:underline">
                    Volver a las reglas
                  </button>
                )}
              </>
            )}
            {source === 'post' && item.permalink && (
              <a href={item.permalink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-ink/60 hover:text-ink">
                <ExternalLink size={14} aria-hidden="true" /> Ver en Facebook
              </a>
            )}
            {links.map((l) => (
                <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-ink/60 hover:text-ink" data-testid="fb-catalog-link">
                  <ExternalLink size={14} aria-hidden="true" /> {l.label}
                </a>
              ))}
          </div>
        </div>
      </div>
      {onReload && source === 'catalog' && <PostLink item={item} auto={links.some((l) => l.label.startsWith('Ver en Facebook'))} onSaved={onReload} />}
      {onReload && <MarketplaceLink item={item} onSaved={onReload} />}
      {source === 'post' && onStructure && item.candidate_count != null && (
        <StructureControl item={item} onStructure={onStructure} />
      )}
      {open && (
        <div className="mt-4 space-y-3 border-t border-ink/10 pt-4 text-sm">
          {source === 'catalog' && item.extra?.description && <p className="whitespace-pre-line text-ink/70">{item.extra.description}</p>}
          {item.media?.length > 0 && (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7" aria-label="Fotos de la publicación">
              {item.media.map((m, i) => (
                <li key={`${m.id || m.src}-${i}`} className="space-y-1">
                  <SafeImg src={m.src} className="aspect-square w-full rounded-xl" />
                  <p className="truncate text-[11px] text-ink/50">
                    {m.type === 'photo' ? 'Foto' : m.type === 'video' ? 'Vídeo' : 'Otro'}
                    {m.external ? ' · otro sitio (no se importa)' : ''}
                    {m.width ? ` · ${m.width}×${m.height}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {(source === 'post' || item.relevance === 'relevant') && (
            <CandidateList
              candidates={candidates}
              media={item.media}
              onEdit={onEdit ? (c) => onEdit(c, item) : null}
              onDiscard={onDiscard}
              onAdd={onAdd && source === 'post' ? () => onAdd(item) : null}
              duplicates={duplicates}
              dupTargets={dupTargets}
              onShowDuplicates={onShowDuplicates}
              onEmojis={onEmojis}
              onGroup={onGroup}
              unassigned={(item.media || []).filter((m) => m.type === 'photo' && m.id && !(candidates || []).some((c) => c.photo_ids?.includes(m.id))).map((m) => m.id)}
            />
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
  const isCatalog = source === 'catalog'
  const [run, setRun] = useState(undefined) // undefined = cargando
  const [fetching, setFetching] = useState(false)
  const [progress, setProgress] = useState(null)
  const [detecting, setDetecting] = useState(null) // { items } mientras detecta
  const stopRef = useRef(false)
  const [filter, setFilter] = useState('all')
  const [relevance, setRelevance] = useState('relevant')
  const [detected, setDetected] = useState('any')
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [list, setList] = useState(null)
  const [cands, setCands] = useState(new Map())
  const [listError, setListError] = useState(null)
  const [stats, setStats] = useState(null)
  const [relStats, setRelStats] = useState(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [confirmed, setConfirmed] = useState('all')
  const [categories, setCategories] = useState([])
  const [editing, setEditing] = useState(null) // { candidate, item }
  const [dupIndex, setDupIndex] = useState(null)
  const [marketplace, setMarketplace] = useState('all') // V7-M5
  const [photosRun, setPhotosRun] = useState(null) // { running, ...totales }
  const [dup, setDup] = useState('all') // V7-M5b: 'discarded' = «Descartados por duplicado»
  const [dupCount, setDupCount] = useState(0)
  const [related, setRelated] = useState(new Map())
  const [dupTargets, setDupTargets] = useState(new Map())
  const [grouping, setGrouping] = useState(null) // V7-M5e: ficha para «Agrupar a duplicados»
  const navigate = useNavigate()

  const catalogMissing = isCatalog && !status.catalogConfigured
  const since = run?.startedAt || null

  const loadRun = useCallback(async () => {
    try {
      setRun(await latestRun(source))
    } catch (e) {
      console.error(e)
      setRun(null)
    }
  }, [source])

  const loadStats = useCallback(async () => {
    try {
      setStats(await detectionStats(source))
      setDupCount(await dupDiscardedCount(source).catch(() => 0))
      if (isCatalog) setRelStats(await relevanceStats())
    } catch (e) {
      console.error(e) // sin la migración 022 no hay estadísticas; la lista sigue funcionando
      setStats(null)
    }
  }, [source, isCatalog])

  const loadList = useCallback(async () => {
    setListError(null)
    try {
      const byDup = dup === 'discarded'
      const res = await listSourceItems({ source, filter, q: query, page, since, relevance: isCatalog && !byDup ? relevance : null, detected: isCatalog || byDup ? 'any' : detected, confirmed: isCatalog || byDup ? 'all' : confirmed, marketplace, dup })
      setList(res)
      const cmap = await candidatesFor(res.rows.map((r) => r.id)).catch(() => new Map())
      setCands(cmap)
      const all = [...cmap.values()].flat()
      setRelated(await loadRelatedLinks(all.map((c) => c.id)).catch(() => new Map()))
      setDupTargets(await loadDuplicateTargets(all.map((c) => c.duplicate_of)).catch(() => new Map()))
    } catch (e) {
      console.error(e)
      const msg = e?.message || ''
      setListError(
        /candidate_count|relevance/.test(msg)
          ? 'Falta ejecutar la migración 022_v7_meta_candidates.sql en Supabase.'
          : e?.code === '42P01' || /meta_source_items/.test(msg)
            ? 'Falta ejecutar la migración 021_v7_meta_sources.sql en Supabase.'
            : 'No se pudo cargar la lista.',
      )
    }
  }, [source, filter, query, page, since, relevance, detected, confirmed, marketplace, dup, isCatalog])

  useEffect(() => {
    loadRun()
    loadStats()
  }, [loadRun, loadStats])

  // V7-M4: categorías reales (para la ficha) e índice de nombres (posibles duplicados)
  const loadDupes = useCallback(() => loadDuplicateIndex().then(setDupIndex).catch(() => setDupIndex(null)), [])
  useEffect(() => {
    loadCategories().then(setCategories).catch(() => setCategories([]))
    loadDupes()
  }, [loadDupes])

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

  const refreshAll = async () => {
    await Promise.all([loadRun(), loadStats()])
    await loadList()
  }

  const runDetect = async (force = false, { quiet = false } = {}) => {
    setDetecting({ items: 0 })
    try {
      const total = await runDetectLoop({ source, force, call: metaCandidates, onProgress: (t) => setDetecting(t) })
      if (!quiet || total.items) toast.success(isCatalog ? `Catálogo clasificado: ${total.items} productos revisados.` : `Detección lista: ${total.candidates} productos en ${total.items} publicaciones.`)
    } catch (e) {
      toast.error(FETCH_ERRORS[e.code] || e.message || 'No se pudo detectar productos')
    } finally {
      setDetecting(null)
      await refreshAll()
    }
  }

  const startFetch = async (resume = false) => {
    stopRef.current = false
    setFetching(true)
    setProgress({ fetched: resume ? run?.fetched || 0 : 0 })
    let final = null
    try {
      final = await runFetchLoop({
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
    // Tras leer, se detectan solos los productos de lo nuevo o modificado
    if (final && final.status !== 'error') await runDetect(false, { quiet: true })
  }

  const applyOverride = async (body, undoLabel) => {
    const r = await metaCandidates(body)
    await runDetectLoop({ source: 'catalog', call: metaCandidates })
    await refreshAll()
    if (r.changed)
      toast(
        (t) => (
          <span className="flex items-center gap-3">
            {undoLabel(r.changed)}
            <button
              type="button"
              className="font-semibold text-coral-700 underline"
              onClick={async () => {
                toast.dismiss(t.id)
                await metaCandidates({ action: 'override', items: r.previous })
                await runDetectLoop({ source: 'catalog', call: metaCandidates })
                await refreshAll()
                toast.success('Cambio deshecho')
              }}
            >
              Deshacer
            </button>
          </span>
        ),
        { duration: 8000 },
      )
  }

  const onOverride = async (item, value) => {
    try {
      await applyOverride({ action: 'override', items: [{ id: item.id, value }] }, () => (value === 'keep' ? 'Producto mantenido.' : value === 'discard' ? 'Producto descartado.' : 'Vuelve a decidir la regla.'))
    } catch (e) {
      toast.error(FETCH_ERRORS[e.code] || e.message || 'No se pudo cambiar')
    }
  }

  const bulkOverride = async (value) => {
    const n = list?.count || 0
    if (!n) return
    const verb = value === 'discard' ? 'descartar' : 'mantener'
    if (!window.confirm(`¿${verb[0].toUpperCase() + verb.slice(1)} los ${n} productos que muestra este filtro? Podrás deshacerlo.`)) return
    setBulkBusy(true)
    try {
      await applyOverride({ action: 'override-query', relevance, q: query, value }, (c) => `${c} productos ${value === 'discard' ? 'descartados' : 'mantenidos'}.`)
    } catch (e) {
      toast.error(FETCH_ERRORS[e.code] || e.message || 'No se pudo aplicar')
    } finally {
      setBulkBusy(false)
    }
  }

  // ---- V7-M4: estructura por publicación y revisión de fichas ----
  const undoToast = (text, undo) =>
    toast(
      (t) => (
        <span className="flex items-center gap-3">
          {text}
          <button
            type="button"
            className="font-semibold text-coral-700 underline"
            onClick={async () => {
              toast.dismiss(t.id)
              await undo()
              toast.success('Cambio deshecho')
            }}
          >
            Deshacer
          </button>
        </span>
      ),
      { duration: 8000 },
    )

  const applyStructure = async (body, text) => {
    const r = await metaCandidates(body)
    await runDetectLoop({ source: 'post', call: metaCandidates })
    await refreshAll()
    if (r.changed)
      undoToast(text(r.changed), async () => {
        await metaCandidates({ action: 'structure', items: r.previous })
        await runDetectLoop({ source: 'post', call: metaCandidates })
        await refreshAll()
      })
  }

  const onStructure = async (item, value) => {
    const reviewed = (cands.get(item.id) || []).filter((c) => c.reviewed_at && c.origin !== 'manual' && c.status !== 'discarded').length
    if (reviewed && !window.confirm(`Esta publicación tiene ${reviewed} producto(s) ya revisado(s): se conservan tal cual y se agregan las fichas nuevas. ¿Continuar?`)) return
    try {
      const label = STRUCTURE_OPTIONS.find((o) => o.id === value)?.label
      await applyStructure({ action: 'structure', items: [{ id: item.id, value }] }, () => (value ? `Confirmada: ${label}.` : 'Vuelve a la detección automática.'))
    } catch (e) {
      toast.error(FETCH_ERRORS[e.code] || e.message || 'No se pudo confirmar')
    }
  }

  const bulkConfirm = async () => {
    const n = stats?.unconfirmed || 0
    if (!window.confirm(`¿Confirmar como están las publicaciones sin confirmar${detected !== 'any' || query ? ' de este filtro' : ''}? Cada una queda con la cantidad que muestra ahora. Podrás deshacerlo o cambiar cualquiera después.`)) return
    setBulkBusy(true)
    try {
      await applyStructure({ action: 'structure-confirm-query', detected, q: query }, (c) => `${c} publicaciones confirmadas.`)
    } catch (e) {
      toast.error(FETCH_ERRORS[e.code] || e.message || 'No se pudo confirmar')
    } finally {
      setBulkBusy(false)
    }
    return n
  }

  const onEdit = (candidate, item) => setEditing({ candidate, item })
  const onDiscard = async (c, discard) => {
    try {
      if (!discard && c.discard_reason === 'duplicate') {
        await metaCandidates({ action: 'duplicate-restore', id: c.id })
        await refreshAll()
        loadDupes()
        toast.success('Ficha restaurada: vuelve a «Posibles duplicados».')
        return
      }
      await metaCandidates({ action: 'candidate-discard', ids: [c.id], discarded: discard })
      await refreshAll()
      loadDupes()
      undoToast(discard ? 'Producto descartado.' : 'Producto restaurado.', async () => {
        await metaCandidates({ action: 'candidate-discard', ids: [c.id], discarded: !discard })
        await refreshAll()
      })
    } catch (e) {
      toast.error(FETCH_ERRORS[e.code] || e.message || 'No se pudo cambiar')
    }
  }
  const onAdd = async (item) => {
    try {
      const { candidate } = await metaCandidates({ action: 'candidate-create', sourceItemId: item.id })
      await refreshAll()
      setEditing({ candidate, item })
    } catch (e) {
      toast.error(FETCH_ERRORS[e.code] || e.message || 'No se pudo agregar')
    }
  }
  const duplicates = useCallback((c) => duplicateInfo(dupIndex, c), [dupIndex])
  // V7-M5d (punto 4): importar la descripción con o sin emojis
  const onEmojis = async (c, value) => {
    try {
      await metaCandidates({ action: 'candidate-emojis', id: c.id, value })
      toast.success(value ? 'Se importará con emojis' : 'Se importará sin emojis (los saltos de línea se mantienen)')
      await refreshAll()
    } catch (e) {
      toast.error(CALL_ERRORS[e.code] || e.message || 'No se pudo cambiar')
    }
  }
  const onShowDuplicates = (c) => navigate(`/admin/facebook?tab=duplicados&q=${encodeURIComponent(c.name || '')}`)
  // Ficha a sumar por fila: enlaces de las fichas descartadas como duplicado de alguna de sus fichas
  const relatedFor = (itemId) => {
    const out = { posts: [], marketplace: [] }
    for (const c of cands.get(itemId) || []) {
      const r = related.get(c.id)
      if (r) {
        out.posts.push(...r.posts)
        out.marketplace.push(...r.marketplace)
      }
    }
    return out
  }

  // V7-M5 — «Actualizar fotos de los relacionados» (punto 4): se vuelven a pedir TODAS las fotos de cada producto
  // relacionado y se quitan las rotas. No copia nada al Storage.
  const refreshPhotos = async () => {
    setPhotosRun({ running: true, processed: 0, photos: 0, broken: 0, external: 0, onlyOne: 0, fields: {} })
    try {
      const total = await runCatalogPhotosLoop({ call: metaImport, onProgress: (t) => setPhotosRun({ running: true, ...t }) })
      setPhotosRun({ running: false, ...total })
      toast.success(`Fotos actualizadas en ${total.processed} productos relacionados.`)
      await runDetectLoop({ source: 'catalog', call: metaCandidates })
    } catch (e) {
      setPhotosRun(null)
      toast.error(FETCH_ERRORS[e.code] || e.message || 'No se pudieron actualizar las fotos')
    } finally {
      await refreshAll()
    }
  }

  const canResume = run && run.hasMore && (run.status === 'partial' || run.status === 'running')
  const disabledReason = !connected ? 'Primero conecta la página en la pestaña Conexión.' : null
  const busy = fetching || !!detecting

  return (
    <div className="space-y-6" data-testid={`fb-source-${source}`}>
      <section className="card space-y-4 p-5 sm:p-6" aria-labelledby={`fb-read-${source}`}>
        <div>
          <h2 id={`fb-read-${source}`} className="font-display text-lg font-semibold">
            {source === 'post' ? 'Leer publicaciones de la página' : 'Leer el catálogo de Meta (secundario)'}
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-ink/60">
            {source === 'post'
              ? 'Trae todas las publicaciones de «Tesoros infantiles Abby» con su texto y sus fotos, y detecta los productos de cada una. Puedes repetirlo cuando quieras: solo se procesan las nuevas y las modificadas.'
              : 'Trae los productos del catálogo que Meta creó automáticamente y los filtra con tus reglas: aquí ves solo los relacionados con la tienda; lo demás queda en «Por revisar» o «Descartados».'}
          </p>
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
            {stats && (
              <div className="rounded-2xl bg-ink/5 p-3 text-sm" data-testid="fb-detect-summary">
                <p className="flex flex-wrap items-center gap-x-2 font-semibold">
                  <PackageSearch size={16} aria-hidden="true" /> Productos detectados: {stats.candidates}
                  <span className="font-normal text-ink/60">
                    · Listos: {stats.ready} · Incompletos: {stats.incomplete} · Con dudas: {stats.ambiguous}
                  </span>
                </p>
                {source === 'post' ? (
                  <p className="mt-1 text-ink/60">
                    Publicaciones con varios productos: {stats.many} · Sin productos: {stats.none} · Sin confirmar: {stats.unconfirmed}
                    {stats.pending ? ` · Pendientes de detectar: ${stats.pending}` : ''}
                  </p>
                ) : (
                  relStats && (
                    <p className="mt-1 text-ink/60">
                      Relacionados: {relStats.relevant} · Por revisar: {relStats.review} · Descartados: {relStats.excluded}
                      {stats.pending ? ` · Pendientes de clasificar: ${stats.pending}` : ''}
                    </p>
                  )
                )}
                <p className="mt-1 text-xs text-ink/50">
                  <strong>Listo</strong> = tiene nombre, categoría, precio y condición (se puede importar). <strong>Incompleto</strong> = le falta
                  alguno de esos datos (casi siempre el precio). <strong>Con dudas</strong> = el texto se contradice (p. ej. dice «3 modelos» y
                  lista 2, o un solo precio para varios productos): revísalo con «Revisar». Nada se publica en la tienda todavía.
                </p>
              </div>
            )}
            {fetching && progress && (
              <p className="flex items-center gap-2 rounded-2xl bg-mint-100/60 p-3 text-sm" role="status" data-testid="fb-progress">
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                Leyendo {text.many}… {progress.fetched ?? 0} hasta ahora{progress.pagesRead ? ` (${progress.pagesRead} páginas de Meta)` : ''}
              </p>
            )}
            {detecting && (
              <p className="flex items-center gap-2 rounded-2xl bg-mint-100/60 p-3 text-sm" role="status" data-testid="fb-detecting">
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                {isCatalog ? 'Clasificando el catálogo' : 'Detectando productos'}… {detecting.items} procesadas
              </p>
            )}
            {disabledReason && <p className="text-sm font-semibold text-coral-700">{disabledReason}</p>}
            <div className="flex flex-wrap items-center gap-3">
              {!fetching && (
                <button type="button" className="btn-primary" disabled={!connected || busy} onClick={() => startFetch(false)} data-testid="fb-fetch-start">
                  <RefreshCw size={16} aria-hidden="true" /> {text.action}
                </button>
              )}
              {!fetching && canResume && (
                <button type="button" className="btn-secondary" disabled={!connected || busy} onClick={() => startFetch(true)} data-testid="fb-fetch-resume">
                  <Play size={16} aria-hidden="true" /> Continuar lectura
                </button>
              )}
              {fetching && (
                <button type="button" className="btn-secondary" onClick={() => (stopRef.current = true)} data-testid="fb-fetch-stop">
                  <CircleStop size={16} aria-hidden="true" /> Detener
                </button>
              )}
              {!fetching && stats?.pending > 0 && (
                <button type="button" className="btn-secondary" disabled={!connected || busy} onClick={() => runDetect(false)} data-testid="fb-detect">
                  <Wand2 size={16} aria-hidden="true" /> {isCatalog ? 'Clasificar pendientes' : 'Detectar productos'} ({stats.pending})
                </button>
              )}
              {!fetching && run && (
                <button
                  type="button"
                  className="text-sm text-ink/55 underline-offset-2 hover:underline disabled:opacity-50"
                  disabled={!connected || busy}
                  onClick={() => window.confirm('¿Volver a detectar todo? Se rehacen las propuestas automáticas (lo que ya revises en el futuro no se toca).') && runDetect(true)}
                  data-testid="fb-detect-all"
                >
                  Volver a detectar todo
                </button>
              )}
              {isCatalog && !fetching && relStats?.relevant > 0 && (
                <button type="button" className="btn-secondary" disabled={!connected || busy || photosRun?.running} onClick={refreshPhotos} data-testid="fb-photos-refresh">
                  {photosRun?.running ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Images size={16} aria-hidden="true" />} Actualizar fotos de los relacionados ({relStats.relevant})
                </button>
              )}
            </div>
            {isCatalog && photosRun && (
              <div className="rounded-2xl bg-ink/5 p-3 text-sm" role="status" data-testid="fb-photos-summary">
                <p className="font-semibold">
                  {photosRun.running ? 'Actualizando fotos…' : 'Fotos actualizadas'} · {photosRun.processed} productos · {photosRun.photos} fotos en total
                </p>
                <p className="text-ink/60">
                  Rotas quitadas: {photosRun.broken} · De otro sitio (no se importan): {photosRun.external} · Productos con una sola foto: {photosRun.onlyOne}
                </p>
                {!photosRun.running && Object.keys(photosRun.fields).length > 0 && (
                  <p className="mt-1 text-xs text-ink/50">
                    De dónde vinieron: {Object.entries(photosRun.fields).map(([f, n]) => `${f}: ${n}`).join(' · ')}. Si un producto tiene una sola foto aquí, es la única que Meta entrega por la API para ese producto.
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {isCatalog && !catalogMissing && <CatalogRulesCard onSaved={() => runDetect(false)} />}

      {!catalogMissing && (
        <section aria-labelledby={`fb-list-${source}`} className="space-y-4">
          <h2 id={`fb-list-${source}`} className="sr-only">
            {text.title} leídas
          </h2>
          {isCatalog && dup !== 'discarded' && (
            <div className="flex flex-wrap gap-1 rounded-full bg-ink/5 p-1 sm:w-fit" role="group" aria-label="Filtrar por relación con la tienda" data-testid="fb-relevance">
              {RELEVANCE_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={relevance === f.id}
                  onClick={() => {
                    setRelevance(f.id)
                    setPage(1)
                  }}
                  className={`whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold transition ${relevance === f.id ? 'bg-white text-ink shadow-sm' : 'text-ink/60 hover:text-ink'}`}
                >
                  {f.label}
                  {relStats ? ` (${relStats[f.id]})` : ''}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-xs" role="group" aria-label="Descartados por duplicado" data-testid="fb-dup-filter">
            <span className="text-ink/50">Duplicados:</span>
            {[
              { id: 'all', label: isCatalog ? 'Según el filtro de arriba' : 'Todas' },
              { id: 'discarded', label: `Descartados por duplicado (${dupCount})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={dup === f.id}
                onClick={() => {
                  setDup(f.id)
                  setPage(1)
                }}
                className={`rounded-full px-3 py-1 font-semibold transition ${dup === f.id ? 'bg-navy-500 text-white' : 'bg-ink/5 text-ink/60 hover:text-ink'}`}
              >
                {f.label}
              </button>
            ))}
            <button type="button" onClick={() => navigate('/admin/facebook?tab=duplicados')} className="ml-1 inline-flex items-center gap-1 font-semibold text-coral-700 hover:underline" data-testid="fb-go-dups">
              <Copy size={12} aria-hidden="true" /> Ver posibles duplicados
            </button>
          </div>
          {dup !== 'discarded' && (
            <div className="flex flex-wrap items-center gap-2 text-xs" role="group" aria-label="Filtrar por Marketplace" data-testid="fb-mk-filter">
              <span className="text-ink/50">Marketplace:</span>
              {MARKETPLACE_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={marketplace === f.id}
                  onClick={() => {
                    setMarketplace(f.id)
                    setPage(1)
                  }}
                  className={`rounded-full px-3 py-1 font-semibold transition ${marketplace === f.id ? 'bg-navy-500 text-white' : 'bg-ink/5 text-ink/60 hover:text-ink'}`}
                >
                  {f.label}
                </button>
              ))}
              <span className="text-ink/40">Meta no indica cuáles están en Marketplace: agrega el enlace a mano en cada {isCatalog ? 'producto' : 'publicación'}.</span>
            </div>
          )}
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
          {!isCatalog && dup !== 'discarded' && (
            <div className="flex flex-wrap items-center gap-2 text-xs" role="group" aria-label="Filtrar por productos detectados" data-testid="fb-detected-filter">
              <span className="text-ink/50">Productos detectados:</span>
              {DETECTED_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={detected === f.id}
                  onClick={() => {
                    setDetected(f.id)
                    setPage(1)
                  }}
                  className={`rounded-full px-3 py-1 font-semibold transition ${detected === f.id ? 'bg-navy-500 text-white' : 'bg-ink/5 text-ink/60 hover:text-ink'}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
          {!isCatalog && dup !== 'discarded' && (
            <div className="flex flex-wrap items-center gap-2 text-xs" role="group" aria-label="Filtrar por confirmación" data-testid="fb-confirmed-filter">
              <span className="text-ink/50">Confirmación:</span>
              {CONFIRMED_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={confirmed === f.id}
                  onClick={() => {
                    setConfirmed(f.id)
                    setPage(1)
                  }}
                  className={`rounded-full px-3 py-1 font-semibold transition ${confirmed === f.id ? 'bg-navy-500 text-white' : 'bg-ink/5 text-ink/60 hover:text-ink'}`}
                >
                  {f.label}
                </button>
              ))}
              {stats?.unconfirmed > 0 && (
                <button type="button" onClick={bulkConfirm} disabled={bulkBusy || busy} className="ml-auto inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 font-semibold text-[#2B7A5C] shadow-sm hover:bg-mint-100 disabled:opacity-50" data-testid="fb-bulk-confirm">
                  <ListChecks size={14} aria-hidden="true" /> Confirmar como están las sin confirmar{detected !== 'any' || query ? ' de este filtro' : ''}
                </button>
              )}
            </div>
          )}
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-ink/60" data-testid="fb-count">
                  {list.count} {list.count === 1 ? text.one : text.many}
                </p>
                {isCatalog && dup !== 'discarded' && list.count > 0 && relevance !== 'excluded' && (
                  <button type="button" className="btn-secondary px-3 py-1.5 text-xs text-coral-700" disabled={bulkBusy || busy} onClick={() => bulkOverride('discard')} data-testid="fb-bulk-discard">
                    <Ban size={14} aria-hidden="true" /> Descartar los {list.count} de este filtro
                  </button>
                )}
                {isCatalog && dup !== 'discarded' && list.count > 0 && relevance === 'review' && (
                  <button type="button" className="btn-secondary px-3 py-1.5 text-xs text-[#2B7A5C]" disabled={bulkBusy || busy} onClick={() => bulkOverride('keep')} data-testid="fb-bulk-keep">
                    <Check size={14} aria-hidden="true" /> Mantener los {list.count}
                  </button>
                )}
              </div>
              {list.rows.length === 0 ? (
                <p className="card p-6 text-center text-sm text-ink/60">
                  {run ? `No hay ${text.many} con este filtro.` : `Pulsa «${text.action}» para traerlas desde Facebook.`}
                </p>
              ) : (
                <ul className="space-y-3">
                  {list.rows.map((it) => (
                    <ItemRow
                      key={`${it.id}-${dup}`}
                      item={it}
                      source={source}
                      since={since}
                      candidates={cands.get(it.id) || []}
                      onOverride={isCatalog ? onOverride : null}
                      onStructure={isCatalog ? null : onStructure}
                      onEdit={onEdit}
                      onDiscard={onDiscard}
                      onAdd={onAdd}
                      duplicates={duplicates}
                      onReload={refreshAll}
                      related={relatedFor(it.id)}
                      dupTargets={dupTargets}
                      onShowDuplicates={onShowDuplicates}
                      defaultOpen={dup === 'discarded'}
                      dupIndex={dupIndex}
                      onEmojis={onEmojis}
                      onGroup={setGrouping}
                    />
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
      {grouping && (
        <GroupPicker
          candidate={grouping}
          onClose={() => setGrouping(null)}
          onDone={async () => {
            setGrouping(null)
            await refreshAll()
            loadDupes()
          }}
        />
      )}
      {editing && (
        <CandidateEditor
          candidate={editing.candidate}
          item={editing.item}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null)
            await refreshAll()
            loadDupes()
          }}
        />
      )}
    </div>
  )
}
