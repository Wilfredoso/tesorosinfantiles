import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Facebook, RefreshCw, Plug, Newspaper, ShoppingBag, ClipboardCheck, Copy } from 'lucide-react'
import Spinner from '../../components/UI/Spinner.jsx'
import ConnectionPanel, { CALL_ERRORS } from '../../components/Admin/facebook/ConnectionPanel.jsx'
import SourceItemsPanel from '../../components/Admin/facebook/SourceItemsPanel.jsx'
import ReviewPanel from '../../components/Admin/facebook/ReviewPanel.jsx'
import DuplicatesPanel from '../../components/Admin/facebook/DuplicatesPanel.jsx'
import { getMetaStatus, metaResultMessage, connectionView } from '../../lib/metaApi.js'

// V7 — Panel → «Facebook». El navegador nunca recibe tokens: todo pasa por las funciones de Netlify.
//   M1: pestaña «Conexión» (OAuth oficial, estado, desconectar).
//   M2: pestañas «Publicaciones» y «Catálogo»: leer lo que hay en Facebook y revisarlo (sin crear productos).
//   M3: detección de productos y filtro del catálogo.  M4: pestaña «Revisión» y confirmación por publicación.
//   M5: importación como borrador.  M5b: pestaña «Posibles duplicados».

const TABS = [
  { id: 'conexion', label: 'Conexión', icon: Plug },
  { id: 'publicaciones', label: 'Publicaciones', icon: Newspaper, source: 'post' },
  { id: 'catalogo', label: 'Catálogo', icon: ShoppingBag, source: 'catalog' },
  { id: 'duplicados', label: 'Posibles duplicados', icon: Copy }, // V7-M5b
  { id: 'revision', label: 'Revisión', icon: ClipboardCheck }, // V7-M4
]

export default function AdminFacebook() {
  const [params, setParams] = useSearchParams()
  const [status, setStatus] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const shownResult = useRef(false)
  const tabRefs = useRef([])

  const load = useCallback(async (check = false) => {
    setLoadError(null)
    try {
      setStatus(await getMetaStatus(check))
      return true
    } catch (e) {
      setLoadError(e)
      return false
    }
  }, [])

  useEffect(() => {
    load(false)
  }, [load])

  // Resultado al volver de Facebook (?meta=…): se muestra una vez y se limpia la URL
  useEffect(() => {
    const code = params.get('meta')
    if (!code || shownResult.current) return
    shownResult.current = true
    const msg = metaResultMessage(code)
    if (msg) (msg.type === 'success' ? toast.success : msg.type === 'warning' ? toast : toast.error)(msg.text, { duration: 7000, icon: msg.type === 'warning' ? '⚠️' : undefined })
    const next = new URLSearchParams(params)
    next.delete('meta')
    next.set('tab', 'conexion')
    setParams(next, { replace: true })
  }, [params, setParams])

  const view = connectionView(status)
  const connected = view.key === 'connected' || view.key === 'partial'
  const active = TABS.find((t) => t.id === params.get('tab')) || (connected ? TABS[1] : TABS[0])

  const selectTab = (id) => {
    const next = new URLSearchParams(params)
    next.set('tab', id)
    next.delete('q')
    setParams(next, { replace: true })
  }
  const onTabKey = (e, i) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const j = (i + d + TABS.length) % TABS.length
    selectTab(TABS[j].id)
    tabRefs.current[j]?.focus()
  }

  return (
    <div className="max-w-5xl" data-testid="admin-facebook">
      <h1 className="mb-1 flex items-center gap-2 font-display text-2xl font-bold">
        <Facebook size={24} className="text-[#1877F2]" aria-hidden="true" /> Importar desde Facebook
      </h1>
      <p className="mb-5 max-w-3xl text-sm text-ink/60">
        Lee las publicaciones de la página de la tienda (y el catálogo, si Meta lo permite) para preparar productos en borrador. En esta
        etapa se leen, se detectan y se revisan: todavía no se crea ningún producto en la tienda.
      </p>

      {!status && !loadError && <Spinner label="Consultando la conexión…" />}

      {loadError && (
        <div role="alert" className="card max-w-3xl space-y-3 p-6" data-testid="facebook-load-error">
          <p className="font-semibold">No se pudo consultar la conexión.</p>
          <p className="text-sm text-ink/60">{CALL_ERRORS[loadError.code] || loadError.message}</p>
          <button type="button" onClick={() => load(false)} className="btn-secondary">
            <RefreshCw size={16} aria-hidden="true" /> Reintentar
          </button>
        </div>
      )}

      {status && !loadError && (
        <>
          <div role="tablist" aria-label="Secciones del módulo de Facebook" className="mb-6 flex max-w-2xl gap-1 overflow-x-auto rounded-full bg-ink/5 p-1">
            {TABS.map((t, i) => {
              const selected = t.id === active.id
              return (
                <button
                  key={t.id}
                  ref={(el) => (tabRefs.current[i] = el)}
                  type="button"
                  role="tab"
                  id={`fb-tab-${t.id}`}
                  aria-selected={selected}
                  aria-controls={`fb-panel-${t.id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => selectTab(t.id)}
                  onKeyDown={(e) => onTabKey(e, i)}
                  className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${
                    selected ? 'bg-white text-ink shadow-sm' : 'text-ink/60 hover:text-ink'
                  }`}
                  data-testid={`fb-tab-${t.id}`}
                >
                  <t.icon size={16} aria-hidden="true" /> {t.label}
                </button>
              )
            })}
          </div>

          <div role="tabpanel" id={`fb-panel-${active.id}`} aria-labelledby={`fb-tab-${active.id}`}>
            {active.source ? (
              <SourceItemsPanel key={active.source} source={active.source} status={status} connected={connected} />
            ) : active.id === 'duplicados' ? (
              <DuplicatesPanel key={`dup-${params.get('q') || ''}`} initialQuery={params.get('q') || ''} />
            ) : active.id === 'revision' ? (
              <ReviewPanel />
            ) : (
              <div className="max-w-3xl space-y-6">
                <ConnectionPanel status={status} reload={load} />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
