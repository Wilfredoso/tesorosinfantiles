import React from 'react'
import { Minus, Plus, Trash2 } from 'lucide-react'
import { formatBs } from '../../lib/whatsapp'
import ConditionBadge from '../UI/ConditionBadge.jsx'
import PriceLine from './PriceLine.jsx'
import { useCart } from '../../context/CartContext.jsx'
import { maxForLine } from '../../lib/cartStock.js'

// Diseño apilado que funciona desde 320 px: imagen + datos arriba, y debajo cantidad y
// subtotal. El subtotal ahora se ve también en móvil (antes estaba oculto bajo 640 px).
export default function CartItemRow({ item }) {
  const { items, updateQuantity, removeItem } = useCart()
  // V7-3b: tope de esta línea = stock − lo que ocupan las otras variantes del mismo producto
  const lineMax = maxForLine(items, item)

  return (
    <div className={`flex gap-3 sm:gap-4 py-4 border-b border-ink/5 last:border-0 ${item.unavailable ? 'opacity-60' : ''}`}>
      <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-sun-50 overflow-hidden shrink-0">
        {item.image ? (
          <img src={item.image} alt={item.name} loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <div className="h-full w-full flex items-center justify-center text-ink/30 text-[10px] text-center">
            Sin imagen
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-display font-semibold leading-snug break-words line-clamp-2">{item.name}</p>
            {item.condition && (
              <div className="mt-1">
                <ConditionBadge condition={item.condition} />
              </div>
            )}
            {item.variant && <p className="text-xs text-ink/50 mt-1 break-words">Variante: {item.variant}</p>}
            <PriceLine item={item} className="mt-1 text-sm" />
            {item.unavailable && <p className="mt-1 text-xs font-bold text-coral-700">No disponible</p>}
          </div>

          <button
            onClick={() => removeItem(item)}
            className="h-9 w-9 shrink-0 flex items-center justify-center rounded-full text-ink/40 hover:text-coral-600 hover:bg-coral-50 transition"
            aria-label={`Eliminar ${item.name} del carrito`}
          >
            <Trash2 size={17} />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex items-center gap-2 rounded-full border border-ink/10 px-2 py-1">
            <button
              onClick={() => updateQuantity(item, item.quantity - 1)}
              disabled={item.unavailable || item.quantity <= 1}
              className="h-8 w-8 flex items-center justify-center rounded-full hover:bg-ink/5 disabled:opacity-30"
              aria-label="Disminuir cantidad"
            >
              <Minus size={14} />
            </button>
            <span className="w-6 text-center font-bold text-sm" aria-live="polite">
              {item.quantity}
            </span>
            <button
              onClick={() => updateQuantity(item, item.quantity + 1)}
              disabled={item.unavailable || item.quantity >= lineMax}
              className="h-8 w-8 flex items-center justify-center rounded-full hover:bg-ink/5 disabled:opacity-30"
              aria-label="Aumentar cantidad"
            >
              <Plus size={14} />
            </button>
          </div>

          <p className="font-display font-bold">
            <span className="sr-only">Subtotal: </span>
            {formatBs(item.price * item.quantity)}
          </p>
        </div>
      </div>
    </div>
  )
}
