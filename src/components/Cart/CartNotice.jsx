import React from 'react'
import { AlertTriangle } from 'lucide-react'
import { useCart } from '../../context/CartContext.jsx'

// Aviso de cambios detectados al revalidar el carrito (precios, stock, productos no disponibles).
export default function CartNotice({ changes, blocked, verifyFailed, onDismiss }) {
  const { removeItem } = useCart()
  if (!changes.length && !blocked.length && !verifyFailed) return null

  return (
    <div role="alert" className="mb-5 rounded-2xl border-2 border-sun-400 bg-sun-50 p-4 text-sm">
      <div className="flex items-start gap-3">
        <AlertTriangle size={18} className="mt-0.5 shrink-0 text-sun-600" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-2">
          {changes.length > 0 && (
            <>
              <p className="font-semibold">Actualizamos tu carrito. Revisa el nuevo total antes de continuar.</p>
              <ul className="list-disc space-y-1 pl-5 text-ink/80">
                {changes.map((c, i) => (
                  <li key={`${c.key}-${c.kind}-${i}`}>{c.message}</li>
                ))}
              </ul>
            </>
          )}
          {blocked.length > 0 && (
            <div>
              <p className="font-semibold">
                Quita los productos no disponibles para poder continuar:
              </p>
              <ul className="mt-1 space-y-1">
                {blocked.map((i) => (
                  <li key={`${i.id}-${i.variant}`} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 break-words">{i.name}{i.variant ? ` (${i.variant})` : ''}</span>
                    <button type="button" onClick={() => removeItem(i)} className="shrink-0 text-xs font-bold text-coral-600 underline">
                      Quitar
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {verifyFailed && !changes.length && !blocked.length && (
            <p className="text-ink/70">No pudimos verificar los precios más recientes. Revisa tu conexión.</p>
          )}
          {changes.length > 0 && (
            <button type="button" onClick={onDismiss} className="text-xs font-bold text-ink/60 underline">
              Entendido
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
