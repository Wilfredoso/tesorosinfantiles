import React, { useEffect, useState } from 'react'
import { BookOpen, Blocks, Backpack, Brain, Shapes } from 'lucide-react'
import { categorySlug } from '../../lib/categories.js'

const ICONS = {
  juguetes: Blocks,
  libros: BookOpen,
  'material-escolar': Backpack,
  'aprendizaje-desarrollo': Brain,
}

// Imagen configurada en Administración → Categorías (categories.image_url).
// El icono solo aparece si la categoría no tiene imagen o si la imagen falla al cargar.
export default function CategoryImage({ category, className = '' }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [category?.image_url])

  if (category?.image_url && !failed) {
    return (
      <img
        src={category.image_url}
        alt={`Categoría ${category.name}`}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={`h-full w-full object-cover ${className}`}
      />
    )
  }

  const Icon = ICONS[categorySlug(category)] || Shapes
  return (
    <div className={`flex h-full w-full items-center justify-center bg-coral-100 text-coral-600 ${className}`}>
      <Icon size={36} aria-hidden="true" />
    </div>
  )
}
