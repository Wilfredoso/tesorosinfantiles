import React, { useLayoutEffect, useRef, useState } from 'react'
import { Monitor, Smartphone, Tablet } from 'lucide-react'
import BannerSlideView from '../../UI/BannerSlideView.jsx'
import { boxWidthFor, normalizeSize } from '../../../lib/heroDesign.js'

// width/height = pantalla simulada (las alturas «pantalla completa» y «% de la pantalla» se calculan con ella)
export const DEVICES = [
  { id: 'desktop', label: 'Escritorio', width: 1440, height: 900, icon: Monitor },
  { id: 'tablet', label: 'Tablet', width: 768, height: 1024, icon: Tablet },
  { id: 'mobile', label: 'Móvil', width: 375, height: 812, icon: Smartphone },
]

// Dibuja el slide al ANCHO real del dispositivo y lo escala para que quepa en el editor.
// Usa el mismo BannerSlideView de la tienda: lo que se ve aquí es lo que verá el visitante.
function ScaledFrame({ width, children }) {
  const outerRef = useRef(null)
  const innerRef = useRef(null)
  const [scale, setScale] = useState(1)
  const [innerHeight, setInnerHeight] = useState(null)

  useLayoutEffect(() => {
    const outer = outerRef.current
    const inner = innerRef.current
    if (!outer || !inner) return undefined
    const update = () => {
      const avail = outer.getBoundingClientRect().width
      if (avail) setScale(Math.min(1, avail / width))
      setInnerHeight(inner.offsetHeight || null)
    }
    update()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(update)
    ro.observe(outer)
    ro.observe(inner)
    return () => ro.disconnect()
  }, [width])

  return (
    <div
      ref={outerRef}
      className="mx-auto overflow-hidden rounded-3xl"
      style={{ maxWidth: width, height: innerHeight ? innerHeight * scale : undefined }}
    >
      <div ref={innerRef} style={{ width, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
        {children}
      </div>
    </div>
  )
}

// V5-3: onPointDrag (mover textos con posición personalizada) y animationKey (repetir animaciones)
// V6-1: variant = 'panel' → cabecera del panel derecho del editor (heroRediseñado.png); 'default' = V5
// (Historial y Simulación siguen usando la cabecera compacta).
export default function PreviewFrame({ slide, device, onDeviceChange, onPointDrag = null, animationKey = '', variant = 'default' }) {
  const current = DEVICES.find((d) => d.id === device) || DEVICES[0]
  const panel = variant === 'panel'
  return (
    <div className={panel ? 'space-y-3' : 'space-y-2'}>
      <div className={`flex flex-wrap items-center justify-between gap-2 ${panel ? 'border-b border-coral-100 pb-3' : ''}`}>
        {panel ? (
          <p className="flex items-center gap-2 font-display text-lg font-semibold text-coral-700">
            <Monitor size={20} aria-hidden="true" /> Vista previa
          </p>
        ) : (
          <p className="text-sm font-semibold">Vista previa</p>
        )}
        <div role="radiogroup" aria-label="Dispositivo de la vista previa" className={panel ? 'flex flex-wrap gap-2' : 'flex gap-1 rounded-full bg-ink/5 p-1'}>
          {DEVICES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={device === id}
              onClick={() => onDeviceChange(id)}
              className={
                panel
                  ? `flex items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-sm font-semibold transition focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-coral-500 ${
                      device === id ? 'border-coral-500 bg-white text-coral-700 shadow-sm' : 'border-transparent bg-ink/5 text-ink/70 hover:text-ink'
                    }`
                  : `flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-coral-500 ${
                      device === id ? 'bg-white shadow-sm' : 'text-ink/60 hover:text-ink'
                    }`
              }
            >
              <Icon size={panel ? 16 : 14} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
      </div>
      <ScaledFrame width={current.width} key={current.id}>
        {/* Se dibuja con el mismo marco de la tienda: ancho del sitio, ancho completo o hasta 1600/1920 px */}
        <div className="bg-cream" style={{ width: current.width }}>
          <div
            className="mx-auto"
            style={{ width: boxWidthFor(slide.kind === 'hero' ? slide.design?.size : null, current.width) }}
          >
            <BannerSlideView slide={slide} preview sizeOverride={current.id} viewport={{ h: current.height, above: 64 }} onPointDrag={onPointDrag} animationKey={animationKey} />
          </div>
        </div>
      </ScaledFrame>
      <p className="text-center text-xs text-ink/45">
        {current.label} · pantalla de {current.width} × {current.height} px
        {slide.kind === 'hero' && normalizeSize(slide.design?.size)?.height.mode === 'screen' ? ' · alto = pantalla completa' : ''}
      </p>
    </div>
  )
}
