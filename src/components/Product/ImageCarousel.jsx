import React, { useState } from 'react'

export default function ImageCarousel({ images = [], alt }) {
  const [active, setActive] = useState(0)
  const list = images.length ? images : [null]

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="aspect-square rounded-3xl bg-sun-50 overflow-hidden border border-ink/5">
        {list[active] ? (
          <img src={list[active]} alt={alt} className="h-full w-full object-cover" />
        ) : (
          <div className="h-full w-full flex items-center justify-center text-ink/30 font-display">
            Sin imagen
          </div>
        )}
      </div>
      {list.length > 1 && (
        // V7 · FASE 3b: las miniaturas pasan a otra fila en vez de ensanchar la página en celulares
        <div className="flex flex-wrap gap-2" data-testid="product-thumbnails">
          {list.map((img, idx) => (
            <button
              key={idx}
              onClick={() => setActive(idx)}
              className={`h-16 w-16 rounded-xl overflow-hidden border-2 shrink-0 transition ${
                active === idx ? 'border-coral-500' : 'border-transparent opacity-70 hover:opacity-100'
              }`}
            >
              <img src={img} alt={`${alt} miniatura ${idx + 1}`} className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
