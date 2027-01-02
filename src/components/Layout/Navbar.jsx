import React, { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { Menu, X, Search } from 'lucide-react'
import CartIcon from '../UI/CartIcon.jsx'
import Logo from '../UI/Logo.jsx'
import { useCart } from '../../context/CartContext.jsx'
import { useStoreSettings } from '../../context/StoreSettingsContext.jsx'
import { HeaderSocialLinks, configuredSocials, HEADER_SOCIAL_ORDER } from '../UI/SocialIcons.jsx'

// V5-8: NavLink marca la página actual (naranja + subrayado, y aria-current="page").
// `end`: «Inicio» solo en «/» exacto (no en todas las rutas) y «Tienda» solo en /tienda.
const links = [
  { to: '/', label: 'Inicio', end: true },
  { to: '/tienda', label: 'Tienda', end: true },
]

export default function Navbar() {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const { totalItems } = useCart()
  const navigate = useNavigate()
  // V7 · F8: redes con enlace en Configuración → Tienda → Redes sociales (Facebook, TikTok, YouTube, Instagram)
  const { settings } = useStoreSettings()
  const socials = configuredSocials(settings, HEADER_SOCIAL_ORDER)
  const hasSocials = socials.length > 0
  // Con 3 o 4 redes no entran junto al texto en celulares de menos de 375 px: ahí se ve solo el carrito y su número
  const compactCart = socials.length >= 3

  const handleSearch = (e) => {
    e.preventDefault()
    navigate(`/tienda?buscar=${encodeURIComponent(search)}`)
    setOpen(false)
  }

  return (
    <header className="sticky top-0 z-40 bg-navy-500">
      {/* V7 · F8: en celular, separación de 8 px (antes 16) para que entren los iconos de redes */}
      <div className={`container-page flex items-center h-16 ${hasSocials ? 'gap-2 sm:gap-4' : 'gap-4'}`}>
        <Logo light />

        <nav className="hidden md:flex items-center gap-6 ml-6">
          {links.map((l) => (
            <NavLink
              key={l.label}
              to={l.to}
              end={l.end}
              className={({ isActive }) =>
                `relative py-1 font-body font-semibold text-sm transition after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:rounded-full after:transition ${
                  isActive ? 'text-coral-400 after:bg-coral-400' : 'text-white/70 hover:text-white after:bg-transparent'
                }`
              }
            >
              {l.label}
            </NavLink>
          ))}
        </nav>

        {/* V7 · F8: escritorio y tablet — iconos de redes justo antes de «Buscar productos…» */}
        <HeaderSocialLinks socials={socials} size={32} className="hidden sm:flex ml-auto" testId="header-socials" />

        <form onSubmit={handleSearch} className={`hidden sm:flex flex-1 max-w-xs relative ${hasSocials ? '' : 'ml-auto'}`}>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            type="search"
            placeholder="Buscar productos…"
            className="w-full rounded-full bg-white/10 text-white placeholder-white/50 px-4 py-2 pl-9 text-sm outline-none focus:bg-white/15 transition"
          />
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
        </form>

        <Link
          to="/carrito"
          className="relative flex items-center gap-2 rounded-full bg-white/10 hover:bg-white/20 transition shrink-0 text-white px-3 sm:px-4 py-2"
          aria-label="Ver carrito"
        >
          <span className="relative">
            <CartIcon size={19} />
            {totalItems > 0 && (
              <span className="absolute -top-2 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-coral-500 px-1 text-[10px] font-bold text-white">
                {totalItems}
              </span>
            )}
          </span>
          {/* V7 · F8: en celulares angostos (menos de 375 px) con 3 o 4 redes, solo el carrito y su número */}
          <span className={`text-sm font-semibold ${compactCart ? 'max-[374px]:hidden' : ''}`}>Ver Carrito</span>
        </Link>

        <button
          className="md:hidden flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white"
          onClick={() => setOpen((v) => !v)}
          aria-label="Abrir menú"
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>

        {/* V7 · F8: celular — iconos de redes después del menú, alineados a la derecha */}
        <HeaderSocialLinks socials={socials} size={26} className="sm:hidden ml-auto" testId="header-socials-mobile" />
      </div>

      {open && (
        <div className="md:hidden border-t border-white/10 bg-navy-600">
          <div className="container-page py-4 flex flex-col gap-4">
            <form onSubmit={handleSearch} className="relative">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                type="search"
                placeholder="Buscar productos…"
                className="w-full rounded-full bg-white/10 text-white placeholder-white/50 px-4 py-2 pl-9 text-sm outline-none"
              />
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
            </form>
            {links.map((l) => (
              <NavLink
                key={l.label}
                to={l.to}
                end={l.end}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  `w-fit border-b-2 pb-0.5 font-body font-semibold ${isActive ? 'border-coral-400 text-coral-400' : 'border-transparent text-white/80'}`
                }
              >
                {l.label}
              </NavLink>
            ))}
          </div>
        </div>
      )}
    </header>
  )
}
