import React from 'react'
import { Outlet } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import Navbar from './Navbar.jsx'
import Footer from './Footer.jsx'
import PromoBar from './PromoBar.jsx'

export default function Layout() {
  return (
    <div className="min-h-screen flex flex-col">
      <Toaster position="top-center" toastOptions={{ style: { fontFamily: 'Nunito, sans-serif' } }} />
      <PromoBar />
      <Navbar />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}
