import React from 'react'
import { NavLink, Outlet, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { LayoutDashboard, Package, FolderTree, ClipboardList, Settings, LogOut, Images, Facebook } from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import Logo from '../UI/Logo.jsx'
import Spinner from '../UI/Spinner.jsx'
import { versionLabel } from '../../lib/appVersion.js'

// V7 · F9: versión publicada (se calcula una vez)
const VERSION = versionLabel()

const navItems = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/productos', label: 'Productos', icon: Package },
  { to: '/admin/categorias', label: 'Categorías', icon: FolderTree },
  { to: '/admin/pedidos', label: 'Pedidos', icon: ClipboardList },
  { to: '/admin/hero', label: 'Editor Hero', icon: Images },
  { to: '/admin/facebook', label: 'Facebook', icon: Facebook }, // V7-M1
  { to: '/admin/configuracion', label: 'Configuración', icon: Settings },
]

export default function AdminLayout() {
  const { session, loading, signOut } = useAuth()

  if (loading) return <Spinner label="Verificando sesión…" />
  if (!session) return <Navigate to="/admin/login" replace />

  return (
    <div className="min-h-screen flex bg-cream">
      <Toaster position="top-center" />
      {/* V6-5: estilo de DashboardRediseñado.png (panel blanco redondeado, elementos más grandes). Mismas rutas y sesión. */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col p-3 md:flex">
        <div className="flex h-full flex-col rounded-3xl bg-white shadow-[0_6px_24px_-14px_rgba(46,42,38,0.3)]">
        <div className="p-5 border-b border-ink/5">
          <Logo size="panel" className="justify-center" />
        </div>
        <nav aria-label="Secciones del panel" className="flex-1 space-y-1 p-3">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-2xl px-4 py-3 text-[15px] font-semibold transition ${
                  isActive ? 'bg-orange-600 text-white shadow-sm' : 'text-ink/75 hover:bg-orange-50 hover:text-ink'
                }`
              }
            >
              <Icon size={19} aria-hidden="true" /> {label}
            </NavLink>
          ))}
        </nav>
        <button
          onClick={signOut}
          className="m-4 flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold text-ink/60 hover:bg-coral-50 hover:text-coral-600 transition"
        >
          <LogOut size={17} aria-hidden="true" /> Cerrar sesión
        </button>
        <p className="px-5 pb-4 -mt-2 text-[11px] leading-snug text-ink/40" data-testid="admin-version">{VERSION}</p>
        </div>
      </aside>

      <div className="flex-1 min-w-0">
        <header className="md:hidden flex items-center justify-between p-4 border-b border-ink/10 bg-white">
          <Logo size="panel" />
          <span className="ml-auto mr-3 text-[10px] leading-tight text-ink/40 text-right" data-testid="admin-version-mobile">{VERSION}</span>
          <button onClick={signOut} className="text-sm text-ink/60"><LogOut size={18} /></button>
        </header>
        <nav
          aria-label="Secciones del panel"
          className="md:hidden flex gap-1 overflow-x-auto border-b border-ink/10 bg-white px-3 py-2"
        >
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold transition ${
                  isActive ? 'bg-coral-500 text-white' : 'text-ink/60 hover:bg-ink/5'
                }`
              }
            >
              <Icon size={15} aria-hidden="true" /> {label}
            </NavLink>
          ))}
        </nav>
        <main className="p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
