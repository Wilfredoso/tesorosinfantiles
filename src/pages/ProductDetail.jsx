import React, { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Minus, Plus } from 'lucide-react'
import { useProduct, useProducts } from '../hooks/useProducts.js'
import { formatBs, productDetailMessage } from '../lib/whatsapp.js'
import { formatAgeGroups } from '../lib/ageGroups.js'
import StockBadge from '../components/UI/StockBadge.jsx'
import ConditionBadge from '../components/UI/ConditionBadge.jsx'
import CartIcon from '../components/UI/CartIcon.jsx'
import ImageCarousel from '../components/Product/ImageCarousel.jsx'
import ProductGrid from '../components/Product/ProductGrid.jsx'
import WhatsappButton from '../components/UI/WhatsappButton.jsx'
import Spinner from '../components/UI/Spinner.jsx'
import { useCart } from '../context/CartContext.jsx'

export default function ProductDetail() {
  const { id } = useParams()
  const { product, loading } = useProduct(id)
  const { products: related } = useProducts()
  const { addItem } = useCart()

  const [variant, setVariant] = useState('')
  const [quantity, setQuantity] = useState(1)

  useEffect(() => {
    setQuantity(1)
    setVariant('')
  }, [id])

  if (loading) return <Spinner />
  if (!product) {
    return (
      <div className="container-page py-20 text-center">
        <p className="font-display text-lg">No encontramos este producto.</p>
        <Link to="/tienda" className="btn-primary inline-flex mt-4">Volver a la tienda</Link>
      </div>
    )
  }

  const variantOptions = product.variant ? product.variant.split(',').map((v) => v.trim()) : []
  const productUrl = typeof window !== 'undefined' ? window.location.href : ''

  const handleAdd = () => {
    if (variantOptions.length && !variant) {
      toast.error('Selecciona una variante')
      return
    }
    addItem(product, quantity, variant || null)
    toast.success(`${product.name} agregado al carrito`)
  }

  const relatedProducts = related
    .filter((p) => p.id !== product.id && p.category?.id === product.category?.id)
    .slice(0, 4)

  return (
    <div className="container-page py-10">
      <div className="grid md:grid-cols-2 gap-10">
        <ImageCarousel images={product.images} alt={product.name} />

        <div>
          {product.category?.name && (
            <span className="text-xs font-bold rounded-full bg-mint-100 text-mint-600 px-3 py-1">
              {product.category.name}
            </span>
          )}
          <div className="flex items-center gap-2 mt-3 flex-wrap">
            <h1 className="font-display font-bold text-3xl">{product.name}</h1>
            <ConditionBadge condition={product.condition} />
          </div>
          <p className="font-display font-bold text-2xl text-coral-600 mt-2">
            {formatBs(product.price)}
          </p>
          <p className="text-ink/60 mt-4 leading-relaxed">{product.description}</p>

          <p className="text-ink/50 text-sm font-semibold mt-3">
            Edad recomendada: {formatAgeGroups(product.age_groups)}
          </p>
          <div className="mt-2">
            <StockBadge stock={product.stock} />
          </div>

          {variantOptions.length > 0 && (
            <div className="mt-6">
              <h3 className="font-display font-semibold text-sm mb-2">Elige una opción</h3>
              <div className="flex flex-wrap gap-2">
                {variantOptions.map((opt) => (
                  <button
                    key={opt}
                    onClick={() => setVariant(opt)}
                    className={`rounded-full px-4 py-1.5 text-sm border-2 transition ${
                      variant === opt
                        ? 'bg-coral-500 border-coral-500 text-white'
                        : 'border-ink/10 hover:border-coral-400'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center gap-4">
            <div className="flex items-center gap-3 rounded-full border border-ink/10 px-3 py-2">
              <button
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={quantity <= 1}
                className="h-7 w-7 flex items-center justify-center rounded-full hover:bg-ink/5 disabled:opacity-30"
              >
                <Minus size={14} />
              </button>
              <span className="w-6 text-center font-bold">{quantity}</span>
              <button
                onClick={() => setQuantity((q) => Math.min(product.stock, q + 1))}
                disabled={quantity >= product.stock}
                className="h-7 w-7 flex items-center justify-center rounded-full hover:bg-ink/5 disabled:opacity-30"
              >
                <Plus size={14} />
              </button>
            </div>

            <button onClick={handleAdd} disabled={product.stock <= 0} className="btn-primary flex-1">
              <CartIcon size={17} /> Agregar al carrito
            </button>
          </div>

          <WhatsappButton
            message={productDetailMessage(product, productUrl)}
            className="w-full mt-3"
          >
            Consultar este producto por WhatsApp
          </WhatsappButton>
        </div>
      </div>

      {relatedProducts.length > 0 && (
        <section className="mt-16">
          <h2 className="font-display font-bold text-2xl mb-6">También te puede interesar</h2>
          <ProductGrid products={relatedProducts} />
        </section>
      )}
    </div>
  )
}
