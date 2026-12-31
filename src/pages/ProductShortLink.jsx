import React, { useEffect, useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { shortCodeRange } from '../lib/siteUrl.js'
import Spinner from '../components/UI/Spinner.jsx'
import NotFound from './NotFound.jsx'

// V7 · F7 — Enlace corto /p/{código}: busca el producto cuyo id empieza con el código (8 caracteres)
// y lleva a /producto/{id}. Código inválido o sin producto → «Página no encontrada».
// Solo productos activos. Si dos compartieran el código (muy improbable), se usa el más antiguo, igual que la vista previa.
export default function ProductShortLink() {
  const { code } = useParams()
  const [state, setState] = useState({ status: 'loading', id: null })

  useEffect(() => {
    const range = shortCodeRange(code)
    if (!range) {
      setState({ status: 'missing', id: null })
      return undefined
    }
    let alive = true
    supabase
      .from('products')
      .select('id')
      .eq('is_active', true) // igual que la vista previa: solo productos publicados
      .gte('id', range.from)
      .lte('id', range.to)
      .order('created_at', { ascending: true })
      .limit(1)
      .then(({ data, error }) => {
        if (!alive) return
        const id = !error && Array.isArray(data) && data[0] ? data[0].id : null
        setState({ status: id ? 'found' : 'missing', id })
      })
    return () => {
      alive = false
    }
  }, [code])

  if (state.status === 'found') return <Navigate to={`/producto/${state.id}`} replace />
  if (state.status === 'missing') return <NotFound />
  return (
    <div className="container-page flex justify-center py-20" role="status" aria-live="polite">
      <Spinner />
      <span className="sr-only">Abriendo el producto…</span>
    </div>
  )
}
