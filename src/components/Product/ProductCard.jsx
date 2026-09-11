import React from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { productMessage, formatBs } from '../../lib/whatsapp'
import { formatAgeGroups } from '../../lib/ageGroups'
import WhatsappButton from '../UI/WhatsappButton.jsx'
import StockBadge from '../UI/StockBadge.jsx'
import ConditionBadge from '../UI/ConditionBadge.jsx'
import CartIcon from '../UI/CartIcon.jsx'
import { useCart } from '../../context/CartContext.jsx'

const categoryColors = {
  juguetes: 'bg-coral-100 text-coral-700',
  libros: 'bg-sky-100 text-sky-700',
  'material-escolar': 'bg-sun-100 text-sun-600',
  'aprendizaje-y-desarrollo': 'bg-mint-100 text-mint-600',
}

export default function ProductCard({ product }) {
  const { addItem } = useCart()
  const image = product.images?.[0]
  const hasVariant = Boolean(product.variant)
  const outOfStock = product.stock <= 0

  const handleAdd = () => {
    if (hasVariant) {
      toast('Elige la variante en la página del producto', { icon: '👉' })
      return
    }
    if (outOfStock) {
      toast.error('Sin stock disponible')
      return
    }
    addItem(product, 1, null)
    toast.success(`${product.name} agregado al carrito`)
  }

  const slug = product.category?.name?.toLowerCase().replace(/\s+/g, '-')

  return (
    <div className="card flex flex-col overflow-hidden">
      <Link to={`/producto/${product.id}`} className="relative aspect-square bg-sun-50 overflow-hidden">
        {image ? (
          <img
            src={image}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-cover transition duration-300 hover:scale-105"
          />
        ) : (
          <div className="h-full w-full flex items-center justify-center text-ink/30 font-display">
            Sin imagen
          </div>
        )}
        <ConditionBadge condition={product.condition} className="absolute top-2 left-2" />
      </Link>

      <div className="flex flex-col gap-1.5 p-4 flex-1">
        {product.category?.name && (
          <span
            className={`self-start text-[11px] font-bold rounded-full px-2.5 py-1 ${
              categoryColors[slug] || 'bg-ink/5 text-ink/60'
            }`}
          >
            {product.category.name}
          </span>
        )}
        <Link to={`/producto/${product.id}`} className="font-display font-semibold leading-snug hover:text-coral-600 transition">
          {product.name}
        </Link>
        <p className="font-display font-bold text-coral-600">{formatBs(product.price)}</p>

        <p className="text-[11px] font-semibold text-ink/45">
          Edad: {formatAgeGroups(product.age_groups)}
        </p>

        <StockBadge stock={product.stock} />

        {/* Botón "Agregar al carrito" — siempre visible */}
        <div className="mt-auto flex flex-col gap-2 pt-2">
          <div className="flex gap-2">
            <Link
              to={`/producto/${product.id}`}
              className="btn-secondary flex-1 !px-3 !py-2 text-sm"
            >
              Ver más
            </Link>
            <button
              onClick={handleAdd}
              disabled={outOfStock}
              className="btn-primary !px-3 !py-2 text-sm"
              aria-label="Agregar al carrito"
            >
              <CartIcon size={16} />
            </button>
          </div>

          {/* Link de consulta por WhatsApp: mensaje con el detalle de ESTE producto */}
          <WhatsappButton message={productMessage(product)} className="w-full text-xs !py-2">
            Consultar Producto…
          </WhatsappButton>
        </div>
      </div>
    </div>
  )
}
