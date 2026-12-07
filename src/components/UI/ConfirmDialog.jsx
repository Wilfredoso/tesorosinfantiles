import React, { useRef, useState } from 'react'
import { AlertCircle } from 'lucide-react'
import Modal from './Modal.jsx'

// Confirmación para operaciones sensibles. `onConfirm` es async y devuelve { ok, message }:
// si falla, el diálogo permanece abierto mostrando el motivo (p. ej. stock insuficiente).
// El botón secundario dice "Volver" para no confundirse con la acción "Cancelar pedido".
export default function ConfirmDialog({ title, children, confirmLabel = 'Confirmar', onConfirm, onClose }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const busyRef = useRef(false)

  const handleConfirm = async () => {
    if (busyRef.current) return // impide doble clic
    busyRef.current = true
    setBusy(true)
    setError(null)
    let result
    try {
      result = await onConfirm()
    } catch (err) {
      console.error(err)
      result = { ok: false, message: 'Ocurrió un error inesperado. Inténtalo nuevamente.' }
    }
    busyRef.current = false
    setBusy(false)
    if (result?.ok) onClose()
    else setError(result?.message || 'No se pudo completar la operación.')
  }

  return (
    <Modal onClose={onClose} labelledBy="confirm-title" size="max-w-md" dismissible={!busy}>
      <h2 id="confirm-title" className="mb-3 font-display text-xl font-bold">
        {title}
      </h2>
      <div className="space-y-3 text-sm text-ink/80">{children}</div>

      {error && (
        <div role="alert" className="mt-4 flex gap-2 rounded-2xl border-2 border-coral-300 bg-coral-50 p-3 text-sm">
          <AlertCircle size={18} className="mt-0.5 shrink-0 text-coral-700" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}

      <div className="mt-6 flex gap-3">
        <button type="button" onClick={onClose} disabled={busy} data-autofocus className="btn-secondary flex-1">
          Volver
        </button>
        <button type="button" onClick={handleConfirm} disabled={busy} className="btn-primary flex-1">
          {busy ? 'Procesando…' : error ? 'Reintentar' : confirmLabel}
        </button>
      </div>
    </Modal>
  )
}
