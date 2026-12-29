import React, { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import Modal from '../UI/Modal.jsx'
import CartIcon from '../UI/CartIcon.jsx'
import { useAddToCart } from '../../hooks/useAddToCart.js'

// Diálogo que aparece al agregar desde el catálogo un producto con varias variantes.
// No se agrega ninguna variante por defecto: hay que elegir una (o ir al detalle).
// V7 · FASE 3: también lo usa el detalle del producto, con su «Cantidad de pedido» (quantity) y sin «Ver más»
// (showDetailsLink = false), porque ya se está en el detalle. Desde las fichas se usa igual que antes.
export default function VariantDialog({ product, variants, onClose, quantity = 1, showDetailsLink = true }) {
  const [selected, setSelected] = useState('')
  const addFromCatalog = useAddToCart()
  const titleId = useId()
  const groupId = useId()

  const handleAdd = () => {
    if (!selected) return
    if (addFromCatalog(product, selected, quantity)) onClose()
  }

  return (
    <Modal onClose={onClose} labelledBy={titleId} size="max-w-md">
      <div className="flex items-start justify-between gap-3">
        <h2 id={titleId} className="font-display text-lg font-bold leading-snug">
          {product.name}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-ink/5"
        >
          <X size={18} />
        </button>
      </div>

      <p className="mt-3 text-sm text-ink/70">
        {showDetailsLink
          ? 'Existe más variantes de este producto que elegiste, ¿quieres ver más variantes para elegir?'
          : 'Este producto tiene varias variantes: elige una para agregarla al carrito.'}
        {quantity > 1 && (
          <span className="mt-1 block font-semibold text-ink/80" data-testid="variant-dialog-qty">
            Cantidad de pedido: {quantity}
          </span>
        )}
      </p>

      <div className="mt-4" role="radiogroup" aria-labelledby={groupId}>
        <p id={groupId} className="mb-2 text-sm font-semibold">
          Elige una variante
        </p>
        <div className="flex flex-wrap gap-2">
          {variants.map((opt) => (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={selected === opt}
              onClick={() => setSelected(opt)}
              className={`rounded-full border-2 px-4 py-1.5 text-sm transition ${
                selected === opt
                  ? 'border-coral-500 bg-coral-500 text-white'
                  : 'border-ink/10 hover:border-coral-400'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        {showDetailsLink && (
          <Link
            to={`/producto/${product.id}`}
            onClick={onClose}
            className="btn-secondary flex-1"
            data-autofocus
          >
            Ver más
          </Link>
        )}
        <button
          type="button"
          onClick={handleAdd}
          disabled={!selected}
          className="btn-primary flex-1"
        >
          <CartIcon size={16} /> Agregar al carrito
        </button>
      </div>
      {!selected && (
        <p className="mt-2 text-center text-xs text-ink/50">
          Selecciona una variante para agregarla al carrito.
        </p>
      )}
    </Modal>
  )
}
