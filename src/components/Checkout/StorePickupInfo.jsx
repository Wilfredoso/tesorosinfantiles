import React from 'react'
import { ExternalLink, MapPin } from 'lucide-react'
import { useStoreSettings } from '../../context/StoreSettingsContext.jsx'
import { buildMapUrl } from '../../lib/storeSettings.js'

// Datos de "Retiro → En tienda". Todo sale de store_settings (configurable por el admin).
export default function StorePickupInfo() {
  const { settings, status } = useStoreSettings()
  const address = settings.store_address?.trim()
  const mapUrl =
    settings.store_map_url?.trim() || buildMapUrl(settings.store_latitude, settings.store_longitude)

  return (
    <div className="space-y-3 rounded-2xl bg-sky-100 p-4 text-sm" aria-live="polite">
      <dl className="space-y-2">
        <div className="flex flex-wrap gap-x-2">
          <dt className="font-bold">Método de entrega:</dt>
          <dd>Retiro en tienda</dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="font-bold">Lugar de retiro:</dt>
          <dd>En tienda</dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="font-bold">Dirección:</dt>
          <dd>
            {address ||
              (status === 'loading'
                ? 'Cargando dirección…'
                : 'Te confirmaremos la dirección por WhatsApp.')}
          </dd>
        </div>
      </dl>
      {mapUrl && (
        <a
          href={mapUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-secondary !py-2 text-sm"
        >
          <MapPin size={16} aria-hidden="true" /> Ver ubicación
          <ExternalLink size={13} aria-hidden="true" />
          <span className="sr-only"> (se abre en una pestaña nueva)</span>
        </a>
      )}
    </div>
  )
}
