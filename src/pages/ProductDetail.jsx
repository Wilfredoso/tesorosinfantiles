import React, { Suspense, lazy, useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { ArrowLeft, ChevronRight, EyeOff, Minus, Pencil, Plus } from 'lucide-react'
import { useProduct, useProducts } from '../hooks/useProducts.js'
import { buildProductWhatsAppMessage } from '../lib/whatsapp.js'
import { formatProductAge } from '../lib/ageGroups.js'
import { addToCartAction, parseVariants } from '../lib/variants.js'
import PriceDisplay from '../components/UI/PriceDisplay.jsx'
import { getPricing } from '../lib/pricing.js'
import { useNow } from '../hooks/useNow.js'
import StockBadge from '../components/UI/StockBadge.jsx'
import ConditionBadge from '../components/UI/ConditionBadge.jsx'
import ProductDimensions from '../components/UI/ProductDimensions.jsx'
import { badgeLabelFor } from '../lib/productDetails.js'
import CartIcon from '../components/UI/CartIcon.jsx'
import ImageCarousel from '../components/Product/ImageCarousel.jsx'
import ProductGrid from '../components/Product/ProductGrid.jsx'
import WhatsappButton from '../components/UI/WhatsappButton.jsx'
import Spinner from '../components/UI/Spinner.jsx'
import { useCart } from '../context/CartContext.jsx'
import { categorySlug } from '../lib/categories.js'
import { availableToAdd, clampQuantity } from '../lib/quantity.js'
import { productUnitsInCart } from '../lib/cartStock.js'
import { catalogReturnTarget, readCatalogSnapshot, rememberOpenedProduct } from '../lib/catalogNav.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useAddToCart } from '../hooks/useAddToCart.js'
import VariantDialog from '../components/Product/VariantDialog.jsx'

// V7 · FASE 3: el formulario «Editar producto» se descarga solo cuando un administrador lo abre
const ProductQuickEdit = lazy(() => import('../components/Admin/ProductQuickEdit.jsx'))

export default function ProductDetail() {
  const { id } = useParams()
  const { product, loading, refetch } = useProduct(id)
  const { user } = useAuth() // administrador autenticado (la tienda no tiene cuentas de clientes)
  const addFromCatalog = useAddToCart() // misma forma de agregar que el icono del carrito de las fichas
  const [editing, setEditing] = useState(false)
  const [variantsOpen, setVariantsOpen] = useState(false)
  const { products: related } = useProducts()
  const { items } = useCart()

  const [variant, setVariant] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [qtyText, setQtyText] = useState('1') // lo que se está escribiendo en el campo de cantidad
  const now = useNow()

  useEffect(() => {
    setQuantity(1)
    setQtyText('1')
    setVariant('')
    setEditing(false)
    setVariantsOpen(false)
    rememberOpenedProduct(id) // V7-3b: al volver, la Tienda muestra este producto
  }, [id])

  // V7-3/V7-3b: unidades que aún se pueden agregar. El stock se comparte entre TODAS las variantes del
  // producto (mismo límite que aplica CartContext), así el aviso «agregado» nunca miente.
  const inCart = product ? productUnitsInCart(items, product.id) : 0
  const available = product ? availableToAdd(product.stock, inCart) : 0

  // Si lo disponible baja (se agregó al carrito, cambió la variante o el stock), la cantidad se ajusta
  useEffect(() => {
    if (!product) return
    const next = available > 0 ? Math.min(Math.max(1, quantity), available) : 1
    if (next !== quantity) {
      setQuantity(next)
      setQtyText(String(next))
    }
  }, [available, product]) // eslint-disable-line react-hooks/exhaustive-deps

  const setQty = (n) => {
    const v = clampQuantity(n, available) || 1
    setQuantity(v)
    setQtyText(String(v))
  }

  if (loading) return <Spinner />
  if (!product) {
    return (
      <div className="container-page py-20 text-center">
        <p className="font-display text-lg">No encontramos este producto.</p>
        <Link to="/tienda" className="btn-primary inline-flex mt-4">Volver a la tienda</Link>
      </div>
    )
  }

  const variantOptions = parseVariants(product.variant)
  const pricing = getPricing(product, now)

  const soldOut = product.stock <= 0
  const allInCart = !soldOut && available === 0

  // V7 · FASE 3: mismas reglas que el icono del carrito de las fichas (ProductCard), con la cantidad de pedido:
  //   sin variantes → directo · una variante → directo con esa variante
  //   dos o más → la variante elegida en «Elige una opción», o la MISMA ventana de las fichas (VariantDialog)
  const handleAdd = () => {
    if (available <= 0) {
      toast.error(soldOut ? 'Producto sin stock' : 'Ya tienes en el carrito todo el stock disponible')
      return
    }
    const qty = clampQuantity(qtyText, available) // por si se pulsa el botón sin salir del campo
    const action = addToCartAction(variantOptions, variant)
    if (action.choose) {
      setQty(qty)
      setVariantsOpen(true)
      return
    }
    addFromCatalog(product, action.variant, qty)
  }

  const relatedProducts = related
    .filter((p) => p.id !== product.id && product.category?.id && p.category?.id === product.category.id)
    .slice(0, 4)

  const catSlug = categorySlug(product.category)
  // V7-3b: vuelve a la Tienda tal como estaba (página, filtros, orden, búsqueda) antes de abrir el producto
  const backToCatalog = catalogReturnTarget(readCatalogSnapshot(), product.id)

  return (
    <div className="container-page py-10">
      {/* V7-3: ruta de navegación (mismo estilo que la Tienda) y regreso al catálogo */}
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label="Ruta de navegación" data-testid="product-breadcrumb" className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-ink/55">
          <Link to="/" className="hover:text-coral-700 hover:underline">Inicio</Link>
          <ChevronRight size={12} aria-hidden="true" />
          <Link to="/tienda" className="hover:text-coral-700 hover:underline">Tienda</Link>
          {product.category?.name && catSlug && (
            <>
              <ChevronRight size={12} aria-hidden="true" />
              <Link to={`/tienda?categoria=${catSlug}`} className="hover:text-coral-700 hover:underline">{product.category.name}</Link>
            </>
          )}
          <ChevronRight size={12} aria-hidden="true" />
          <span className="max-w-[16rem] truncate font-semibold text-ink/70" aria-current="page">{product.name}</span>
        </nav>
        <Link to={backToCatalog.to} state={backToCatalog.state} data-testid="back-to-catalog" className="inline-flex items-center gap-1.5 self-start text-sm font-semibold text-navy-500 hover:text-coral-700 hover:underline">
          <ArrowLeft size={16} aria-hidden="true" /> Regresar al catálogo
        </Link>
      </div>

      {/* V7 · FASE 3b: columnas que nunca superan el ancho de la pantalla (antes las miniaturas desbordaban en celulares) */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-10">
        <ImageCarousel images={product.images} alt={product.name} />

        <div className="min-w-0 break-words">
          {/* V7 · FASE 3: aviso para el administrador si el producto está desactivado */}
          {user && product.is_active === false && (
            <p role="status" className="mb-3 flex items-center gap-2 rounded-2xl border-2 border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800" data-testid="product-inactive-notice">
              <EyeOff size={16} aria-hidden="true" /> Este producto está inactivo: los clientes no lo ven.
            </p>
          )}
          {(product.category?.name || user) && (
            <div className="flex flex-wrap items-center gap-2">
              {product.category?.name && (
                <span className="text-xs font-bold rounded-full bg-mint-100 text-mint-600 px-3 py-1">
                  {product.category.name}
                </span>
              )}
              {/* V7 · FASE 3: solo administradores; abre el MISMO formulario de Administración → Productos */}
              {user && (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border-2 border-navy-500/20 bg-white px-3 py-0.5 text-xs font-bold text-navy-500 transition hover:border-navy-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-coral-500"
                  data-testid="product-edit-button"
                >
                  <Pencil size={12} aria-hidden="true" /> Editar producto
                </button>
              )}
            </div>
          )}
          <div className="flex items-center gap-2 mt-3 flex-wrap">
            <h1 className="font-display font-bold text-3xl">{product.name}</h1>
            <ConditionBadge condition={pricing.badgeCondition} label={badgeLabelFor(product, pricing.badgeCondition)} />
          </div>
          <PriceDisplay pricing={pricing} size="detail" className="mt-2" />
          <p className="text-ink/60 mt-4 leading-relaxed whitespace-pre-line break-words" data-testid="product-description">{product.description}</p>

          {formatProductAge(product) && (
            <p className="text-ink/50 text-sm font-semibold mt-3" data-testid="product-detail-age">
              Edad recomendada: {formatProductAge(product)}
            </p>
          )}
          <div className="mt-2 flex flex-col items-start gap-1.5">
            <StockBadge stock={product.stock} />
            <ProductDimensions product={product} label="Dimensiones" className="!text-sm" />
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

          {/* V7-3: cantidad + «Agregar al carrito» (acción principal) y consulta por WhatsApp (secundaria) */}
          <div className="mt-6 rounded-3xl border border-ink/10 bg-white p-4 sm:p-5" data-testid="purchase-panel">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div role="group" aria-labelledby="qty-label" className="shrink-0">
                <span id="qty-label" className="mb-1.5 block text-sm font-bold text-ink/80">Cantidad de pedido</span>
                <div className="flex items-center gap-1 rounded-full border-2 border-ink/10 p-1">
                  <button
                    type="button"
                    onClick={() => setQty(quantity - 1)}
                    disabled={available <= 0 || quantity <= 1}
                    aria-label="Disminuir cantidad"
                    className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-ink/5 disabled:opacity-30"
                  >
                    <Minus size={16} aria-hidden="true" />
                  </button>
                  <input
                    id="qty-input"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={Math.max(1, available)}
                    step={1}
                    value={available > 0 ? qtyText : ''}
                    placeholder={available > 0 ? undefined : '0'}
                    disabled={available <= 0}
                    aria-labelledby="qty-label"
                    aria-describedby="qty-help"
                    onChange={(e) => setQtyText(e.target.value)}
                    onBlur={() => setQty(qtyText)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        setQty(qtyText)
                      }
                    }}
                    className="h-10 w-14 rounded-xl border-0 bg-transparent text-center text-base font-bold outline-none focus:ring-2 focus:ring-coral-400 disabled:text-ink/30 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <button
                    type="button"
                    onClick={() => setQty(quantity + 1)}
                    disabled={available <= 0 || quantity >= available}
                    aria-label="Aumentar cantidad"
                    className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-ink/5 disabled:opacity-30"
                  >
                    <Plus size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <button type="button" onClick={handleAdd} disabled={available <= 0} className="btn-primary min-h-[3rem] w-full sm:flex-1">
                <CartIcon size={17} /> Agregar al carrito
              </button>
            </div>

            <p id="qty-help" className="mt-2 text-xs text-ink/55" aria-live="polite">
              {soldOut
                ? 'Este producto no tiene stock por ahora.'
                : allInCart
                  ? <>Ya tienes en el carrito todo el stock disponible ({inCart}). <Link to="/carrito" className="font-semibold text-coral-700 underline">Ver carrito</Link></>
                  : `Puedes agregar de 1 a ${available}${inCart ? ` (ya tienes ${inCart} en el carrito${variantOptions.length ? ', sumando todas las variantes' : ''})` : ''}.`}
            </p>

            <WhatsappButton message={buildProductWhatsAppMessage(product)} variant="outline" className="mt-3 w-full">
              Consultar este producto por WhatsApp
            </WhatsappButton>
          </div>
        </div>
      </div>

      {relatedProducts.length > 0 && (
        <section className="mt-16">
          <h2 className="font-display font-bold text-2xl mb-6">También te puede interesar</h2>
          <ProductGrid products={relatedProducts} />
        </section>
      )}

      {/* V7 · FASE 3b: el mismo «Regresar al catálogo» de arriba (mismo destino y restauración), al final de la página */}
      <div className="mt-10 flex justify-start">
        <Link to={backToCatalog.to} state={backToCatalog.state} data-testid="back-to-catalog-bottom" className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-navy-500 hover:text-coral-700 hover:underline">
          <ArrowLeft size={16} aria-hidden="true" /> Regresar al catálogo
        </Link>
      </div>

      {/* V7 · FASE 3: la MISMA ventana de variantes de las fichas, con la cantidad de pedido y sin «Ver más» */}
      {variantsOpen && (
        <VariantDialog product={product} variants={variantOptions} quantity={quantity} showDetailsLink={false} onClose={() => setVariantsOpen(false)} />
      )}

      {/* V7 · FASE 3: el MISMO formulario «Editar producto» del panel (solo administradores) */}
      {user && editing && (
        <Suspense fallback={null}>
          <ProductQuickEdit
            product={product}
            onClose={() => setEditing(false)}
            onSaved={() => {
              setEditing(false)
              refetch() // la ficha pública muestra los cambios al instante
            }}
          />
        </Suspense>
      )}
    </div>
  )
}
