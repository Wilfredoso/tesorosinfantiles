import React from 'react'
import ProductCard from './ProductCard.jsx'
import EmptyState from '../UI/EmptyState.jsx'

// V6-4: startIndex = número del primer producto mostrado (Tienda: (página − 1) × 8 + 1; Inicio: 1).
// La numeración sigue el orden de presentación. Cuatro columnas en escritorio, adaptable a tablet y móvil.
// wide: sin panel lateral (Inicio) → cuatro columnas desde 1024 px.
export default function ProductGrid({ products, startIndex = 1, wide = false }) {
  if (!products.length) {
    return (
      <EmptyState
        title="No encontramos productos"
        description="Prueba con otra búsqueda, categoría o rango de precio."
      />
    )
  }

  return (
    <div className={`grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 sm:gap-5 ${wide ? 'md:grid-cols-3 lg:grid-cols-4' : 'lg:grid-cols-3 xl:grid-cols-4'}`} data-testid="product-grid">
      {products.map((p, i) => (
        <ProductCard key={p.id} product={p} number={startIndex + i} />
      ))}
    </div>
  )
}
