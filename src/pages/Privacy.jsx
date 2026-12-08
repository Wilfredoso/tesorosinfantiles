import React from 'react'
import { Link } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { useStoreSettings } from '../context/StoreSettingsContext.jsx'
import { formatWhatsappDisplay } from '../lib/storeSettings.js'

// V7-M1 — Política de privacidad y eliminación de datos (/privacidad).
// Meta exige esta URL en Configuración → Básica de la app. Describe SOLO lo que el sitio hace hoy.
export const PRIVACY_UPDATED = '5 de diciembre de 2026'

function Section({ title, children }) {
  return (
    <section className="space-y-2">
      <h2 className="font-display text-xl font-semibold text-navy-500">{title}</h2>
      <div className="space-y-2 text-ink/80">{children}</div>
    </section>
  )
}

export default function Privacy() {
  const { settings } = useStoreSettings()
  const whatsapp = settings.whatsapp_number
  const address = settings.store_address?.trim()

  const contact = (
    <>
      {whatsapp ? (
        <>
          por WhatsApp al{' '}
          <a className="font-semibold text-coral-700 underline" href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer">
            {formatWhatsappDisplay(whatsapp)}
          </a>
        </>
      ) : (
        'por los medios de contacto que aparecen al pie de esta página'
      )}
      {address ? ` o en nuestra tienda (${address})` : ''}
    </>
  )

  return (
    <div className="container-page max-w-3xl py-10 sm:py-14" data-testid="privacy-page">
      <nav aria-label="Ruta de navegación" className="mb-4 text-sm text-ink/50">
        <Link to="/" className="hover:text-coral-500">Inicio</Link> <span aria-hidden="true">›</span> <span className="text-ink/80">Política de privacidad</span>
      </nav>
      <h1 className="mb-2 flex items-center gap-3 font-display text-3xl font-bold sm:text-4xl">
        <ShieldCheck size={32} className="shrink-0 text-mint-600" aria-hidden="true" /> Política de privacidad
      </h1>
      <p className="mb-8 text-sm text-ink/60">TESOROS INFANTILES ABBY · Última actualización: {PRIVACY_UPDATED}</p>

      <div className="space-y-8 leading-relaxed">
        <Section title="1. Quiénes somos">
          <p>
            TESOROS INFANTILES ABBY es una tienda de juguetes, libros y material educativo de Bolivia. Este sitio
            (tesorosinfantiles.netlify.app) muestra nuestro catálogo y permite enviarnos pedidos. Para cualquier consulta sobre tus datos
            puedes escribirnos {contact}.
          </p>
        </Section>

        <Section title="2. Datos que recogemos de los clientes">
          <p>Solo cuando haces un pedido, nos das:</p>
          <ul className="list-disc space-y-1 pl-6">
            <li>nombre y apellidos y número de celular;</li>
            <li>la forma de entrega y, según el caso, la dirección, la empresa de transporte y la provincia o departamento;</li>
            <li>las notas que quieras añadir y los productos del pedido.</li>
          </ul>
          <p>
            Los usamos <strong>únicamente para atender, entregar y dar seguimiento a tu pedido</strong>. Se guardan en nuestra base de datos
            (Supabase) y el pedido se envía a nuestro WhatsApp. No vendemos ni cedemos tus datos a nadie, y no los usamos para publicidad.
          </p>
          <p>
            Tu carrito y la página del catálogo que estabas viendo se guardan solo en tu propio navegador (almacenamiento local), no en
            nuestros servidores. No usamos cookies publicitarias ni herramientas de seguimiento.
          </p>
        </Section>

        <Section title="3. Conexión con Facebook (Meta)">
          <p>
            Usamos una aplicación propia, «Tesoros Infantiles», conectada a la API oficial de Meta para leer el contenido de{' '}
            <strong>nuestra propia página de Facebook</strong> «Tesoros infantiles Abby» (publicaciones, fotos y, si existe, el catálogo) y
            preparar con él las fichas de productos de esta tienda. Solo la usan los administradores de la tienda.
          </p>
          <ul className="list-disc space-y-1 pl-6">
            <li>Solo leemos; la aplicación no publica, no comenta y no envía mensajes.</li>
            <li>
              No obtenemos datos de los visitantes de este sitio ni de las personas que siguen o comentan la página: no los guardamos ni los
              tratamos.
            </li>
            <li>
              El acceso que entrega Meta se guarda cifrado en nuestro servidor y se usa solo para leer la página. Nunca se muestra en el
              navegador.
            </li>
            <li>Los textos y las fotos que importamos son publicaciones propias de la tienda.</li>
          </ul>
        </Section>

        <Section title="4. Servicios que usamos">
          <p>
            El sitio funciona con Netlify (alojamiento), Supabase (base de datos e imágenes), Google Fonts (tipografías) y WhatsApp (envío de
            pedidos y consultas). Cada uno trata los datos técnicos de la conexión según su propia política.
          </p>
        </Section>

        <Section title="5. Cuánto tiempo guardamos los datos">
          <p>
            Guardamos los datos de los pedidos mientras sean necesarios para atenderlos y para nuestro registro de ventas. Puedes pedir que
            los borremos en cualquier momento (sección 6).
          </p>
        </Section>

        <Section title="6. Cómo pedir que borremos tus datos">
          <p>
            Escríbenos {contact} indicando tu nombre y el celular que usaste en el pedido, y que quieres que borremos tus datos. Los
            eliminaremos de nuestra base de datos en un plazo máximo de 30 días y te confirmaremos por el mismo medio.
          </p>
          <p>
            <strong>Datos relacionados con Facebook:</strong> la tienda no guarda datos personales de usuarios de Facebook. El administrador
            puede desconectar la aplicación desde el panel de la tienda en cualquier momento; eso borra el acceso guardado. También puedes
            retirar el acceso de la app «Tesoros Infantiles» desde Facebook: Configuración y privacidad → Configuración → Integraciones
            comerciales (o Apps y sitios web) → Eliminar.
          </p>
        </Section>

        <Section title="7. Cambios en esta política">
          <p>Si cambiamos esta política, publicaremos aquí la nueva versión con su fecha de actualización.</p>
        </Section>
      </div>
    </div>
  )
}
