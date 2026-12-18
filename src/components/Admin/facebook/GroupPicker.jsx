import React, { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Search, Copy, X, Plus, Users } from 'lucide-react'
import Modal from '../../UI/Modal.jsx'
import Spinner from '../../UI/Spinner.jsx'
import { metaCandidates } from '../../../lib/metaApi.js'
import { loadGroupPicker, rankByName, nameKey, SCOPE_LABEL, scopeOfSources } from '../../../lib/metaSources.js'
import { CALL_ERRORS } from './ConnectionPanel.jsx'

// V7-M5e (punto 1) — «Agrupar a duplicados»: suma esta ficha a un grupo de posibles duplicados ya encontrado, o crea
// uno nuevo con otra ficha. El grupo aparece en «Posibles duplicados» con el filtro que le toca según el origen de sus
// fichas (Entre publicaciones y catálogo / Solo publicaciones / Solo catálogo).
const PAGE = 12

export default function GroupPicker({ candidate, onClose, onDone }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [more, setMore] = useState({ groups: PAGE, singles: PAGE })

  useEffect(() => {
    loadGroupPicker(candidate)
      .then(setData)
      .catch((e) => {
        console.error(e)
        setError(/dup_group_id|dup_excluded/.test(e?.message || '') ? 'Falta ejecutar la migración 027_v7_meta_groups_emojis.sql en Supabase.' : 'No se pudieron cargar los grupos.')
      })
  }, [candidate])

  const { groups, singles } = useMemo(() => {
    if (!data) return { groups: [], singles: [] }
    const qk = nameKey(q)
    const match = (names) => !qk || names.some((n) => nameKey(n).includes(qk))
    const gs = data.groups.filter((g) => !g.hasCand && match(g.names))
    const ss = data.singles.filter((s) => match([s.name]))
    return { groups: rankByName(candidate.name, gs), singles: rankByName(candidate.name, ss) }
  }, [data, q, candidate])
  const current = data?.groups.find((g) => g.hasCand)

  const join = async (body, okText) => {
    setBusy(true)
    try {
      await metaCandidates({ action: 'dup-join', id: candidate.id, ...body })
      toast.success(okText)
      onDone?.()
    } catch (e) {
      toast.error(CALL_ERRORS[e.code] || e.message || 'No se pudo agrupar')
    } finally {
      setBusy(false)
    }
  }
  const joinGroup = async (g) => {
    let group = g.groupId
    if (!group) {
      // Grupo encontrado pero aún sin fijar: se fija primero
      const r = await metaCandidates({ action: 'dup-pin', groups: [g.memberIds] }).catch(() => null)
      group = r?.groups?.[0]?.group
    }
    if (!group) return join({ with: g.memberIds.slice(0, 1) }, `Agregada al grupo «${g.name}».`)
    return join({ group }, `Agregada al grupo «${g.name}» (${SCOPE_LABEL[scopeOfSources([...g.sources, candidate.source])]}).`)
  }
  const createWith = (s) =>
    join({ with: [s.id] }, `Grupo creado con «${s.name}» (${SCOPE_LABEL[scopeOfSources([s.source, candidate.source])]}). Lo verás en «Posibles duplicados».`)

  return (
    <Modal onClose={onClose} labelledBy="gp-title" size="max-w-2xl">
      <div className="flex max-h-[85vh] flex-col" data-testid="fb-group-picker">
        <header className="flex items-start justify-between gap-3 border-b border-ink/10 p-5">
          <div>
            <h2 id="gp-title" className="font-display text-lg font-semibold">
              Agrupar a duplicados
            </h2>
            <p className="text-sm text-ink/60">
              «{candidate.name || 'Sin nombre'}» · {candidate.source === 'catalog' ? 'Catálogo' : 'Publicaciones'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-2 hover:bg-ink/5" aria-label="Cerrar">
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="space-y-4 overflow-y-auto p-5">
          {current && (
            <p className="rounded-2xl bg-mint-100/60 p-3 text-sm" data-testid="gp-current">
              Ya está en el grupo «{current.name}» ({current.count} fichas). Si eliges otro, pasa a ese grupo.
            </p>
          )}
          <label className="relative block">
            <span className="sr-only">Buscar por nombre</span>
            <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/40" aria-hidden="true" />
            <input data-autofocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar grupo o ficha por nombre…" className="input-field pl-10" data-testid="gp-search" />
          </label>
          {error && (
            <p role="alert" className="text-sm text-coral-700">
              {error}
            </p>
          )}
          {!data && !error && <Spinner label="Cargando grupos…" />}
          {data && (
            <>
              <section aria-labelledby="gp-groups">
                <h3 id="gp-groups" className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <Users size={15} aria-hidden="true" /> Agregar a un grupo ya encontrado ({groups.length})
                </h3>
                {groups.length === 0 ? (
                  <p className="text-sm text-ink/50">No hay grupos con ese nombre.</p>
                ) : (
                  <ul className="space-y-2">
                    {groups.slice(0, more.groups).map((g) => (
                      <li key={g.key + (g.groupId || '')} className="flex flex-wrap items-center gap-2 rounded-2xl border border-ink/10 p-3" data-testid="gp-group">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold">{g.name}</p>
                          <p className="text-xs text-ink/55">
                            {g.count} fichas · {SCOPE_LABEL[g.scope]}
                            {g.names.length > 1 && <> · también «{g.names.slice(1, 3).join('», «')}»</>}
                          </p>
                        </div>
                        <button type="button" className="btn-primary px-3 py-1.5 text-xs" disabled={busy} onClick={() => joinGroup(g)} data-testid="gp-join">
                          <Copy size={14} aria-hidden="true" /> Agregar a este grupo
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {groups.length > more.groups && (
                  <button type="button" className="mt-2 text-sm font-semibold text-coral-700 hover:underline" onClick={() => setMore((m) => ({ ...m, groups: m.groups + PAGE }))}>
                    Ver más grupos
                  </button>
                )}
              </section>
              <section aria-labelledby="gp-new">
                <h3 id="gp-new" className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <Plus size={15} aria-hidden="true" /> Crear un grupo nuevo con otra ficha
                </h3>
                <ul className="space-y-2">
                  {singles.slice(0, more.singles).map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-ink/10 p-3" data-testid="gp-single">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${s.source === 'catalog' ? 'bg-mint-100 text-[#2B7A5C]' : 'bg-navy-500 text-white'}`}>
                        {s.source === 'catalog' ? 'Catálogo' : 'Publicaciones'}
                      </span>
                      <p className="min-w-0 flex-1 truncate text-sm">{s.name}</p>
                      <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={busy} onClick={() => createWith(s)} data-testid="gp-create">
                        Crear grupo con esta
                      </button>
                    </li>
                  ))}
                </ul>
                {singles.length > more.singles && (
                  <button type="button" className="mt-2 text-sm font-semibold text-coral-700 hover:underline" onClick={() => setMore((m) => ({ ...m, singles: m.singles + PAGE }))}>
                    Ver más fichas
                  </button>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}
