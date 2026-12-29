import React from 'react'
import ProductFormModal from './ProductFormModal.jsx'
import { useCategories } from '../../hooks/useProducts.js'

// V7 · FASE 3: «Editar producto» desde el detalle público. Es SOLO un acceso más al MISMO formulario de
// Administración → Productos (ProductFormModal): no hay otro formulario ni otra lógica.
// Se carga aparte (React.lazy) y solo cuando un administrador lo abre: los visitantes no descargan este código
// ni se consultan las categorías. La seguridad real la ponen las políticas RLS de Supabase (solo autenticados
// pueden modificar productos).
export default function ProductQuickEdit({ product, onClose, onSaved }) {
  const { categories } = useCategories({ includeInactive: true }) // igual que en el panel
  return <ProductFormModal product={product} categories={categories} onClose={onClose} onSaved={onSaved} />
}
