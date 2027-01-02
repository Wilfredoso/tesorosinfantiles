import React from 'react'
import { Instagram, Facebook, Youtube } from 'lucide-react'
import { configuredSocialKeys, HEADER_SOCIAL_ORDER, SOCIAL_KEYS } from '../../lib/socialLinks.js'

export { HEADER_SOCIAL_ORDER }

// V7 · F8 — Redes sociales de la tienda (Configuración → Tienda → Redes sociales), compartidas por el pie de
// página y la cabecera. Solo se muestran las que tienen enlace.

// Icono de TikTok (lucide no lo incluye)
export function TikTokIcon({ size = 16, ...props }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />
    </svg>
  )
}

// Orden del pie de página (sin cambios)
export const SOCIAL_NETWORKS = [
  { key: 'social_facebook_url', label: 'Facebook', Icon: Facebook },
  { key: 'social_instagram_url', label: 'Instagram', Icon: Instagram },
  { key: 'social_tiktok_url', label: 'TikTok', Icon: TikTokIcon },
  { key: 'social_youtube_url', label: 'YouTube', Icon: Youtube },
]

// Redes con enlace, en el orden pedido (por defecto, el del pie)
export function configuredSocials(settings = {}, order = SOCIAL_KEYS) {
  return configuredSocialKeys(settings, order)
    .map((key) => SOCIAL_NETWORKS.find((n) => n.key === key))
    .filter(Boolean)
    .map((n) => ({ ...n, url: String(settings[n.key]).trim() }))
}

// Iconos de la cabecera: botones redondos con el estilo de «Ver Carrito».
// size: lado del botón en px (32 escritorio/tablet, 26 celular).
export function HeaderSocialLinks({ socials, size = 32, className = '', testId }) {
  if (!socials.length) return null
  const icon = size >= 32 ? 16 : 14
  return (
    <ul className={`flex shrink-0 items-center ${size >= 32 ? 'gap-1.5' : 'gap-1'} ${className}`} aria-label="Redes sociales" data-testid={testId}>
      {socials.map(({ key, label, Icon, url }) => (
        <li key={key}>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${label} (se abre en una pestaña nueva)`}
            title={label}
            className="flex items-center justify-center rounded-full bg-white/10 text-white/80 transition hover:bg-white/20 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            style={{ width: size, height: size }}
            data-social={key}
          >
            <Icon size={icon} aria-hidden="true" />
          </a>
        </li>
      ))}
    </ul>
  )
}
