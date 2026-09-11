import React from 'react'
import { MessageCircle } from 'lucide-react'
import { buildWhatsappLink } from '../../lib/whatsapp'

export default function WhatsappButton({ message, children = 'Consultar por WhatsApp', className = '' }) {
  return (
    <a
      href={buildWhatsappLink(message)}
      target="_blank"
      rel="noopener noreferrer"
      className={`btn-whatsapp ${className}`}
    >
      <MessageCircle size={17} />
      {children}
    </a>
  )
}
