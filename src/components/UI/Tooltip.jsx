import React, { useId } from 'react'

// V7 · FASE 3: texto informativo al pasar el mouse (y al llegar con el teclado) sobre un botón.
// Solo estilos: va superpuesto (absolute), no recibe clics y no cambia la distribución de la ficha.
// En pantallas táctiles el botón funciona con un toque como siempre; su nombre accesible no cambia.
// align: 'center' (por defecto) o 'end' (alineado al borde derecho del botón: para el último botón de una fila,
// así el texto nunca sale de la pantalla en celulares).
export default function Tooltip({ text, children, className = '', align = 'center' }) {
  const id = useId()
  return (
    <span className={`group/tt relative inline-flex ${className}`}>
      {children}
      <span
        id={id}
        role="tooltip"
        className={`pointer-events-none absolute bottom-full z-20 mb-2 ${align === 'end' ? 'right-0' : 'left-1/2 -translate-x-1/2'} translate-y-1 whitespace-nowrap rounded-lg bg-navy-500 px-2.5 py-1 text-xs font-semibold text-white opacity-0 shadow-lg transition duration-150 group-focus-within/tt:translate-y-0 group-focus-within/tt:opacity-100 group-hover/tt:translate-y-0 group-hover/tt:opacity-100 motion-reduce:transition-none`}
        data-testid="tooltip"
      >
        {text}
        <span className={`absolute top-full border-4 border-transparent border-t-navy-500 ${align === 'end' ? 'right-4' : 'left-1/2 -translate-x-1/2'}`} aria-hidden="true" />
      </span>
    </span>
  )
}
