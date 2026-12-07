import React, { useEffect, useRef } from 'react'
import { Outlet } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import Navbar from './Navbar.jsx'
import Footer from './Footer.jsx'
import PromoBar from './PromoBar.jsx'

export default function Layout() {
  const mainRef = useRef(null)

  // Publica en --above-main el alto de lo que queda sobre el contenido (aviso + barra superior), para que
  // un Hero de «pantalla completa» ocupe exactamente el alto visible del navegador bajo la barra.
  useEffect(() => {
    const update = () => {
      const top = mainRef.current?.offsetTop
      if (typeof top === 'number') document.documentElement.style.setProperty('--above-main', `${top}px`)
    }
    update()
    window.addEventListener('resize', update)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    ro?.observe(document.body)
    return () => {
      window.removeEventListener('resize', update)
      ro?.disconnect()
    }
  }, [])

  return (
    <div className="min-h-screen flex flex-col">
      <Toaster position="top-center" toastOptions={{ style: { fontFamily: 'Nunito, sans-serif' } }} />
      <PromoBar />
      <Navbar />
      <main ref={mainRef} className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}
