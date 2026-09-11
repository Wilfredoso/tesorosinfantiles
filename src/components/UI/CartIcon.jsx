import React from 'react'
import { ShoppingCart } from 'lucide-react'

// Único componente de ícono de carrito para todo el proyecto.
// Si más adelante se recibe un ícono personalizado (SVG/PNG), solo hay
// que reemplazar el contenido de este archivo — ningún otro componente
// necesita tocarse.
export default function CartIcon({ size = 20, className = '' }) {
  return <ShoppingCart size={size} className={className} strokeWidth={2} />
}
