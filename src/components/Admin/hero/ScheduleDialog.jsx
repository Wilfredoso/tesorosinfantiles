import React, { useId, useState } from 'react'
import { X } from 'lucide-react'
import Modal from '../../UI/Modal.jsx'
import ScheduleFields from './ScheduleFields.jsx'
import { buildSchedule, scheduleStateFrom, successorOptions } from '../../../lib/heroSchedule.js'

// «Programar…» desde la lista: elegir inicio, fin y qué se publica al terminar.
export default function ScheduleDialog({ slide, allSlides, onClose, onConfirm }) {
  const titleId = useId()
  const [state, setState] = useState(() => {
    const s = scheduleStateFrom(slide)
    return slide.status === 'published' && s.startMode === 'now' ? { ...s, startMode: 'scheduled' } : { ...s, startMode: s.startMode === 'keep' ? 'scheduled' : s.startMode === 'now' ? 'scheduled' : s.startMode }
  })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  const submit = async () => {
    const { errors: e, fields } = buildSchedule(state, slide)
    setErrors(e)
    if (Object.keys(e).length) return
    setBusy(true)
    setMessage(null)
    const result = await onConfirm(fields)
    setBusy(false)
    if (!result?.ok) setMessage(result?.message || 'No se pudo programar. Inténtalo nuevamente.')
  }

  return (
    <Modal onClose={onClose} labelledBy={titleId} size="max-w-lg" dismissible={!busy}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <h2 id={titleId} className="font-display text-lg font-bold">
          Programar «{slide.name || slide.title || 'sin nombre'}»
        </h2>
        <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-full p-2 hover:bg-ink/5">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <ScheduleFields state={state} onChange={setState} errors={errors} successors={successorOptions(allSlides, slide)} idPrefix="dlg" />
      {message && (
        <p role="alert" className="mt-3 text-sm font-semibold text-coral-700">
          {message}
        </p>
      )}
      <div className="mt-5 flex gap-3">
        <button type="button" onClick={onClose} disabled={busy} className="btn-secondary flex-1">
          Cancelar
        </button>
        <button type="button" onClick={submit} disabled={busy} className="btn-primary flex-1">
          {busy ? 'Guardando…' : state.startMode === 'scheduled' ? 'Programar publicación' : 'Publicar'}
        </button>
      </div>
    </Modal>
  )
}
