import React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Trash2 } from 'lucide-react'
import { useCart } from '../context/CartContext.jsx'
import CartItemRow from '../components/Cart/CartItemRow.jsx'
import WhatsappButton from '../components/UI/WhatsappButton.jsx'
import EmptyState from '../components/UI/EmptyState.jsx'
import { formatBs, buildCartWhatsAppMessage } from '../lib/whatsapp.js'
import { useCartRevalidation } from '../hooks/useCartRevalidation.js'
import CartNotice from '../components/Cart/CartNotice.jsx'

export default function Cart() {
  const { items, totalPrice, clearCart, cartKey } = useCart()
  const navigate = useNavigate()
  // Al abrir el carrito se revalidan precios de oferta/promoción, stock y disponibilidad
  const reval = useCartRevalidation({ auto: true })

  if (!items.length) {
    return (
      <div className="container-page py-16">
        <EmptyState
          title="Tu carrito está vacío"
          description="Explora la tienda y agrega productos para armar tu pedido."
          action={
            <Link to="/tienda" className="btn-primary mt-2">
              Ir a la tienda
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <div className="container-page py-6 sm:py-10">
      <h1 className="font-display font-bold text-2xl sm:text-3xl mb-6 sm:mb-8">Tu carrito</h1>

      <CartNotice
        changes={reval.changes}
        blocked={reval.blocked}
        verifyFailed={reval.verifyFailed}
        onDismiss={reval.dismiss}
      />

      <div className="grid md:grid-cols-[minmax(0,1fr)_320px] gap-6 md:gap-8">
        <div className="card p-4 sm:p-6 min-w-0">
          {items.map((item) => (
            <CartItemRow key={cartKey(item)} item={item} />
          ))}
          <button
            onClick={clearCart}
            className="flex items-center gap-1.5 text-sm text-ink/50 hover:text-coral-600 mt-4"
          >
            <Trash2 size={14} /> Vaciar carrito
          </button>
        </div>

        <aside className="card p-5 sm:p-6 h-fit space-y-4 md:sticky md:top-24">
          <h2 className="font-display font-semibold text-lg">Resumen</h2>
          <div className="flex justify-between text-sm text-ink/60">
            <span>Subtotal</span>
            <span>{formatBs(totalPrice)}</span>
          </div>
          <div className="flex justify-between font-display font-bold text-lg pt-3 border-t border-ink/10">
            <span>Total</span>
            <span className="text-coral-600">{formatBs(totalPrice)}</span>
          </div>

          <button
            onClick={() => navigate('/pedido')}
            disabled={reval.blocked.length > 0}
            className="btn-primary w-full"
          >
            Continuar con el pedido <ArrowRight size={16} />
          </button>

          {reval.blocked.length > 0 ? (
            <p className="text-xs text-ink/60">Quita los productos no disponibles para continuar.</p>
          ) : (
            <WhatsappButton message={buildCartWhatsAppMessage(items, totalPrice)} className="w-full">
              Enviar carrito por WhatsApp
            </WhatsappButton>
          )}
        </aside>
      </div>
    </div>
  )
}
