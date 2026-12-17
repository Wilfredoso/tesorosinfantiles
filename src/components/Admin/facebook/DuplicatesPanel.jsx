import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Search, Copy, Star, CheckCircle2, Ban, RotateCcw, Pencil, Info, Images, ListChecks, Calendar, LogOut } from 'lucide-react'
import Spinner from '../../UI/Spinner.jsx'
import { metaCandidates } from '../../../lib/metaApi.js'
import {
  DUP_STATES, DUP_SCOPES, CANDIDATE_STATUS, loadDuplicateGroups, keepTargetFor, loadRelatedLinks, loadCategories,
  loadDuplicateTargets, runDetectLoop, STRUCTURE_OPTIONS, loadDuplicateIndex,
} from '../../../lib/metaSources.js'
import { CALL_ERRORS } from './ConnectionPanel.jsx'
import { ItemRow } from './SourceItemsPanel.jsx'
import CandidateEditor from './CandidateEditor.jsx'

// V7-M5b — Pestaña «Posibles duplicados» (punto 1). Junta, uno tras otro, las fichas con el mismo nombre que vienen
// de distintas publicaciones y del catálogo, y compara fotos, datos y fecha para decidir cuál importar:
//   «Confirmar para importar»     → la ficha se queda (publicación confirmada / producto en «Relacionados»)
//   «Descartar por duplicado»     → va a «Descartados por duplicado» de Publicaciones o de Catálogo
//   «Quedarme solo con esta»      → confirma esta y descarta por duplicado las demás del grupo
// La ficha del catálogo muestra «Ver en Facebook» de la publicación con el mismo producto (V7-M5c).

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('es-BO', { day: 'numeric', month: 'short', year: 'numeric' }) : 'sin fecha')
const SOURCE_CLS = { post: 'bg-navy-500 text-white', catalog: 'bg-mint-100 text-[#2B7A5C]' }

function SourceBadge({ source }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${SOURCE_CLS[source] || 'bg-ink/10'}`} data-testid="fb-dup-source">
      {source === 'catalog' ? 'Catálogo' : 'Publicaciones'}
    </span>
  )
}

function Member({ group, m, busy, onConfirm, onDiscard, onKeepOnly, onRestore, onEdit, onExclude, children }) {
  const { c, score } = m
  const recommended = c.id === group.recommended
  const discarded = c.status === 'discarded'
  const imported = c.status === 'imported'
  const st = discarded ? { label: 'Descartada por duplicado', cls: 'bg-ink/10 text-ink/60' } : CANDIDATE_STATUS[c.status] || CANDIDATE_STATUS.needs_review
  const others = group.members.filter((x) => x.c.id !== c.id && x.c.status !== 'discarded' && x.c.status !== 'imported').length
  return (
    <li className={`space-y-3 rounded-3xl border p-3 sm:p-4 ${recommended && !discarded ? 'border-coral-300 bg-coral-50/40' : 'border-ink/10'} ${discarded ? 'opacity-70' : ''}`} data-testid="fb-dup-member">
      <div className="flex flex-wrap items-center gap-2">
        <SourceBadge source={c.source} />
        <p className="font-semibold">{c.name || <span className="italic text-ink/45">Sin nombre</span>}</p>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${st.cls}`}>{st.label}</span>
        {recommended && !discarded && (
          <span className="inline-flex items-center gap-1 rounded-full bg-sun-100 px-2 py-0.5 text-[11px] font-bold text-ink" data-testid="fb-dup-recommended" title="Más datos completos, luego más fotos, luego la más reciente">
            <Star size={12} aria-hidden="true" /> Recomendada
          </span>
        )}
        {c.duplicate_resolved_at && !discarded && (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2B7A5C]">
            <CheckCircle2 size={12} aria-hidden="true" /> Confirmada para importar
          </span>
        )}
      </div>
      <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs" data-testid="fb-dup-score">
        <div className="flex items-center gap-1">
          <Images size={13} className="text-ink/45" aria-hidden="true" />
          <dt className="text-ink/50">Fotos:</dt>
          <dd className="font-semibold">{score.photos}</dd>
        </div>
        <div className="flex items-center gap-1">
          <ListChecks size={13} className="text-ink/45" aria-hidden="true" />
          <dt className="text-ink/50">Datos:</dt>
          <dd className="font-semibold">
            {score.filled} de {score.total}
            {score.missing.length > 0 && <span className="font-normal text-ink/50"> (falta {score.missing.join(', ')})</span>}
          </dd>
        </div>
        <div className="flex items-center gap-1">
          <Calendar size={13} className="text-ink/45" aria-hidden="true" />
          <dt className="text-ink/50">{c.source === 'post' ? 'Publicada:' : 'Leída:'}</dt>
          <dd className="font-semibold">{fmtDate(score.date)}</dd>
        </div>
        <div className="flex items-center gap-1">
          <dt className="text-ink/50">Precio:</dt>
          <dd className="font-semibold">{c.price != null ? `Bs ${Number(c.price).toFixed(2)}` : '—'}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2 text-sm">
        {discarded ? (
          <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={busy} onClick={() => onRestore(m)} data-testid="fb-dup-restore">
            <RotateCcw size={14} aria-hidden="true" /> Restaurar
          </button>
        ) : imported ? (
          <span className="text-xs text-ink/55">
            Ya importada · <Link to={`/admin/productos?buscar=${encodeURIComponent(c.name || '')}`} className="text-coral-700 underline">Ver en Productos</Link>
          </span>
        ) : (
          <>
            {!c.duplicate_resolved_at && (
              <button type="button" className="btn-primary px-3 py-1.5 text-xs" disabled={busy} onClick={() => onConfirm(m)} data-testid="fb-dup-confirm">
                <CheckCircle2 size={14} aria-hidden="true" /> Confirmar para importar
              </button>
            )}
            {others > 0 && (
              <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={busy} onClick={() => onKeepOnly(m)} data-testid="fb-dup-keeponly">
                <Star size={14} aria-hidden="true" /> Quedarme solo con esta
              </button>
            )}
            <button type="button" className="btn-secondary px-3 py-1.5 text-xs text-coral-700" disabled={busy} onClick={() => onDiscard(m)} data-testid="fb-dup-discard">
              <Ban size={14} aria-hidden="true" /> Descartar por duplicado
            </button>
            <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={busy} onClick={() => onExclude(m)} data-testid="fb-dup-exclude" title="Saca esta ficha del grupo: no es el mismo producto">
              <LogOut size={14} aria-hidden="true" /> No pertenece a este grupo
            </button>
            <button type="button" className="inline-flex items-center gap-1 px-2 text-xs font-semibold text-coral-700 hover:underline" disabled={busy} onClick={() => onEdit(m)}>
              <Pencil size={14} aria-hidden="true" /> {c.reviewed_at ? 'Editar revisión' : 'Revisar'}
            </button>
          </>
        )}
      </div>
      {children}
    </li>
  )
}

