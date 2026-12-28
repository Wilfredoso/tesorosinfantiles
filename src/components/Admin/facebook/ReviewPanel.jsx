import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Search, Pencil, Ban, RotateCcw, ExternalLink, Copy, CheckCircle2, Info, Download, Loader2, CircleStop, HardDrive, AlertTriangle } from 'lucide-react'
import Spinner from '../../UI/Spinner.jsx'
import { metaCandidates, metaImport } from '../../../lib/metaApi.js'
import { REVIEW_FILTERS, CANDIDATE_STATUS, ISSUE_LABELS, listCandidates, reviewCounts, loadCategories, loadDuplicateIndex, duplicateInfo, fichaLinks, autoPostLinks, storeStatusOf, loadRelatedLinks, loadDuplicateTargets, selectedReadyIds, runImportLoop, storageUsage, formatMB } from '../../../lib/metaSources.js'
import SafeImg from './SafeImg.jsx'
import CandidateEditor from './CandidateEditor.jsx'
import { CALL_ERRORS } from './ConnectionPanel.jsx'

// V7-M4 — Pestaña «Revisión»: todos los productos propuestos (de publicaciones y del catálogo) en una lista,
// por estado. Aquí se corrige cada ficha antes de importarla.
// V7-M5: selección (se conserva entre páginas), «Importar seleccionadas» como BORRADORES y pestaña «Importados».

const money = (v) => (v == null ? null : `Bs ${Number(v).toFixed(2)}`)

