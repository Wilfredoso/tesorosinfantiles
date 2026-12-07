import React, { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, MessageCircle } from 'lucide-react'

// Solo se muestra DESPUÉS de confirmar el INSERT en Supabase (lo controla Checkout).
export default function OrderThankYou({ whatsappLink, whatsappOpened }) {
  const headingRef = useRef(null)

  useEffect(() => {
    window.scrollTo(0, 0)
    headingRef.current?.focus()
  }, [])

  return (
    <div className="container-page py-12">
      <div className="card mx-auto max-w-xl space-y-5 p-8 text-center">
        <CheckCircle2 size={56} className="mx-auto text-mint-600" aria-hidden="true" />
        <h1 ref={headingRef} tabIndex={-1} className="font-display text-3xl font-bold outline-none">
          ¡Gracias por tu preferencia!
        </h1>
        <div className="space-y-2 text-ink/80">
          <p className="font-semibold">Tu pedido fue enviado correctamente a WhatsApp.</p>
          <p>También hemos registrado tu pedido en nuestro sistema.</p>
          <p>Pronto te atenderá nuestro personal de ventas.</p>
          <p className="pt-2 font-display font-semibold text-ink">
            ¡Gracias por elegir TESOROS INFANTILES!
          </p>
        </div>

        {!whatsappOpened && (
          <div className="rounded-2xl bg-sun-100 p-4 text-sm" role="status">
            <p className="mb-2 font-semibold">Si WhatsApp no se abrió automáticamente, tócalo aquí para enviar tu pedido:</p>
            <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className="btn-whatsapp">
              <MessageCircle size={16} aria-hidden="true" /> Abrir WhatsApp
            </a>
          </div>
        )}

        <Link to="/tienda" className="btn-primary">
          Volver a la tienda
        </Link>
      </div>
    </div>
  )
}
