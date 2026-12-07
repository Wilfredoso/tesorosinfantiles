import React from 'react'
import { Ruler } from 'lucide-react'
import { formatDimensions } from '../../lib/productDetails.js'

// V5-6: dimensiones del producto. Formato ÚNICO (productDetails.formatDimensions) para tarjetas de
// /tienda, «Productos destacados» de Inicio y detalle. Sin dimensiones válidas no se dibuja nada.
//   label: «Dimensión» (tarjetas) o «Dimensiones» (detalle)
export default function ProductDimensions({ product, label = 'Dimensión', className = '' }) {
  const text = formatDimensions(product)
  if (!text) return null
  return (
    <p data-testid="product-dimensions" className={`inline-flex items-center gap-1 text-[11px] font-semibold text-ink/60 ${className}`}>
      <Ruler size={12} aria-hidden="true" />
      <span>
        {label}: {text}
      </span>
    </p>
  )
}
