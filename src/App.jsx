import React, { lazy, Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext.jsx'
import { StoreSettingsProvider } from './context/StoreSettingsContext.jsx'

import Layout from './components/Layout/Layout.jsx'
import Home from './pages/Home.jsx'
import Store from './pages/Store.jsx'
import ProductDetail from './pages/ProductDetail.jsx'
import ProductShortLink from './pages/ProductShortLink.jsx'
import Cart from './pages/Cart.jsx'
import Checkout from './pages/Checkout.jsx'
import NotFound from './pages/NotFound.jsx'
import Privacy from './pages/Privacy.jsx'

import AdminLogin from './pages/AdminLogin.jsx'
import AdminLayout from './components/Admin/AdminLayout.jsx'
import AdminProducts from './pages/admin/AdminProducts.jsx'
import AdminCategories from './pages/admin/AdminCategories.jsx'
import AdminOrders from './pages/admin/AdminOrders.jsx'
import AdminSettings from './pages/admin/AdminSettings.jsx'
import AdminHero from './pages/admin/AdminHero.jsx'
import AdminHeroEditor from './pages/admin/AdminHeroEditor.jsx'
import Spinner from './components/UI/Spinner.jsx'
// V6-5: el Dashboard (gráficos y estadísticas) solo lo usan administradores: se descarga al abrirlo
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard.jsx'))
// V7-M1: módulo de Facebook (solo administradores) — también se descarga al abrirlo
const AdminFacebook = lazy(() => import('./pages/admin/AdminFacebook.jsx'))

export default function App() {
  return (
    <AuthProvider>
      <StoreSettingsProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
            <Route path="/tienda" element={<Store />} />
            <Route path="/producto/:id" element={<ProductDetail />} />
            {/* V7 · F7: enlace corto de los mensajes de WhatsApp */}
            <Route path="/p/:code" element={<ProductShortLink />} />
            <Route path="/carrito" element={<Cart />} />
            <Route path="/pedido" element={<Checkout />} />
            <Route path="/privacidad" element={<Privacy />} />
          </Route>

          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin" element={<AdminLayout />}>
            <Route
              index
              element={
                <Suspense fallback={<Spinner label="Cargando Dashboard…" />}>
                  <AdminDashboard />
                </Suspense>
              }
            />
            <Route path="productos" element={<AdminProducts />} />
            <Route path="categorias" element={<AdminCategories />} />
            <Route path="pedidos" element={<AdminOrders />} />
            <Route path="hero" element={<AdminHero />} />
            {/* V5-5: crear/editar Hero y slides como páginas (antes ventanas) */}
            <Route path="hero/nuevo" element={<AdminHeroEditor kind="hero" />} />
            <Route path="hero/:id/editar" element={<AdminHeroEditor kind="hero" />} />
            <Route path="hero/slides/nuevo" element={<AdminHeroEditor kind="banner" />} />
            <Route path="hero/slides/:id/editar" element={<AdminHeroEditor kind="banner" />} />
            <Route path="configuracion" element={<AdminSettings />} />
            <Route
              path="facebook"
              element={
                <Suspense fallback={<Spinner label="Cargando módulo de Facebook…" />}>
                  <AdminFacebook />
                </Suspense>
              }
            />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </StoreSettingsProvider>
    </AuthProvider>
  )
}
