import React from 'react'
import { Link } from 'react-router-dom'
import { MessageCircle, Instagram, Facebook, Youtube, MapPin } from 'lucide-react'
import Logo from '../UI/Logo.jsx'
import { useStoreSettings } from '../../context/StoreSettingsContext.jsx'
import { formatWhatsappDisplay, buildMapsLink } from '../../lib/storeSettings.js'
import { useCategories } from '../../hooks/useProducts.js'
import { categorySlug } from '../../lib/categories.js'

// Icono de TikTok (lucide no lo incluye)
function TikTokIcon({ size = 16, ...props }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />
    </svg>
  )
}

const SOCIAL_NETWORKS = [
  { key: 'social_facebook_url',  label: 'Facebook',  Icon: Facebook },
  { key: 'social_instagram_url', label: 'Instagram', Icon: Instagram },
  { key: 'social_tiktok_url',    label: 'TikTok',    Icon: TikTokIcon },
  { key: 'social_youtube_url',   label: 'YouTube',   Icon: Youtube },
]

export default function Footer() {
  const { settings } = useStoreSettings()
  const whatsapp = settings.whatsapp_number
  const { categories } = useCategories() // solo activas

  // Solo las redes configuradas
  const socialLinks = SOCIAL_NETWORKS.filter(({ key }) => settings[key])

  // Enlace de ubicación: por coordenadas si hay, por dirección si no, oculto si ninguno
  const address = settings.store_address
  const mapsLink = buildMapsLink(address, settings.store_latitude, settings.store_longitude)
  const hasLocation = address || mapsLink

  return (
    <footer className="mt-20 bg-ink text-cream/90">
      <div className="container-page py-12 grid gap-10 sm:grid-cols-2 md:grid-cols-4">
        <div>
          <Logo className="[&_span]:text-cream" />
          <p className="mt-3 text-sm text-cream/60 max-w-xs">
            Juguetes, libros, material escolar y experiencias de aprendizaje para acompañar a
            cada niño y niña en su desarrollo.
          </p>
        </div>

        {categories.length > 0 && (
          <div>
            <h4 className="font-display font-semibold mb-3 text-sm tracking-wide">Categorías</h4>
            <ul className="space-y-2 text-sm text-cream/60">
              {categories.map((cat) => (
                <li key={cat.id}>
                  <Link to={`/tienda?categoria=${categorySlug(cat)}`} className="hover:text-coral-400">
                    {cat.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <h4 className="font-display font-semibold mb-3 text-sm tracking-wide">Ayuda</h4>
          <ul className="space-y-2 text-sm text-cream/60">
            <li><Link to="/tienda" className="hover:text-coral-400">Ver catálogo</Link></li>
            <li><Link to="/carrito" className="hover:text-coral-400">Mi carrito</Link></li>
            <li><Link to="/privacidad" className="hover:text-coral-400">Política de privacidad</Link></li>
            <li><Link to="/admin/login" className="hover:text-coral-400">Panel admin</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="font-display font-semibold mb-3 text-sm tracking-wide">Contacto</h4>
          <ul className="space-y-3 text-sm text-cream/60">
            <li>
              <a
                href={`https://wa.me/${whatsapp}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 hover:text-coral-400"
              >
                <MessageCircle size={16} aria-hidden="true" /> {formatWhatsappDisplay(whatsapp)}
                <span className="sr-only"> (WhatsApp, se abre en una pestaña nueva)</span>
              </a>
            </li>
            {hasLocation && (
              <li>
                {mapsLink ? (
                  <a
                    href={mapsLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 hover:text-coral-400"
                  >
                    <MapPin size={16} aria-hidden="true" /> {address || 'Ver en el mapa'}
                    <span className="sr-only"> (Google Maps, se abre en una pestaña nueva)</span>
                  </a>
                ) : (
                  <span className="flex items-center gap-2">
                    <MapPin size={16} aria-hidden="true" /> {address}
                  </span>
                )}
              </li>
            )}
          </ul>
          {socialLinks.length > 0 && (
            <div className="flex gap-3 mt-4">
              {socialLinks.map(({ key, label, Icon }) => (
                <a
                  key={key}
                  href={settings[key]}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${label} (se abre en una pestaña nueva)`}
                  className="h-9 w-9 flex items-center justify-center rounded-full bg-white/10 hover:bg-coral-500 transition"
                >
                  <Icon size={16} aria-hidden="true" />
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-cream/40">
        © {new Date().getFullYear()} Tesoros Infantiles. Todos los derechos reservados.
      </div>
    </footer>
  )
}
