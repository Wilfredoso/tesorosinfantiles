import React, { useState } from 'react'
import { ImageOff } from 'lucide-react'

// V7-M5 — Imagen de Meta que, si no carga (dirección rota o vencida), muestra «No disponible» en vez del ícono roto.
export default function SafeImg({ src, alt = '', className = '', label = true }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken)
    return (
      <span className={`flex flex-col items-center justify-center gap-1 bg-ink/5 text-ink/35 ${className}`} title="Imagen no disponible">
        <ImageOff size={16} aria-hidden="true" />
        {label && <span className="text-[10px] leading-none">No disponible</span>}
      </span>
    )
  return <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className={`bg-ink/5 object-cover ${className}`} />
}
