import React from 'react'
import { PackageSearch, ImageOff, Pencil, Ban, RotateCcw, Plus, CheckCircle2, Copy } from 'lucide-react'
import { CANDIDATE_STATUS, ISSUE_LABELS } from '../../../lib/metaSources.js'

// V7-M3 — Productos detectados en una publicación (o producto del catálogo).
// V7-M4 — «Revisar» abre la ficha (CandidateEditor); «Descartar» / «Restaurar»; «Agregar producto» a mano.
const money = (v) => (v == null ? null : `Bs ${Number(v).toFixed(2)}`)

function PhotoStrip({ ids, media, label }) {
  if (!ids?.length) return null
  const byId = new Map((media || []).map((m) => [m.id, m]))
  return (
    <div>
      <p className="mb-1 text-[11px] font-semibold text-ink/50">{label}</p>
      <ul className="flex flex-wrap gap-1.5">
        {ids.map((id) => {
          const m = byId.get(id)
          return (
            <li key={id}>
              {m?.src ? (
                <img src={m.src} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-12 w-12 rounded-lg bg-ink/5 object-cover" />
              ) : (
                <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-ink/5 text-ink/30">
                  <ImageOff size={14} aria-hidden="true" />
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export default function CandidateList({ candidates, media, unassigned = [], onEdit, onDiscard, onAdd, duplicates }) {
  if (!candidates) return null
  const addButton = onAdd && (
    <button type="button" onClick={onAdd} className="inline-flex items-center gap-1 text-sm font-semibold text-coral-700 hover:underline" data-testid="fb-candidate-add">
      <Plus size={14} aria-hidden="true" /> Agregar producto a mano
    </button>
  )
  if (!candidates.length)
    return (
      <div className="space-y-2">
        <p className="flex items-center gap-2 rounded-2xl bg-ink/5 p-3 text-sm text-ink/60" data-testid="fb-candidates-none">
          <PackageSearch size={16} aria-hidden="true" /> No se detectaron productos en esta publicación.
        </p>
        {addButton}
      </div>
    )
  return (
    <div className="space-y-3" data-testid="fb-candidates">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <PackageSearch size={16} aria-hidden="true" /> {candidates.length === 1 ? '1 producto detectado' : `${candidates.length} productos detectados`}
        {candidates[0]?.kind === 'set' && <span className="rounded-full bg-ink/5 px-2 py-0.5 text-xs font-normal">colección que no se vende por separado</span>}
      </h3>
      <ul className="grid gap-3 lg:grid-cols-2">
        {candidates.map((c) => {
          const st = CANDIDATE_STATUS[c.status] || CANDIDATE_STATUS.needs_review
          const dup = duplicates?.(c)
          return (
            <li key={c.id} className={`space-y-2 rounded-2xl border bg-white p-3 ${c.status === 'discarded' ? 'border-ink/5 opacity-60' : 'border-ink/10'}`} data-testid="fb-candidate">
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold leading-snug">{c.name || <span className="italic text-ink/45">Sin nombre</span>}</p>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${st.cls}`}>{st.label}</span>
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                <dt className="text-ink/50">Precio</dt>
                <dd className={c.price == null ? 'italic text-ink/45' : 'font-semibold text-coral-700'}>{money(c.price) || 'No figura en el texto'}</dd>
                {c.age_groups?.length > 0 && (
                  <>
                    <dt className="text-ink/50">Edad</dt>
                    <dd>{c.age_groups.join(' / ')}</dd>
                  </>
                )}
                {c.width_cm && c.length_cm && (
                  <>
                    <dt className="text-ink/50">Medidas</dt>
                    <dd>
                      {Number(c.width_cm)} × {Number(c.length_cm)} cm
                    </dd>
                  </>
                )}
                {c.category_hint && (
                  <>
                    <dt className="text-ink/50">Categoría sugerida</dt>
                    <dd>{c.category_hint}</dd>
                  </>
                )}
                {c.variant && (
                  <>
                    <dt className="text-ink/50">Variante</dt>
                    <dd>{c.variant}</dd>
                  </>
                )}
                <dt className="text-ink/50">Condición</dt>
                <dd>{c.condition}</dd>
              </dl>
              {c.reviewed_at && c.status !== 'discarded' && (
                <p className="flex items-center gap-1 text-[11px] font-semibold text-[#2B7A5C]">
                  <CheckCircle2 size={12} aria-hidden="true" /> Revisado{c.origin === 'manual' ? ' · agregado a mano' : ''}
                </p>
              )}
              {dup && (
                <p className="flex items-center gap-1 text-[11px] font-semibold text-coral-700" data-testid="fb-duplicate">
                  <Copy size={12} aria-hidden="true" /> Posible duplicado: {[dup.inStore && 'ya existe en la tienda', dup.otherCandidates && `se repite en ${dup.otherCandidates} ficha(s) más`].filter(Boolean).join(' · ')}
                </p>
              )}
              {c.issues?.length > 0 && (
                <ul className="flex flex-wrap gap-1" aria-label="Pendientes">
                  {c.issues.map((i) => (
                    <li key={i} className="rounded-full bg-ink/5 px-2 py-0.5 text-[11px] text-ink/70">
                      {ISSUE_LABELS[i] || i}
                    </li>
                  ))}
                </ul>
              )}
              <PhotoStrip ids={c.photo_ids} media={media} label="Fotos asignadas" />
              <PhotoStrip ids={c.suggested_photo_ids} media={media} label="Foto sugerida (por orden, a confirmar)" />
              {(onEdit || onDiscard) && c.status !== 'imported' && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-ink/5 pt-2 text-sm">
                  {onEdit && c.status !== 'discarded' && (
                    <button type="button" onClick={() => onEdit(c)} className="inline-flex items-center gap-1 font-semibold text-coral-700 hover:underline" data-testid="fb-candidate-edit">
                      <Pencil size={14} aria-hidden="true" /> {c.reviewed_at ? 'Editar revisión' : 'Revisar'}
                    </button>
                  )}
                  {onDiscard && (
                    <button type="button" onClick={() => onDiscard(c, c.status !== 'discarded')} className="inline-flex items-center gap-1 text-ink/60 hover:underline" data-testid="fb-candidate-discard">
                      {c.status === 'discarded' ? <RotateCcw size={14} aria-hidden="true" /> : <Ban size={14} aria-hidden="true" />} {c.status === 'discarded' ? 'Restaurar' : 'Descartar'}
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {unassigned.length > 0 && candidates.length > 1 && (
        <PhotoStrip ids={unassigned} media={media} label={`Fotos sin asignar (${unassigned.length}): se eligen en «Revisar»`} />
      )}
      {addButton}
    </div>
  )
}
