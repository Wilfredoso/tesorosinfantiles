import React, { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MAP_DEFAULT_CENTER, isValidLatitude, isValidLongitude } from '../../lib/storeSettings.js'

// Mapa OpenStreetMap + Leaflet: sin API key, sin facturación, sin claves expuestas.
// Clic en el mapa o arrastrar el marcador => onChange({ lat, lng }).
const PIN_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="34" height="44" viewBox="0 0 34 44" aria-hidden="true">
  <path d="M17 0C7.6 0 0 7.6 0 17c0 12.4 17 27 17 27s17-14.6 17-27C34 7.6 26.4 0 17 0z" fill="#F4884A" stroke="#B85526" stroke-width="1.5"/>
  <circle cx="17" cy="17" r="6.5" fill="#fff"/>
</svg>`

const pinIcon = L.divIcon({
  className: '',
  html: PIN_SVG,
  iconSize: [34, 44],
  iconAnchor: [17, 44],
})

export default function LocationPicker({ lat, lng, onChange }) {
  const elRef = useRef(null)
  const mapRef = useRef(null)
  const markerRef = useRef(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const hasPosition = isValidLatitude(lat) && isValidLongitude(lng)

  // Crear el mapa una sola vez
  useEffect(() => {
    const start = hasPosition ? { lat, lng } : MAP_DEFAULT_CENTER
    const map = L.map(elRef.current, { scrollWheelZoom: false }).setView(
      [start.lat, start.lng],
      hasPosition ? 16 : 13
    )
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map)
    map.on('click', (e) => onChangeRef.current({ lat: e.latlng.lat, lng: e.latlng.lng }))
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
      markerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sincronizar el marcador con las coordenadas (clic, arrastre o campos numéricos)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!hasPosition) {
      if (markerRef.current) {
        markerRef.current.remove()
        markerRef.current = null
      }
      return
    }
    const pos = [lat, lng]
    if (!markerRef.current) {
      const marker = L.marker(pos, { draggable: true, icon: pinIcon, title: 'Ubicación de la tienda' })
      marker.on('dragend', () => {
        const p = marker.getLatLng()
        onChangeRef.current({ lat: p.lat, lng: p.lng })
      })
      marker.addTo(map)
      markerRef.current = marker
    } else {
      markerRef.current.setLatLng(pos)
    }
    if (!map.getBounds().contains(pos)) map.setView(pos, Math.max(map.getZoom(), 15))
  }, [lat, lng, hasPosition])

  return (
    <div
      ref={elRef}
      role="region"
      aria-label="Mapa para seleccionar la ubicación de la tienda"
      className="relative isolate z-0 h-72 w-full overflow-hidden rounded-2xl border-2 border-ink/10"
    />
  )
}
