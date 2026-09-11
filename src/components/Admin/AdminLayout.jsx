import React from 'react'
import { NavLink, Outlet, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { LayoutDashboard, Package, FolderTree, ClipboardList, LogOut } from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import Logo from '../UI/Logo.jsx'
import Spinner from '../UI/Spinner.jsx'

const navItems = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/productos', label: 'Productos', icon: Package },
  { to: '/admin/categorias', label: 'Categorías', icon: FolderTree },
  { to: '/admin/pedidos', label: 'Pedidos', icon: ClipboardList },
]

export default function AdminLayout() {
  const { session, loading, signOut } = useAuth()

  if (loading) return <Spinner label="Verificando sesión…" />
  if (!session) return <Navigate to="/admin/login" replace />

  return (
    <div className="min-h-screen flex bg-cream">
      <Toaster position="top-center" />
      <aside className="w-60 shrink-0 border-r border-ink/10 bg-white hidden md:flex flex-col">
        <div className="p-5 border-b border-ink/5">
          <Logo />
        </div>
        <nav className="flex-1 p-4 space-y-1">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-2xl px-4 py-2.5 text-sm font-semibold transition ${
                  isActive ? 'bg-coral-500 text-white' : 'text-ink/60 hover:bg-ink/5'
                }`
              }
            >
              <Icon size={17} /> {label}
            </NavLink>
          ))}
        </nav>
        <button
          onClick={signOut}
          className="m-4 flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold text-ink/60 hover:bg-coral-50 hover:text-coral-600 transition"
        >
          <LogOut size={17} /> Cerrar sesión
        </button>
      </aside>

      <div className="flex-1 min-w-0">
        <header className="md:hidden flex items-center justify-between p-4 border-b border-ink/10 bg-white">
          <Logo />
          <button onClick={signOut} className="text-sm text-ink/60"><LogOut size={18} /></button>
        </header>
        <main className="p-4 sm:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
