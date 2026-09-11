import React from 'react'
import { Minus, Plus, Trash2 } from 'lucide-react'
import { formatBs } from '../../lib/whatsapp'
import ConditionBadge from '../UI/ConditionBadge.jsx'
import { useCart } from '../../context/CartContext.jsx'

export default function CartItemRow({ item }) {
  const { updateQuantity, removeItem } = useCart()

  return (
    <div className="flex items-center gap-4 py-4 border-b border-ink/5 last:border-0">
      <div className="h-20 w-20 rounded-2xl bg-sun-50 overflow-hidden shrink-0">
        {item.image ? (
          <img src={item.image} alt={item.name} className="h-full w-full object-cover" />
        ) : (
          <div className="h-full w-full flex items-center justify-center text-ink/30 text-xs">Sin imagen</div>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="font-display font-semibold truncate">{item.name}</p>
          {item.condition && <ConditionBadge condition={item.condition} />}
        </div>
        {item.variant && <p className="text-xs text-ink/50">Variante: {item.variant}</p>}
        <p className="text-coral-600 font-bold text-sm mt-1">{formatBs(item.price)}</p>
      </div>

      <div className="flex items-center gap-2 rounded-full border border-ink/10 px-2 py-1">
        <button
          onClick={() => updateQuantity(item, item.quantity - 1)}
          disabled={item.quantity <= 1}
          className="h-7 w-7 flex items-center justify-center rounded-full hover:bg-ink/5 disabled:opacity-30"
          aria-label="Disminuir cantidad"
        >
          <Minus size={14} />
        </button>
        <span className="w-6 text-center font-bold text-sm">{item.quantity}</span>
        <button
          onClick={() => updateQuantity(item, item.quantity + 1)}
          disabled={item.quantity >= item.stock}
          className="h-7 w-7 flex items-center justify-center rounded-full hover:bg-ink/5 disabled:opacity-30"
          aria-label="Aumentar cantidad"
        >
          <Plus size={14} />
        </button>
      </div>

      <p className="w-20 text-right font-display font-bold hidden sm:block">
        {formatBs(item.price * item.quantity)}
      </p>

      <button
        onClick={() => removeItem(item)}
        className="h-9 w-9 flex items-center justify-center rounded-full text-ink/40 hover:text-coral-600 hover:bg-coral-50 transition"
        aria-label="Eliminar producto"
      >
        <Trash2 size={17} />
      </button>
    </div>
  )
}
