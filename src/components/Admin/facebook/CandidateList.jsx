import React from 'react'
import { formatProductAge } from '../../../lib/ageGroups.js'
import { PackageSearch, Pencil, Ban, RotateCcw, Plus, CheckCircle2, Copy } from 'lucide-react'
import { CANDIDATE_STATUS, ISSUE_LABELS, SOURCE_LABEL } from '../../../lib/metaSources.js'
import SafeImg from './SafeImg.jsx'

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
              <SafeImg src={m?.src || (id.startsWith('g:') ? null : undefined)} className="h-12 w-12 rounded-lg" label={false} />
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// V7-M5b — «Posible duplicado» abre la pestaña de duplicados; «Descartada por duplicado de …» con Restaurar.
// V7-M5d: «Descripción: Con emojis / Sin emojis» en cada ficha (onEmojis).
// V7-M5e: «Agrupar a duplicados» (onGroup) en cada ficha; una ficha importada cuyo producto se eliminó vuelve a ser editable.
export default function CandidateList({ candidates, media, unassigned = [], onEdit, onDiscard, onAdd, duplicates, dupTargets, onShowDuplicates, onEmojis, onGroup }) {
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
  const activeCount = candidates.filter((c) => c.status !== 'discarded').length
  const dupCount = candidates.filter((c) => c.status === 'discarded' && c.discard_reason === 'duplicate').length
  const discardedCount = candidates.length - activeCount - dupCount
  return (
    <div className="space-y-3" data-testid="fb-candidates">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <PackageSearch size={16} aria-hidden="true" /> {activeCount === 1 ? '1 producto para revisar' : `${activeCount} productos para revisar`}
        {dupCount > 0 && <span className="text-xs font-normal text-ink/50">(+ {dupCount} descartado{dupCount === 1 ? '' : 's'} por duplicado)</span>}
        {discardedCount > 0 && <span className="text-xs font-normal text-ink/50">(+ {discardedCount} descartado{discardedCount === 1 ? '' : 's'})</span>}
        {candidates[0]?.kind === 'set' && <span className="rounded-full bg-ink/5 px-2 py-0.5 text-xs font-normal">colección que no se vende por separado</span>}
      </h3>
      <ul className="grid gap-3 lg:grid-cols-2">
        {candidates.map((c) => {
          const st = c.status === 'discarded' && c.discard_reason === 'duplicate' ? { label: 'Descartada por duplicado', cls: 'bg-ink/10 text-ink/60' } : CANDIDATE_STATUS[c.status] || CANDIDATE_STATUS.needs_review
          const dup = duplicates?.(c)
          const target = c.duplicate_of ? dupTargets?.get(c.duplicate_of) : null
          return (
            <li key={c.id} className={`space-y-2 rounded-2xl border bg-white p-3 ${c.status === 'discarded' ? 'border-ink/5 opacity-60' : 'border-ink/10'}`} data-testid="fb-candidate">
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold leading-snug">{c.name || <span className="italic text-ink/45">Sin nombre</span>}</p>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${st.cls}`}>{st.label}</span>
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                <dt className="text-ink/50">Precio</dt>
                <dd className={c.price == null ? 'italic text-ink/45' : 'font-semibold text-coral-700'}>{money(c.price) || 'No figura en el texto'}</dd>
                {formatProductAge(c) && (
                  <>
                    <dt className="text-ink/50">Edad</dt>
                    <dd>{formatProductAge(c)}</dd>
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
                <p className="flex flex-wrap items-center gap-1 text-[11px] font-semibold text-coral-700" data-testid="fb-duplicate">
                  <Copy size={12} aria-hidden="true" /> Posible duplicado: {[dup.inStore && 'ya existe en la tienda', dup.otherCandidates && `se repite en ${dup.otherCandidates} ficha(s) más`].filter(Boolean).join(' · ')}
                  {onShowDuplicates && dup.otherCandidates > 0 && (
                    <button type="button" onClick={() => onShowDuplicates(c)} className="ml-1 underline hover:text-coral-500" data-testid="fb-show-dups">
                      Ver y decidir
                    </button>
                  )}
                </p>
              )}
              {c.status === 'discarded' && c.discard_reason === 'duplicate' && (
                <p className="text-[11px] text-ink/60" data-testid="fb-dup-of">
                  {target ? (
                    <>
                      Duplicado de «{target.name || 'Sin nombre'}» · {target.source === 'catalog' ? 'producto del Catálogo' : 'ficha de Publicaciones'}
                    </>
                  ) : (
                    'Descartada por duplicado'
                  )}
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
              {c.status !== 'imported' && c.imported_at && (
                <p className="text-[11px] font-semibold text-navy-500" data-testid="fb-reimport-note">
                  Se importó el {new Date(c.imported_at).toLocaleDateString('es-BO')} y luego se eliminó de Productos: puedes corregirla y volver a importarla (sus fotos se reutilizan si siguen en el Storage; si se eliminaron con el producto, se vuelven a copiar desde Facebook).
                </p>
              )}
              {(onEdit || onDiscard || onGroup) && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-ink/5 pt-2 text-sm">
                  {onEdit && c.status !== 'discarded' && !(c.status === 'imported' && c.product_id) && (
                    <button type="button" onClick={() => onEdit(c)} className="inline-flex items-center gap-1 font-semibold text-coral-700 hover:underline" data-testid="fb-candidate-edit">
                      <Pencil size={14} aria-hidden="true" /> {c.reviewed_at ? 'Editar revisión' : 'Revisar'}
                    </button>
                  )}
                  {onGroup && c.status !== 'discarded' && (
                    <button type="button" onClick={() => onGroup(c)} className="inline-flex items-center gap-1 text-ink/60 hover:underline" data-testid="fb-candidate-group">
                      <Copy size={14} aria-hidden="true" /> Agrupar a duplicados
                    </button>
                  )}
                  {onDiscard && !(c.status === 'imported' && c.product_id) && (
                    <button type="button" onClick={() => onDiscard(c, c.status !== 'discarded')} className="inline-flex items-center gap-1 text-ink/60 hover:underline" data-testid="fb-candidate-discard">
                      {c.status === 'discarded' ? <RotateCcw size={14} aria-hidden="true" /> : <Ban size={14} aria-hidden="true" />} {c.status === 'discarded' ? 'Restaurar' : 'Descartar'}
                    </button>
                  )}
                  {onEmojis && c.status !== 'discarded' && !(c.status === 'imported' && c.product_id) && (
                    <span className="ml-auto inline-flex items-center gap-1 text-xs" role="group" aria-label={`Emojis en la descripción de ${c.name || 'este producto'}`} data-testid="fb-candidate-emojis">
                      <span className="text-ink/50">Descripción:</span>
                      {[
                        { v: true, label: 'Con emojis' },
                        { v: false, label: 'Sin emojis' },
                      ].map((o) => (
                        <button
                          key={String(o.v)}
                          type="button"
                          aria-pressed={(c.description_emojis !== false) === o.v}
                          onClick={() => (c.description_emojis !== false) !== o.v && onEmojis(c, o.v)}
                          className={`rounded-full px-2 py-0.5 font-semibold transition ${(c.description_emojis !== false) === o.v ? 'bg-navy-500 text-white' : 'bg-ink/5 text-ink/60 hover:text-ink'}`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </span>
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