export default function DuplicatesPanel({ initialQuery = '' }) {
  const [state, setState] = useState('pending')
  const [scope, setScope] = useState('all')
  const [q, setQ] = useState(initialQuery)
  const [query, setQuery] = useState(initialQuery)
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [related, setRelated] = useState(new Map())
  const [targets, setTargets] = useState(new Map())
  const [categories, setCategories] = useState([])
  const [editing, setEditing] = useState(null)
  const [dupIndex, setDupIndex] = useState(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      let res = await loadDuplicateGroups({ state, scope, q: query, page })
      // V7-M5d (punto 3): los grupos encontrados quedan fijos en el servidor; desde ahí no se deshacen al cambiar
      // el nombre de una ficha, solo con «No pertenece a este grupo».
      if (res.toPin?.length) {
        const r = await metaCandidates({ action: 'dup-pin', groups: res.toPin.slice(0, 300) }).catch(() => null)
        if (r?.pinned) res = await loadDuplicateGroups({ state, scope, q: query, page })
      }
      setData(res)
      const ids = res.groups.flatMap((g) => g.members.map((m) => m.c.id))
      setRelated(await loadRelatedLinks(ids).catch(() => new Map()))
      setTargets(await loadDuplicateTargets(res.groups.flatMap((g) => g.members.map((m) => m.c.duplicate_of))).catch(() => new Map()))
      setDupIndex(await loadDuplicateIndex().catch(() => null))
    } catch (e) {
      console.error(e)
      setError(
        /dup_group_id|dup_excluded|description_emojis/.test(e?.message || '')
          ? 'Falta ejecutar la migración 027_v7_meta_groups_emojis.sql en Supabase.'
          : /discard_reason|duplicate_|dup_discarded/.test(e?.message || '')
            ? 'Falta ejecutar la migración 025_v7_meta_duplicates.sql en Supabase.'
            : 'No se pudieron cargar los posibles duplicados.',
      )
    }
  }, [state, scope, query, page])

  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    loadCategories().then(setCategories).catch(() => setCategories([]))
  }, [])
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(q)
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  const run = async (fn, okText) => {
    setBusy(true)
    try {
      const r = await fn()
      if (okText) toast.success(typeof okText === 'function' ? okText(r) : okText)
      return r
    } catch (e) {
      toast.error(CALL_ERRORS[e.code] || e.message || 'No se pudo aplicar')
      return null
    } finally {
      setBusy(false)
      await load()
    }
  }

  const confirmText = (m, r) =>
    m.c.source === 'post'
      ? `Confirmada para importar. ${r?.structure ? `Publicación confirmada como «${STRUCTURE_OPTIONS.find((o) => o.id === r.structure)?.label}».` : ''}`
      : 'Confirmada para importar: el producto queda en «Relacionados» del Catálogo.'

  const onConfirm = (m) => run(() => metaCandidates({ action: 'duplicate-confirm', id: m.c.id }), (r) => confirmText(m, r))
  const onDiscard = (group) => (m) =>
    run(
      () => metaCandidates({ action: 'duplicate-discard', id: m.c.id, of: keepTargetFor(group, m.c.id) }),
      `Descartada por duplicado: está en «Descartados por duplicado» de ${m.c.source === 'catalog' ? 'Catálogo' : 'Publicaciones'}.`,
    )
  const onKeepOnly = (group) => async (m) => {
    const rest = group.members.filter((x) => x.c.id !== m.c.id && x.c.status !== 'discarded' && x.c.status !== 'imported')
    if (!window.confirm(`¿Quedarte con la ficha de ${m.c.source === 'catalog' ? 'Catálogo' : 'Publicaciones'} y descartar por duplicado las otras ${rest.length}? Podrás restaurarlas.`)) return
    await run(async () => {
      const r = await metaCandidates({ action: 'duplicate-confirm', id: m.c.id })
      for (const x of rest) if (x.item?.id !== m.item?.id) await metaCandidates({ action: 'duplicate-discard', id: x.c.id, of: m.c.id })
      return r
    }, `Listo: te quedas con esta ficha y ${rest.length} quedan descartadas por duplicado.`)
  }
  // V7-M5d (punto 2): «No pertenece a este grupo» (con Deshacer)
  const onExclude = (group) => async (m) => {
    let groupId = group.groupId
    if (!groupId) {
      const r = await metaCandidates({ action: 'dup-pin', groups: [group.members.map((x) => x.c.id)] }).catch(() => null)
      groupId = r?.groups?.[0]?.group
    }
    if (!groupId) return toast.error('No se pudo sacar la ficha del grupo. Vuelve a intentarlo.')
    await run(
      () => metaCandidates({ action: 'dup-exclude', id: m.c.id, group: groupId }),
      null,
    )
    toast(
      (t) => (
        <span className="flex items-center gap-3 text-sm">
          «{m.c.name || 'Sin nombre'}» salió del grupo.
          <button
            type="button"
            className="font-semibold text-coral-700 underline"
            onClick={async () => {
              toast.dismiss(t.id)
              await run(() => metaCandidates({ action: 'dup-include', id: m.c.id, group: groupId }), 'La ficha volvió al grupo.')
            }}
          >
            Deshacer
          </button>
        </span>
      ),
      { duration: 8000 },
    )
  }
  const onEmojis = (c, value) => run(() => metaCandidates({ action: 'candidate-emojis', id: c.id, value }), value ? 'Se importará con emojis.' : 'Se importará sin emojis.')
  const onRestore = (m) => run(() => metaCandidates({ action: 'duplicate-restore', id: m.c.id }), 'Ficha restaurada.')
  const onStructure = (item, value) =>
    run(async () => {
      await metaCandidates({ action: 'structure', items: [{ id: item.id, value }] })
      await runDetectLoop({ source: 'post', call: metaCandidates })
    }, value ? 'Publicación confirmada.' : 'Vuelve a la detección automática.')
  const onOverride = (item, value) =>
    run(async () => {
      await metaCandidates({ action: 'override', items: [{ id: item.id, value }] })
      await runDetectLoop({ source: 'catalog', call: metaCandidates })
    }, value === 'discard' ? 'Producto descartado del catálogo.' : 'Listo.')

  const totals = data?.totals
  return (
    <div className="space-y-6" data-testid="fb-duplicates">
      <section className="card space-y-2 p-5 text-sm text-ink/70">
        <p className="flex items-start gap-2">
          <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            Aquí se juntan las fichas con el <strong>mismo nombre o uno muy parecido</strong> que vienen de distintas publicaciones y del catálogo. Compara
            fotos, datos y fecha; la <strong>Recomendada</strong> es la más completa (luego la de más fotos y la más reciente). Al
            descartar una por duplicado pasa a «Descartados por duplicado» de su pestaña. Se agrupan los nombres que comparten
            la mayor parte de sus palabras, aunque no sean idénticos. Un grupo ya encontrado no se deshace aunque cambies el
            nombre de una ficha: para sacarla, usa «No pertenece a este grupo». La ficha del catálogo
            muestra «Ver en Facebook» de la publicación del mismo producto.
          </span>
        </p>
      </section>

      <div className="flex flex-wrap gap-1 rounded-full bg-ink/5 p-1 sm:w-fit" role="group" aria-label="Estado de los duplicados" data-testid="fb-dup-state">
        {DUP_STATES.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={state === f.id}
            onClick={() => {
              setState(f.id)
              setPage(1)
            }}
            className={`whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold transition ${state === f.id ? 'bg-white text-ink shadow-sm' : 'text-ink/60 hover:text-ink'}`}
          >
            {f.label}
            {totals ? ` (${totals[f.id === 'pending' ? 'pending' : 'done']})` : ''}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs" role="group" aria-label="Origen de las fichas" data-testid="fb-dup-scope">
        <span className="text-ink/50">Mostrar:</span>
        {DUP_SCOPES.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={scope === f.id}
            onClick={() => {
              setScope(f.id)
              setPage(1)
            }}
            className={`rounded-full px-3 py-1 font-semibold transition ${scope === f.id ? 'bg-navy-500 text-white' : 'bg-ink/5 text-ink/60 hover:text-ink'}`}
          >
            {f.label}
          </button>
        ))}
      </div>
      <label className="relative block">
        <span className="sr-only">Buscar por nombre</span>
        <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/40" aria-hidden="true" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre…" className="input-field pl-10" data-testid="fb-dup-search" />
      </label>

      {error && (
        <p role="alert" className="card p-4 text-sm text-coral-700">
          {error}
        </p>
      )}
      {!data && !error && <Spinner label="Buscando posibles duplicados…" />}
      {data && (
        <>
          <p className="text-sm text-ink/60" data-testid="fb-dup-count">
            {data.count} {data.count === 1 ? 'producto con posibles duplicados' : 'productos con posibles duplicados'}
          </p>
          {data.groups.length === 0 ? (
            <p className="card p-6 text-center text-sm text-ink/60">{state === 'pending' ? 'No hay posibles duplicados por decidir con este filtro.' : 'Aún no resolviste duplicados con este filtro.'}</p>
          ) : (
            <div className="space-y-5">
              {data.groups.map((g) => {
                const n = { post: 0, catalog: 0 }
                g.members.forEach((m) => (n[m.c.source] = (n[m.c.source] || 0) + 1))
                return (
                  <section key={g.key} className="card space-y-3 p-4 sm:p-5" aria-label={`Posibles duplicados de ${g.name}`} data-testid="fb-dup-group">
                    <header className="flex flex-wrap items-center gap-2">
                      <Copy size={18} className="text-coral-700" aria-hidden="true" />
                      <h3 className="font-display text-lg font-semibold">{g.name}</h3>
                      <span className="text-sm text-ink/55">
                        {g.members.length} fichas · {[n.post && `${n.post} de Publicaciones`, n.catalog && `${n.catalog} del Catálogo`].filter(Boolean).join(' · ')}
                      </span>
                      {g.inStore && <span className="rounded-full bg-coral-100 px-2 py-0.5 text-[11px] font-bold text-coral-700">Ya existe en la tienda</span>}
                    </header>
                    <ul className="space-y-3">
                      {g.members.map((m) => (
                        <Member key={m.c.id} group={g} m={m} busy={busy} onConfirm={onConfirm} onDiscard={onDiscard(g)} onKeepOnly={onKeepOnly(g)} onRestore={onRestore} onExclude={onExclude(g)} onEdit={(x) => setEditing({ candidate: x.c, item: x.item })}>
                          {m.item && (
                            <ul>
                              <ItemRow
                                item={m.item}
                                source={m.c.source}
                                candidates={[m.c]}
                                onOverride={m.c.source === 'catalog' ? onOverride : null}
                                onStructure={m.c.source === 'post' ? onStructure : null}
                                onEdit={(c, item) => setEditing({ candidate: c, item })}
                                onReload={load}
                                related={related.get(m.c.id)}
                                dupTargets={targets}
                                dupIndex={dupIndex}
                                onEmojis={onEmojis}
                              />
                            </ul>
                          )}
                        </Member>
                      ))}
                    </ul>
                  </section>
                )
              })}
            </div>
          )}
          {data.pages > 1 && (
            <nav aria-label="Paginación de duplicados" className="flex items-center justify-center gap-3 pt-2">
              <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Anterior
              </button>
              <span className="text-sm text-ink/60">
                Página {page} de {data.pages}
              </span>
              <button type="button" className="btn-secondary" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>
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
          }}
        />
      )}
    </div>
  )
}
