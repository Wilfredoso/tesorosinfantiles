import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { buildProductWhatsAppMessage } from '../../lib/whatsapp.js'
import { formatProductAge } from '../../lib/ageGroups'
import WhatsappButton from '../UI/WhatsappButton.jsx'
import StockBadge from '../UI/StockBadge.jsx'
import ConditionBadge from '../UI/ConditionBadge.jsx'
import CartIcon from '../UI/CartIcon.jsx'
import VariantDialog from './VariantDialog.jsx'
import Tooltip from '../UI/Tooltip.jsx'
import { useAddToCart } from '../../hooks/useAddToCart.js'
import PriceDisplay from '../UI/PriceDisplay.jsx'
import { getPricing } from '../../lib/pricing.js'
import { useNow } from '../../hooks/useNow.js'
import { parseVariants } from '../../lib/variants.js'
import { categorySlug, CATEGORY_BADGE_COLORS } from '../../lib/categories.js'
import { badgeLabelFor } from '../../lib/productDetails.js'
import ProductDimensions from '../UI/ProductDimensions.jsx'
import ProductLightbox from './ProductLightbox.jsx'
import { Baby, Eye, Images, Maximize2 } from 'lucide-react'
import { useStoreSettings } from '../../context/StoreSettingsContext.jsx'
import { productCardVisibility } from '../../lib/storeSettings.js'

// V6-4 — Tarjetas con colores pastel diferenciados por posición (landingPageTiendaRediseñado.png).
// Número: blanco sobre un tono oscuro (texto grande ≥ 3:1). El color NO transmite información.
const CARD_TONES = [
  { bg: 'bg-pink-50', border: 'border-pink-200', num: 'bg-pink-600' },
  { bg: 'bg-amber-50', border: 'border-amber-200', num: 'bg-orange-600' },
  { bg: 'bg-sky-50', border: 'border-sky-200', num: 'bg-sky-600' },
  { bg: 'bg-emerald-50', border: 'border-emerald-200', num: 'bg-emerald-600' },
  { bg: 'bg-violet-50', border: 'border-violet-200', num: 'bg-violet-600' },
  { bg: 'bg-lime-50', border: 'border-lime-200', num: 'bg-green-700' },
  { bg: 'bg-rose-50', border: 'border-rose-200', num: 'bg-rose-600' },
  { bg: 'bg-blue-50', border: 'border-blue-200', num: 'bg-blue-600' },
]