// V7-M5b (punto 6): origen claro (Publicaciones / Catálogo) y enlaces «Ver publicación» y «Ver en Marketplace»
function Row({ c, item, categoryName, dup, onEdit, onDiscard, onSelect, busy, related, target, onShowDuplicates, dupIndex }) {
  const st = c.status === 'discarded' && c.discard_reason === 'duplicate' ? { label: 'Descartada por duplicado', cls: 'bg-ink/10 text-ink/60' } : CANDIDATE_STATUS[c.status] || CANDIDATE_STATUS.needs_review
  const ids = c.photo_ids?.length ? c.photo_ids : c.suggested_photo_ids || []
  const media = item?.media || []
  const thumb = media.find((m) => m.id === ids[0])?.src || media.find((m) => m.src)?.src
  const links = item ? fichaLinks(item, related, c.source === 'catalog' ? autoPostLinks(dupIndex, [c]) : []) : []
  const store = dupIndex ? storeStatusOf(dupIndex, c) : null
  return (
    <li className={`card flex gap-4 p-4 ${c.selected ? 'ring-2 ring-coral-500' : ''}`} data-testid="fb-review-row">
      {c.status === 'ready' && onSelect && (
        <label className="flex shrink-0 items-start pt-1">
          <span className="sr-only">Seleccionar «{c.name}» para importar</span>
          <input type="checkbox" checked={!!c.selected} disabled={busy} onChange={(e) => onSelect(c, e.target.checked)} className="h-5 w-5 accent-coral-500" data-testid="fb-review-select" />
        </label>
      )}
      <SafeImg src={thumb} className="h-20 w-20 shrink-0 rounded-2xl" label={false} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="flex flex-wrap items-center gap-2 font-semibold leading-snug">
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${c.source === 'catalog' ? 'bg-mint-100 text-[#2B7A5C]' : 'bg-navy-500 text-white'}`} data-testid="fb-review-source">
              {c.source === 'catalog' ? 'Del Catálogo' : 'De Publicaciones'}
            </span>
            {c.name || <span className="italic text-ink/45">Sin nombre</span>}
          </p>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${st.cls}`}>{st.label}</span>
        </div>
        <p className="flex flex-wrap gap-x-3 text-xs text-ink/60">
          <span className={c.price == null ? 'italic' : 'font-semibold text-coral-700'}>{money(c.price) || 'Sin precio'}</span>
          <span>{categoryName || (c.category_hint ? `Sugerida: ${c.category_hint}` : 'Sin categoría')}</span>
          <span>{c.condition}</span>
          <span>Stock {c.stock ?? 0}</span>
          <span>{ids.length} imagen{ids.length === 1 ? '' : 'es'}</span>
          {c.origin === 'manual' && <span className="text-ink/45">agregado a mano</span>}
        </p>
        {c.issues?.length > 0 && c.status !== 'discarded' && (
          <ul className="flex flex-wrap gap-1" aria-label="Pendientes">
            {c.issues.map((i) => (
              <li key={i} className="rounded-full bg-ink/5 px-2 py-0.5 text-[11px] text-ink/70">
                {ISSUE_LABELS[i] || i}
              </li>
            ))}
          </ul>
        )}
        {c.status !== 'imported' && c.imported_at && (
          <p className="text-xs font-semibold text-navy-500" data-testid="fb-reimport">
            Se importó el {new Date(c.imported_at).toLocaleDateString('es-BO')} y luego se eliminó de Productos: corrígela si hace falta y vuelve a importarla. Sus fotos se reutilizan si siguen en el Storage (no se duplican); si las eliminaste junto con el producto, se vuelven a copiar desde Facebook.
          </p>
        )}
        {c.status === 'imported' && (
          <p className="flex flex-wrap items-center gap-x-2 text-xs font-semibold text-navy-500" data-testid="fb-imported">
            {c.product_id ? (
              <>
                <CheckCircle2 size={13} aria-hidden="true" /> Borrador creado (inactivo){c.imported_at ? ` el ${new Date(c.imported_at).toLocaleDateString('es-BO')}` : ''} ·
                <Link to={`/admin/productos?buscar=${encodeURIComponent(c.name || '')}`} className="text-coral-700 underline">
                  Ver en Productos
                </Link>
              </>
            ) : (
              <>El producto se eliminó en la tienda. Ejecuta la migración 028 para que vuelva a «Listos para importar».</>
            )}
          </p>
        )}
        {c.import_error && (
          <p className="flex items-center gap-1 text-[11px] font-semibold text-coral-700">
            <AlertTriangle size={12} aria-hidden="true" /> {c.import_error}
          </p>
        )}
        {c.reviewed_at && c.status !== 'discarded' && c.status !== 'imported' && (
          <p className="flex items-center gap-1 text-[11px] font-semibold text-[#2B7A5C]">
            <CheckCircle2 size={12} aria-hidden="true" /> Revisado{c.reviewed_by ? ` por ${c.reviewed_by}` : ''}
          </p>
        )}
        {dup && (
          <p className="flex items-center gap-1 text-[11px] font-semibold text-coral-700" data-testid="fb-duplicate">
            <Copy size={12} aria-hidden="true" /> Posible duplicado: {[dup.inStore && 'ya existe en la tienda', dup.otherCandidates && `se repite en ${dup.otherCandidates} ficha(s) más`].filter(Boolean).join(' · ')}
            {dup.otherCandidates > 0 && (
              <button type="button" onClick={() => onShowDuplicates(c)} className="ml-1 underline hover:text-coral-500" data-testid="fb-show-dups">
                Ver y decidir
              </button>
            )}
          </p>
        )}
        {c.status === 'discarded' && c.discard_reason === 'duplicate' && (
          <p className="text-[11px] text-ink/60">
            {target ? `Duplicado de «${target.name || 'Sin nombre'}» · ${target.source === 'catalog' ? 'producto del Catálogo' : 'ficha de Publicaciones'}` : 'Descartada por duplicado'}
          </p>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {c.status !== 'discarded' && c.status !== 'imported' && (
            <button type="button" onClick={() => onEdit(c, item)} className="inline-flex items-center gap-1 font-semibold text-coral-700 hover:underline" data-testid="fb-review-edit">
              <Pencil size={14} aria-hidden="true" /> {c.reviewed_at ? 'Editar revisión' : 'Revisar'}
            </button>
          )}
          {c.status !== 'imported' && (
            <button type="button" onClick={() => onDiscard(c, c.status !== 'discarded')} className="inline-flex items-center gap-1 text-ink/60 hover:underline">
              {c.status === 'discarded' ? <RotateCcw size={14} aria-hidden="true" /> : <Ban size={14} aria-hidden="true" />} {c.status === 'discarded' ? 'Restaurar' : 'Descartar'}
            </button>
          )}
          {links.map((l) => (
            <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-ink/60 hover:text-ink" data-testid="fb-review-link">
              <ExternalLink size={14} aria-hidden="true" /> {l.label}
            </a>
          ))}
          {c.source === 'catalog' && !links.some((l) => l.label.startsWith('Ver en Facebook')) && <span className="text-xs text-ink/40">Sin enlace a la publicación</span>}
          {store && (
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${store === 'missing' ? 'bg-ink/5 text-ink/60' : 'bg-mint-100 text-[#2B7A5C]'}`} data-testid="fb-review-store">
              {store === 'missing' ? 'No existe en la tienda' : store === 'imported' ? 'Ya existe en la tienda' : 'Ya existe en la tienda (mismo nombre)'}
            </span>
          )}
        </div>
      </div>
    </li>
  )
}

export default function ReviewPanel() {
  const [status, setStatus] = useState('incomplete')
  const [source, setSource] = useState('all')
  const [reviewed, setReviewed] = useState('all')
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [list, setList] = useState(null)
  const [counts, setCounts] = useState(null)
  const [error, setError] = useState(null)
  const [categories, setCategories] = useState([])
  const [dupIndex, setDupIndex] = useState(null)
  const [editing, setEditing] = useState(null)
  const [busy, setBusy] = useState(false)
  const [importing, setImporting] = useState(null) // { done, total, ok, failed }
  const [lastImport, setLastImport] = useState(null)
  const [usage, setUsage] = useState(null)
  const stopRef = useRef(false)
  const [related, setRelated] = useState(new Map())
  const [targets, setTargets] = useState(new Map())
  const navigate = useNavigate()
  const onShowDuplicates = (c) => navigate(`/admin/facebook?tab=duplicados&q=${encodeURIComponent(c.name || '')}`)

  const load = useCallback(async () => {
    setError(null)
    try {
      const [l, c] = await Promise.all([listCandidates({ status, source, reviewed, q: query, page }), reviewCounts()])
      setList(l)
      setCounts(c)
      setRelated(await loadRelatedLinks(l.rows.map((r) => r.id)).catch(() => new Map()))
      setTargets(await loadDuplicateTargets(l.rows.map((r) => r.duplicate_of)).catch(() => new Map()))
    } catch (e) {
      console.error(e)
      setError(/category_id|stock|origin/.test(e?.message || '') ? 'Falta ejecutar la migración 023_v7_meta_review.sql en Supabase.' : 'No se pudo cargar la lista.')
    }
  }, [status, source, reviewed, query, page])

  const loadDupes = useCallback(() => loadDuplicateIndex().then(setDupIndex).catch(() => setDupIndex(null)), [])
  const loadUsage = useCallback(() => storageUsage().then(setUsage).catch(() => setUsage(null)), [])
  useEffect(() => {
    loadUsage()
  }, [loadUsage])

  const onSelect = async (c, selected) => {
    setBusy(true)
    try {
      await metaCandidates({ action: 'select', ids: [c.id], selected })
      await load()
    } catch (e) {
      toast.error(CALL_ERRORS[e.code] || e.message || 'No se pudo seleccionar')
    } finally {
      setBusy(false)
    }
  }
  const selectAll = async (selected) => {
    setBusy(true)
    try {
      const r = await metaCandidates({ action: 'select-query', source, reviewed, q: query, selected })
      toast.success(selected ? `${r.changed} fichas listas seleccionadas` : 'Selección quitada')
      await load()
    } catch (e) {
      toast.error(CALL_ERRORS[e.code] || e.message || 'No se pudo seleccionar')
    } finally {
      setBusy(false)
    }
  }
  const importSelected = async () => {
    const ids = await selectedReadyIds()
    if (!ids.length) return toast('No hay fichas listas seleccionadas', { icon: 'ℹ️' })
    if (!window.confirm(`¿Importar ${ids.length} producto(s) como BORRADORES (inactivos, no visibles en la tienda)? Se copiarán a tu Storage solo sus imágenes elegidas.`)) return
    stopRef.current = false
    setImporting({ done: 0, total: ids.length, ok: 0, failed: 0 })
    try {
      const r = await runImportLoop({ ids, call: metaImport, onProgress: setImporting, shouldStop: () => stopRef.current })
      const ok = r.results.filter((x) => x.ok)
      const failed = r.results.filter((x) => !x.ok)
      const warned = ok.filter((x) => x.warnings?.length)
      setLastImport({ ok: ok.length, already: ok.filter((x) => x.already).length, failed: failed.length, warned: warned.length, pending: r.pending.length, images: ok.reduce((n, x) => n + (x.images || 0), 0) })
      if (failed.length) toast.error(`${failed.length} no se pudieron importar: revisa el aviso en cada ficha.`)
      else toast.success(`${ok.length} borrador(es) creados en Productos.`)
    } catch (e) {
      toast.error(CALL_ERRORS[e.code] || e.message || 'No se pudo importar')
    } finally {
      setImporting(null)
      await load()
      loadUsage()
      loadDupes()
    }
  }

  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    loadCategories().then(setCategories).catch(() => setCategories([]))
    loadDupes()
  }, [loadDupes])
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(q)
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  const catName = (id) => categories.find((k) => k.id === id)?.name

  const onDiscard = async (c, discard) => {
    try {
      if (!discard && c.discard_reason === 'duplicate') {
        await metaCandidates({ action: 'duplicate-restore', id: c.id })
        await load()
        loadDupes()
        toast.success('Ficha restaurada.')
        return
      }
      await metaCandidates({ action: 'candidate-discard', ids: [c.id], discarded: discard })
      await load()
      loadDupes()
      toast(
        (t) => (
          <span className="flex items-center gap-3">
            {discard ? 'Producto descartado.' : 'Producto restaurado.'}
            <button
              type="button"
              className="font-semibold text-coral-700 underline"
              onClick={async () => {
                toast.dismiss(t.id)
                await metaCandidates({ action: 'candidate-discard', ids: [c.id], discarded: !discard })
                await load()
              }}
            >
              Deshacer
            </button>
          </span>
        ),
        { duration: 8000 },
      )
    } catch (e) {
      toast.error(CALL_ERRORS[e.code] || e.message || 'No se pudo cambiar')
    }
  }

  const chip = (active) => `whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold transition ${active ? 'bg-white text-ink shadow-sm' : 'text-ink/60 hover:text-ink'}`

  return (
    <div className="space-y-5" data-testid="fb-review">
      <p className="flex gap-2 rounded-2xl bg-ink/5 p-4 text-sm text-ink/70">
        <Info size={18} className="shrink-0" aria-hidden="true" />
        <span>
          Corrige cada producto con los mismos datos del formulario de Productos. Queda <strong>listo para importar</strong> cuando tiene nombre,
          categoría, precio y condición. Al importar se crea como <strong>borrador inactivo</strong> en Productos (no visible en la tienda hasta
          que lo actives) y se copian a tu Storage <strong>solo sus imágenes elegidas</strong>.
        </span>
      </p>

      <section className="card space-y-3 p-4" aria-label="Importar" data-testid="fb-import-bar">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm font-semibold">
            Seleccionadas para importar: <span data-testid="fb-selected-count">{counts?.selected ?? 0}</span>
          </p>
          {status === 'ready' && (
            <>
              <button type="button" className="btn-secondary px-3 py-1.5 text-sm" disabled={busy || !!importing || !list?.count} onClick={() => selectAll(true)} data-testid="fb-select-all">
                Seleccionar las {list?.count ?? 0} listas de este filtro
              </button>
              <button type="button" className="btn-secondary px-3 py-1.5 text-sm" disabled={busy || !!importing || !counts?.selected} onClick={() => selectAll(false)}>
                Quitar selección
              </button>
            </>
          )}
          {!importing ? (
            <button type="button" className="btn-primary ml-auto px-4 py-2 text-sm" disabled={busy || !counts?.selected} onClick={importSelected} data-testid="fb-import">
              <Download size={16} aria-hidden="true" /> Importar seleccionadas ({counts?.selected ?? 0})
            </button>
          ) : (
            <button type="button" className="btn-secondary ml-auto px-4 py-2 text-sm" onClick={() => (stopRef.current = true)} data-testid="fb-import-stop">
              <CircleStop size={16} aria-hidden="true" /> Detener
            </button>
          )}
        </div>
        {importing && (
          <p className="flex items-center gap-2 rounded-2xl bg-mint-100/60 p-3 text-sm" role="status" data-testid="fb-import-progress">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Importando {importing.done} de {importing.total}… (bien: {importing.ok}, con error: {importing.failed})
          </p>
        )}
        {lastImport && !importing && (
          <p className="rounded-2xl bg-ink/5 p-3 text-sm" role="status" data-testid="fb-import-result">
            Última importación: <strong>{lastImport.ok}</strong> borradores ({lastImport.images} imágenes){lastImport.already ? ` · ${lastImport.already} ya estaban importados` : ''}
            {lastImport.warned ? ` · ${lastImport.warned} con alguna imagen que no se pudo copiar` : ''}
            {lastImport.failed ? ` · ${lastImport.failed} con error` : ''}
            {lastImport.pending ? ` · ${lastImport.pending} sin procesar (detenido)` : ''}. Actívalos en <Link to="/admin/productos" className="text-coral-700 underline">Productos</Link> cuando quieras publicarlos.
          </p>
        )}
        <p className="flex items-center gap-2 text-xs text-ink/55" data-testid="fb-storage">
          <HardDrive size={14} aria-hidden="true" /> Imágenes copiadas desde Facebook: {usage ? `${usage.count} (${formatMB(usage.bytes)})` : '…'} · plan Free de Supabase: 1 GB en total para todo el Storage. Solo se copian las imágenes elegidas de los productos importados.
        </p>
      </section>

      <p className="text-sm">
        <button type="button" onClick={() => navigate('/admin/facebook?tab=duplicados')} className="inline-flex items-center gap-1 font-semibold text-coral-700 hover:underline" data-testid="fb-review-go-dups">
          <Copy size={14} aria-hidden="true" /> Revisar posibles duplicados entre publicaciones y catálogo antes de importar
        </button>
      </p>
      <div className="flex flex-wrap gap-1 rounded-full bg-ink/5 p-1 sm:w-fit" role="group" aria-label="Estado de los productos" data-testid="fb-review-status">
        {REVIEW_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={status === f.id}
            onClick={() => {
              setStatus(f.id)
              setPage(1)
            }}
            className={chip(status === f.id)}
          >
            {f.label}
            {counts ? ` (${counts[f.id]})` : ''}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <span className="sr-only">Buscar por nombre</span>
          <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/40" aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre…" className="input-field pl-10" data-testid="fb-review-search" />
        </label>
        <label className="sm:w-44">
          <span className="sr-only">Origen</span>
          <select value={source} onChange={(e) => (setSource(e.target.value), setPage(1))} className="input-field">
            <option value="all">Publicaciones y catálogo</option>
            <option value="post">Solo publicaciones</option>
            <option value="catalog">Solo catálogo</option>
          </select>
        </label>
        <label className="sm:w-40">
          <span className="sr-only">Revisión</span>
          <select value={reviewed} onChange={(e) => (setReviewed(e.target.value), setPage(1))} className="input-field" data-testid="fb-review-reviewed">
            <option value="all">Revisados o no</option>
            <option value="no">Sin revisar</option>
            <option value="yes">Revisados</option>
          </select>
        </label>
      </div>

      {error && (
        <p role="alert" className="card p-4 text-sm text-coral-700">
          {error}
        </p>
      )}
      {!list && !error && <Spinner label="Cargando productos…" />}
      {list && (
        <>
          <p className="text-sm text-ink/60" data-testid="fb-review-count">
            {list.count} producto{list.count === 1 ? '' : 's'}
          </p>
          {list.rows.length === 0 ? (
            <p className="card p-6 text-center text-sm text-ink/60">No hay productos con este filtro.</p>
          ) : (
            <ul className="space-y-3">
              {list.rows.map((c) => (
                <Row key={c.id} c={c} item={list.items.get(c.source_item_id)} categoryName={catName(c.category_id)} dup={c.status === 'imported' ? null : duplicateInfo(dupIndex, c)} onEdit={(cand, item) => setEditing({ candidate: cand, item })} onDiscard={onDiscard} onSelect={onSelect} busy={busy || !!importing} related={related.get(c.id)} target={c.duplicate_of ? targets.get(c.duplicate_of) : null} onShowDuplicates={onShowDuplicates} dupIndex={dupIndex} />
              ))}
            </ul>
          )}
          {list.pages > 1 && (
            <nav aria-label="Paginación" className="flex items-center justify-center gap-3 pt-2">
              <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Anterior
              </button>
              <span className="text-sm text-ink/60">
                Página {page} de {list.pages}
              </span>
              <button type="button" className="btn-secondary" disabled={page >= list.pages} onClick={() => setPage((p) => p + 1)}>
                Siguiente
              </button>
            </nav>
          )}
        </>
      )}

      {editing && (
        <CandidateEditor
          candidate={editing.candidate}
          item={editing.item}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null)
            await load()
            loadDupes()
          }}
        />
      )}
    </div>
  )
}
