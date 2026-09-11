import React from 'react'
import ProductCard from './ProductCard.jsx'
import EmptyState from '../UI/EmptyState.jsx'

export default function ProductGrid({ products }) {
  if (!products.length) {
    return (
      <EmptyState
        title="No encontramos productos"
        description="Prueba con otra búsqueda, categoría o rango de precio."
      />
    )
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  )
}
