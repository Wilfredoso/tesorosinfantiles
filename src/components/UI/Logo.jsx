import React from 'react'
import { Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStoreSettings } from '../../context/StoreSettingsContext.jsx'

// V7-4: size="panel" agranda el logo en el panel de administración (barra lateral y cabecera móvil).
// Navbar, Footer y AdminLogin siguen usando el tamaño por defecto, sin cambios.
const SIZES = {
  default: { img: 'h-9 w-auto max-w-[160px]', badge: 'h-9 w-9', icon: 18, text: 'text-lg sm:text-xl' },
  panel: { img: 'h-12 w-auto max-w-[180px] md:h-20 md:max-w-[200px]', badge: 'h-11 w-11 md:h-12 md:w-12', icon: 22, text: 'text-xl md:text-2xl' },
}

export default function Logo({ className = '', light = false, size = 'default' }) {
  const { settings } = useStoreSettings()
  const logoUrl = settings.site_logo_url
  const s = SIZES[size] || SIZES.default

  return (
    <Link to="/" className={`flex items-center gap-2 group ${className}`}>
      {logoUrl ? (
        <img
          src={logoUrl}
          alt="Tesoros Infantiles"
          className={`${s.img} object-contain shrink-0`}
          data-logo-size={size}
        />
      ) : (
        <>
          <span className={`relative flex ${s.badge} items-center justify-center rounded-blob bg-coral-500 text-white shrink-0 transition group-hover:rotate-6`}>
            <Sparkles size={s.icon} strokeWidth={2.5} />
          </span>
          <span className={`font-display font-bold ${s.text} leading-none`}>
            <span className={light ? 'text-white' : 'text-coral-600'}>Tesoros</span>{' '}
            <span className={light ? 'text-sun-400' : 'text-mint-600'}>Infantiles</span>
          </span>
        </>
      )}
    </Link>
  )
}
