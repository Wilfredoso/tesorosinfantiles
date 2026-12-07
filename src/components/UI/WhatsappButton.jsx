import React from 'react'
import { MessageCircle } from 'lucide-react'
import { buildWhatsappLink } from '../../lib/whatsapp.js'
import { useStoreSettings } from '../../context/StoreSettingsContext.jsx'

// Un único punto para los botones de WhatsApp (producto, página de producto y carrito):
// el número sale de la configuración global.
// V7-3: variant="outline" = misma acción como botón secundario (borde verde, fondo blanco). Por defecto, igual que antes.
const VARIANTS = {
  solid: 'btn-whatsapp',
  outline:
    'inline-flex items-center justify-center gap-2 rounded-full border-2 border-mint-500 bg-white text-[#2B7A5C] font-display font-semibold px-4 py-2.5 text-sm transition hover:bg-mint-100 active:scale-95',
}

export default function WhatsappButton({ message, children = 'Consultar por WhatsApp', className = '', variant = 'solid' }) {
  const { settings } = useStoreSettings()
  return (
    <a
      href={buildWhatsappLink(message, settings.whatsapp_number)}
      target="_blank"
      rel="noopener noreferrer"
      className={`${VARIANTS[variant] || VARIANTS.solid} ${className}`}
    >
      <MessageCircle size={17} aria-hidden="true" />
      {children}
      <span className="sr-only"> (se abre en una pestaña nueva)</span>
    </a>
  )
}
