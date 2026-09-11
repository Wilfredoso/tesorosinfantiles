import React from 'react'
import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="container-page py-24 text-center">
      <h1 className="font-display font-bold text-4xl mb-3">404</h1>
      <p className="text-ink/60 mb-6">No encontramos la página que buscas.</p>
      <Link to="/" className="btn-primary inline-flex">Volver al inicio</Link>
    </div>
  )
}