//   number: posición en el orden de presentación (1, 2, 3…); la calcula ProductGrid según la página.
export default function ProductCard({ product, number = null }) {
  const addFromCatalog = useAddToCart()
  const now = useNow()
  const pricing = getPricing(product, now)
  const [variantsOpen, setVariantsOpen] = useState(false)
  const [zoomOpen, setZoomOpen] = useState(false) // V5-6: Lightbox
  const images = (product.images || []).filter(Boolean)
  const image = images[0]
  const variants = parseVariants(product.variant)
  const outOfStock = product.stock <= 0
  // V6-3: qué se muestra (stock, dimensiones, categoría) según Administración → Productos. Solo visualización.
  const { settings } = useStoreSettings()
  const show = productCardVisibility(product, settings)

  // Sin variantes: se agrega directo. Una sola variante: no hay nada que elegir, se agrega esa.
  // Varias: se abre el diálogo para elegir (nunca se agrega una variante por defecto).
  const handleAdd = () => {
    if (outOfStock) {
      addFromCatalog(product)
      return
    }
    if (variants.length > 1) {
      setVariantsOpen(true)
      return
    }
    addFromCatalog(product, variants[0] || null)
  }

  const slug = categorySlug(product.category)

  const tone = CARD_TONES[((number || 1) - 1) % CARD_TONES.length]
  const extraImages = Math.max(0, images.length - 1)
  const nameId = `product-card-${product.id}-name`

  return (
    <article
      aria-labelledby={nameId}
      data-testid="product-card"
      className={`flex flex-col rounded-3xl border ${tone.border} ${tone.bg} p-3 shadow-[0_8px_24px_-16px_rgba(46,42,38,0.45)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-16px_rgba(46,42,38,0.5)] motion-reduce:transition-none motion-reduce:hover:translate-y-0`}
    >
      {/* Numeración + nombre + condición */}
      <div className="flex items-start gap-2">
        {number != null && (
          <span
            data-testid="product-number"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${tone.num} font-display text-xl font-bold text-white shadow-sm`}
          >
            <span className="sr-only">N.º </span>
            {number}
          </span>
        )}
        <Link
          id={nameId}
          to={`/producto/${product.id}`}
          title={product.name}
          className="min-w-0 flex-1 self-center font-display text-sm font-semibold leading-snug text-navy-500 line-clamp-2 hover:text-coral-700 hover:underline"
        >
          {product.name}
        </Link>
      </div>

      {/* Imagen principal: un clic la amplía (Lightbox V5-6). Indicadores: imágenes adicionales y stock */}
      <div className="relative mt-3 overflow-hidden rounded-2xl bg-white">
        {image ? (
          <button
            type="button"
            onClick={() => setZoomOpen(true)}
            aria-label={`Ampliar imagen de ${product.name}${images.length > 1 ? ` (${images.length} imágenes)` : ''}`}
            className="group block aspect-[4/3] w-full cursor-zoom-in focus-visible:outline focus-visible:outline-[3px] focus-visible:-outline-offset-[3px] focus-visible:outline-coral-500"
          >
            <img
              src={image}
              alt={product.name}
              loading="lazy"
              className="h-full w-full object-contain p-2 transition duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          </button>
        ) : (
          <Link to={`/producto/${product.id}`} className="flex aspect-[4/3] w-full items-center justify-center font-display text-ink/40">
            Sin imagen
          </Link>
        )}
        {/* Condición (con el estado detallado de los usados); sin insignia si la oferta venció */}
        <ConditionBadge condition={pricing.badgeCondition} label={badgeLabelFor(product, pricing.badgeCondition)} className="pointer-events-none absolute right-2 top-2 max-w-[75%] shadow-sm" />
        {image && (
          <span
            className="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-1 text-[11px] font-bold text-ink/70 shadow-sm"
            title={extraImages ? `${extraImages} imagen${extraImages === 1 ? '' : 'es'} adicional${extraImages === 1 ? '' : 'es'}` : 'Ampliar imagen'}
            data-testid="product-extra-images"
          >
            {extraImages ? (
              <>
                <Images size={12} aria-hidden="true" /> +{extraImages}
                <span className="sr-only"> imágenes adicionales</span>
              </>
            ) : (
              <Maximize2 size={12} aria-hidden="true" />
            )}
          </span>
        )}
        {show.stock && (
          <span className="absolute bottom-2 right-2 shadow-sm">
            <StockBadge stock={product.stock} />
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1.5 pt-3">
        {show.category && product.category?.name && (
          <span className={`self-start rounded-full px-2.5 py-1 text-[11px] font-bold ${CATEGORY_BADGE_COLORS[slug] || 'bg-white text-ink/70'}`}>
            {product.category.name}
          </span>
        )}
        <PriceDisplay pricing={pricing} size="card-lg" />
        {/* V7 · FASE 1: una sola descripción («Edad: 2 a 5 años»); sin edad indicada no se muestra la línea */}
        {formatProductAge(product) && (
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink/65" data-testid="product-card-age">
            <Baby size={15} aria-hidden="true" className="shrink-0 text-navy-500" />
            Edad: {formatProductAge(product)}
          </p>
        )}
        {show.dimensions && <ProductDimensions product={product} label="Dimensión" />}

        {/* Ver más · Agregar al carrito · WhatsApp (mismo comportamiento que V5) */}
        <div className="mt-auto flex items-stretch gap-2 pt-2">
          <Link
            to={`/producto/${product.id}`}
            className="inline-flex min-h-[2.5rem] min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-ink/10 bg-white px-3 font-display text-sm font-semibold text-navy-500 shadow-sm transition hover:border-coral-400 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-coral-500"
          >
            <Eye size={16} aria-hidden="true" /> Ver más
          </Link>
          {/* V7 · FASE 3: textos informativos al pasar el mouse (o con el teclado); los botones no cambian */}
          <Tooltip text="Agregar al carrito" className="shrink-0">
            <button
              onClick={handleAdd}
              disabled={outOfStock}
              className="inline-flex min-h-[2.5rem] w-11 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-white shadow-sm transition hover:bg-orange-700 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-coral-500 disabled:cursor-not-allowed disabled:opacity-45"
              aria-label="Agregar al carrito"
            >
              <CartIcon size={18} />
            </button>
          </Tooltip>
          {/* Consulta por WhatsApp con el detalle de ESTE producto */}
          <Tooltip text="Solicitar Por WhatsApp" align="end" className="shrink-0">
            <WhatsappButton
              message={buildProductWhatsAppMessage(product)}
              className="!min-h-[2.5rem] !w-11 shrink-0 !gap-0 !rounded-xl !bg-green-700 !p-0 hover:!bg-green-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-coral-500"
            >
              <span className="sr-only">Consultar por WhatsApp sobre {product.name}</span>
            </WhatsappButton>
          </Tooltip>
        </div>
      </div>

      {/* Portal a <body>: la tarjeta tiene transform al pasar el cursor (hover:-translate-y), y un ancestro con
          transform encierra a los position:fixed. Fuera de la tarjeta, el Lightbox cubre siempre toda la pantalla. */}
      {zoomOpen &&
        createPortal(<ProductLightbox images={images} name={product.name} onClose={() => setZoomOpen(false)} />, document.body)}

      {variantsOpen &&
        createPortal(
          <VariantDialog product={product} variants={variants} onClose={() => setVariantsOpen(false)} />,
          document.body
        )}
    </article>
  )
}
