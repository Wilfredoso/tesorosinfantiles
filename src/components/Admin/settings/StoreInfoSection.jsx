import React, { Suspense, lazy, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { ExternalLink, LocateFixed, MapPinOff, Save, Facebook, Instagram, Youtube } from 'lucide-react'
import { supabase } from '../../../lib/supabase.js'
import { useStoreSettings } from '../../../context/StoreSettingsContext.jsx'
import FormField from '../FormField.jsx'
import {
  ADDRESS_MAX,
  buildMapUrl,
  formatWhatsappDisplay,
  isValidLatitude,
  isValidLongitude,
  isValidWhatsappNumber,
  normalizeWhatsappNumber,
  isValidSocialUrl,
  normalizeSocialUrl,
} from '../../../lib/storeSettings.js'

// Leaflet solo se descarga al abrir esta pestaña (no pesa en la tienda pública).
const LocationPicker = lazy(() => import('../LocationPicker.jsx'))

const fmt = (n) => (Number.isFinite(n) ? n.toFixed(6) : '')
const parseCoord = (s) => (String(s).trim() === '' ? null : Number(String(s).replace(',', '.')))

export default function StoreInfoSection() {
  const { settings, applySettings } = useStoreSettings()
  const [address, setAddress] = useState(settings.store_address)
  const [whatsapp, setWhatsapp] = useState(settings.whatsapp_number)
  const [lat, setLat] = useState(fmt(settings.store_latitude))
  const [lng, setLng] = useState(fmt(settings.store_longitude))
  const [fbUrl, setFbUrl] = useState(settings.social_facebook_url ?? '')
  const [igUrl, setIgUrl] = useState(settings.social_instagram_url ?? '')
  const [ttUrl, setTtUrl] = useState(settings.social_tiktok_url ?? '')
  const [ytUrl, setYtUrl] = useState(settings.social_youtube_url ?? '')
  const [saving, setSaving] = useState(false)
  const [locating, setLocating] = useState(false)

  const latNum = parseCoord(lat)
  const lngNum = parseCoord(lng)
  const waNormalized = normalizeWhatsappNumber(whatsapp)

  const errors = useMemo(() => {
    const e = {}
    if (address.length > ADDRESS_MAX) e.address = `Máximo ${ADDRESS_MAX} caracteres`
    if (!whatsapp.trim()) e.whatsapp = 'Ingresa el número de WhatsApp'
    else if (!isValidWhatsappNumber(waNormalized))
      e.whatsapp = 'Debe tener entre 8 y 15 dígitos, con código de país (ej. 59169413321)'
    const hasLat = lat.trim() !== ''
    const hasLng = lng.trim() !== ''
    if (hasLat !== hasLng) {
      if (!hasLat) e.lat = 'Falta la latitud (o borra también la longitud)'
      else e.lng = 'Falta la longitud (o borra también la latitud)'
    }
    if (hasLat && !isValidLatitude(latNum)) e.lat = 'Latitud inválida (entre -90 y 90)'
    if (hasLng && !isValidLongitude(lngNum)) e.lng = 'Longitud inválida (entre -180 y 180)'
    if (fbUrl.trim() && !isValidSocialUrl('facebook', fbUrl.trim()))
      e.facebook = 'URL inválida. Debe ser https://facebook.com/… o https://fb.com/…'
    if (igUrl.trim() && !isValidSocialUrl('instagram', igUrl.trim()))
      e.instagram = 'URL inválida. Debe ser https://instagram.com/…'
    if (ttUrl.trim() && !isValidSocialUrl('tiktok', ttUrl.trim()))
      e.tiktok = 'URL inválida. Debe ser https://tiktok.com/…'
    if (ytUrl.trim() && !isValidSocialUrl('youtube', ytUrl.trim()))
      e.youtube = 'URL inválida. Debe ser https://youtube.com/… o https://youtu.be/…'
    return e
  }, [address, whatsapp, waNormalized, lat, lng, latNum, lngNum, fbUrl, igUrl, ttUrl, ytUrl])

  const hasCoords = !errors.lat && !errors.lng && latNum !== null && lngNum !== null
  const mapUrl = hasCoords ? buildMapUrl(latNum, lngNum) : ''

  const dirty =
    address.trim() !== settings.store_address ||
    waNormalized !== settings.whatsapp_number ||
    (hasCoords ? fmt(latNum) : '') !== fmt(settings.store_latitude) ||
    (hasCoords ? fmt(lngNum) : '') !== fmt(settings.store_longitude) ||
    normalizeSocialUrl(fbUrl) !== (settings.social_facebook_url ?? null) ||
    normalizeSocialUrl(igUrl) !== (settings.social_instagram_url ?? null) ||
    normalizeSocialUrl(ttUrl) !== (settings.social_tiktok_url ?? null) ||
    normalizeSocialUrl(ytUrl) !== (settings.social_youtube_url ?? null)

  const setPosition = ({ lat: la, lng: lo }) => {
    setLat(fmt(la))
    setLng(fmt(lo))
  }

  const clearLocation = () => {
    setLat('')
    setLng('')
  }

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Tu navegador no permite obtener la ubicación')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        setLocating(false)
      },
      () => {
        toast.error('No se pudo obtener tu ubicación. Marca el punto en el mapa.')
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const discard = () => {
    setAddress(settings.store_address)
    setWhatsapp(settings.whatsapp_number)
    setLat(fmt(settings.store_latitude))
    setLng(fmt(settings.store_longitude))
    setFbUrl(settings.social_facebook_url ?? '')
    setIgUrl(settings.social_instagram_url ?? '')
    setTtUrl(settings.social_tiktok_url ?? '')
    setYtUrl(settings.social_youtube_url ?? '')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (Object.keys(errors).length) {
      toast.error('Revisa los campos marcados')
      return
    }
    setSaving(true)
    const payload = {
      store_address: address.trim() || null,
      store_latitude: hasCoords ? Number(fmt(latNum)) : null,
      store_longitude: hasCoords ? Number(fmt(lngNum)) : null,
      store_map_url: mapUrl || null,
      whatsapp_number: waNormalized,
      social_facebook_url: normalizeSocialUrl(fbUrl),
      social_instagram_url: normalizeSocialUrl(igUrl),
      social_tiktok_url: normalizeSocialUrl(ttUrl),
      social_youtube_url: normalizeSocialUrl(ytUrl),
    }
    let { data, error } = await supabase
      .from('store_settings')
      .update(payload)
      .eq('id', 1)
      .select()
      .maybeSingle()
    if (!error && !data) {
      // La fila única aún no existe: crearla
      ;({ data, error } = await supabase
        .from('store_settings')
        .insert({ id: 1, ...payload })
        .select()
        .single())
    }
    setSaving(false)
    if (error || !data) {
      console.error(error)
      toast.error('No se pudo guardar la información de la tienda')
      return
    }
    applySettings(data)
    setWhatsapp(data.whatsapp_number)
    toast.success('Información de la tienda guardada')
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      <div className="card p-5 sm:p-6 space-y-5">
        <h2 className="font-display font-semibold text-lg">Información de la tienda</h2>

        <FormField
          id="store-address"
          label="Dirección de la tienda"
          hint="Se mostrará a los clientes que elijan “Retiro en tienda”."
          error={errors.address}
        >
          {(a11y) => (
            <textarea
              {...a11y}
              rows={2}
              maxLength={ADDRESS_MAX + 50}
              placeholder="Calle, número, zona y referencia"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="input-field resize-none"
            />
          )}
        </FormField>

        <FormField
          id="store-whatsapp"
          label="Celular / WhatsApp de la tienda"
          hint="Aquí llegarán los pedidos. Incluye el código de país; si escribes 8 dígitos se agrega 591."
          error={errors.whatsapp}
          required
        >
          {(a11y) => (
            <div className="space-y-1.5">
              <input
                {...a11y}
                type="tel"
                inputMode="tel"
                autoComplete="off"
                placeholder="59169413321"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                className="input-field max-w-xs"
              />
              {isValidWhatsappNumber(waNormalized) && (
                <p className="text-xs text-ink/60 flex flex-wrap items-center gap-2">
                  Se usará: <strong>{formatWhatsappDisplay(waNormalized)}</strong>
                  <a
                    href={`https://wa.me/${waNormalized}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-coral-700 underline"
                  >
                    Probar en WhatsApp <ExternalLink size={12} aria-hidden="true" />
                  </a>
                </p>
              )}
            </div>
          )}
        </FormField>
      </div>

      <div className="card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display font-semibold text-lg">Ubicación en el mapa</h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={useMyLocation} disabled={locating} className="btn-secondary !py-1.5 !px-3 text-sm">
              <LocateFixed size={15} aria-hidden="true" /> {locating ? 'Buscando…' : 'Usar mi ubicación'}
            </button>
            <button
              type="button"
              onClick={clearLocation}
              disabled={!lat && !lng}
              className="btn-secondary !py-1.5 !px-3 text-sm disabled:opacity-50"
            >
              <MapPinOff size={15} aria-hidden="true" /> Quitar
            </button>
          </div>
        </div>

        <p className="text-sm text-ink/60">
          Toca el mapa o arrastra el marcador para fijar el punto exacto. También puedes escribir las coordenadas.
        </p>

        <Suspense fallback={<div className="h-72 rounded-2xl bg-ink/5 animate-pulse" aria-label="Cargando mapa" />}>
          <LocationPicker lat={hasCoords ? latNum : null} lng={hasCoords ? lngNum : null} onChange={setPosition} />
        </Suspense>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="store-lat" label="Latitud" error={errors.lat}>
            {(a11y) => (
              <input
                {...a11y}
                type="text"
                inputMode="decimal"
                placeholder="-17.393500"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="input-field"
              />
            )}
          </FormField>
          <FormField id="store-lng" label="Longitud" error={errors.lng}>
            {(a11y) => (
              <input
                {...a11y}
                type="text"
                inputMode="decimal"
                placeholder="-66.157000"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="input-field"
              />
            )}
          </FormField>
        </div>

        <div className="text-sm">
          <p className="font-semibold mb-1">Enlace del mapa</p>
          {mapUrl ? (
            <a
              href={mapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 break-all text-coral-700 underline"
            >
              {mapUrl} <ExternalLink size={13} aria-hidden="true" />
            </a>
          ) : (
            <p className="text-ink/50">Se genera automáticamente al fijar la ubicación.</p>
          )}
        </div>
      </div>

      <div className="card p-5 sm:p-6 space-y-5">
        <h2 className="font-display font-semibold text-lg">Redes sociales</h2>
        <p className="text-sm text-ink/60">
          Los íconos aparecerán en el footer solo para las redes que configures. Deja vacío para ocultar.
        </p>

        <FormField id="social-facebook" label="Facebook" error={errors.facebook}>
          {(a11y) => (
            <div className="flex items-center gap-2">
              <Facebook size={18} className="text-ink/40 shrink-0" aria-hidden="true" />
              <input
                {...a11y}
                type="url"
                placeholder="https://facebook.com/tu-pagina"
                value={fbUrl}
                onChange={(e) => setFbUrl(e.target.value)}
                className="input-field"
              />
            </div>
          )}
        </FormField>

        <FormField id="social-instagram" label="Instagram" error={errors.instagram}>
          {(a11y) => (
            <div className="flex items-center gap-2">
              <Instagram size={18} className="text-ink/40 shrink-0" aria-hidden="true" />
              <input
                {...a11y}
                type="url"
                placeholder="https://instagram.com/tu-perfil"
                value={igUrl}
                onChange={(e) => setIgUrl(e.target.value)}
                className="input-field"
              />
            </div>
          )}
        </FormField>

        <FormField id="social-tiktok" label="TikTok" error={errors.tiktok}>
          {(a11y) => (
            <div className="flex items-center gap-2">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-ink/40 shrink-0" aria-hidden="true">
                <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />
              </svg>
              <input
                {...a11y}
                type="url"
                placeholder="https://tiktok.com/@tu-perfil"
                value={ttUrl}
                onChange={(e) => setTtUrl(e.target.value)}
                className="input-field"
              />
            </div>
          )}
        </FormField>

        <FormField id="social-youtube" label="YouTube" error={errors.youtube}>
          {(a11y) => (
            <div className="flex items-center gap-2">
              <Youtube size={18} className="text-ink/40 shrink-0" aria-hidden="true" />
              <input
                {...a11y}
                type="url"
                placeholder="https://youtube.com/tu-canal"
                value={ytUrl}
                onChange={(e) => setYtUrl(e.target.value)}
                className="input-field"
              />
            </div>
          )}
        </FormField>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving || !dirty} className="btn-primary">
          <Save size={17} aria-hidden="true" /> {saving ? 'Guardando…' : 'Guardar cambios'}
        </button>
        {dirty && (
          <>
            <button type="button" onClick={discard} className="btn-secondary">
              Descartar
            </button>
            <span className="text-xs font-semibold text-ink/60" role="status">
              Hay cambios sin guardar
            </span>
          </>
        )}
      </div>
    </form>
  )
}
