import React, { useRef } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { Megaphone, Store, Image, FileText } from 'lucide-react'
import { useStoreSettings } from '../../context/StoreSettingsContext.jsx'
import { isMissingTableError } from '../../lib/storeSettings.js'
import Spinner from '../../components/UI/Spinner.jsx'
import StoreInfoSection from '../../components/Admin/settings/StoreInfoSection.jsx'
import PromoBarSection from '../../components/Admin/settings/PromoBarSection.jsx'
import LogoSection from '../../components/Admin/settings/LogoSection.jsx'
import CatalogPdfSection from '../../components/Admin/settings/CatalogPdfSection.jsx'

const TABS = [
  { id: 'tienda', label: 'Tienda', icon: Store, Panel: StoreInfoSection },
  { id: 'promobar', label: 'PromoBar', icon: Megaphone, Panel: PromoBarSection },
  { id: 'logo', label: 'Logo', icon: Image, Panel: LogoSection },
  { id: 'catalogo-pdf', label: 'Catálogo PDF', icon: FileText, Panel: CatalogPdfSection }, // V7-4
]

export default function AdminSettings() {
  const { status, error, refresh } = useStoreSettings()
  const [params, setParams] = useSearchParams()
  const tabRefs = useRef({})

  // El Banner ahora se administra en Editor Hero: los enlaces antiguos siguen funcionando
  if (params.get('tab') === 'banner') return <Navigate to="/admin/hero?tab=banner" replace />

  const active = TABS.find((t) => t.id === params.get('tab')) || TABS[0]
  const select = (id) => setParams({ tab: id }, { replace: true })

  const onKeyDown = (e, index) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const next = TABS[(index + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length]
    select(next.id)
    tabRefs.current[next.id]?.focus()
  }

  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 font-display text-2xl font-bold">Configuración</h1>
      <p className="mb-6 text-sm text-ink/60">Datos globales de la tienda, PromoBar, logo y textos del Catálogo PDF. Los slides del banner están en Editor Hero.</p>

      {status === 'loading' && <Spinner label="Cargando configuración…" />}

      {status === 'error' && (
        <div role="alert" className="card space-y-3 p-6">
          <p className="font-semibold">No se pudo cargar la configuración.</p>
          {isMissingTableError(error) ? (
            <p className="text-sm text-ink/60">
              Falta ejecutar la migración <code>005_v3_settings.sql</code> en Supabase (SQL Editor).
            </p>
          ) : (
            <p className="text-sm text-ink/60">Revisa tu conexión e inténtalo de nuevo.</p>
          )}
          <button onClick={refresh} className="btn-secondary">
            Reintentar
          </button>
        </div>
      )}

      {status === 'ready' && (
        <>
          <div role="tablist" aria-label="Secciones de configuración" className="mb-6 flex gap-1 overflow-x-auto rounded-full bg-ink/5 p-1">
            {TABS.map(({ id, label, icon: Icon }, index) => {
              const selected = id === active.id
              return (
                <button
                  key={id}
                  ref={(el) => (tabRefs.current[id] = el)}
                  role="tab"
                  id={`tab-${id}`}
                  aria-selected={selected}
                  aria-controls={`panel-${id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => select(id)}
                  onKeyDown={(e) => onKeyDown(e, index)}
                  className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${
                    selected ? 'bg-white text-ink shadow-sm' : 'text-ink/60 hover:text-ink'
                  }`}
                >
                  <Icon size={16} aria-hidden="true" /> {label}
                </button>
              )
            })}
          </div>

          <div role="tabpanel" id={`panel-${active.id}`} aria-labelledby={`tab-${active.id}`}>
            <active.Panel key={active.id} />
          </div>
        </>
      )}
    </div>
  )
}
