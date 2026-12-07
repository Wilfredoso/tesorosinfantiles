import React from 'react'
import { Link } from 'react-router-dom'
import { isInternalUrl } from '../../lib/heroButtons.js'

const SHAPE = {
  square: 'rounded-none aspect-square',
  'square-rounded': 'rounded-xl aspect-square',
  rectangle: 'rounded-none',
  'rectangle-rounded': 'rounded-xl',
  circle: 'rounded-full aspect-square',
  oval: 'rounded-full',
  link: 'underline underline-offset-4 !p-0 !min-h-0 py-1',
}
const BOX = {
  sm: 'text-xs px-3 py-1.5 min-h-[2rem]',
  md: 'text-sm px-4 py-2 min-h-[2.5rem]',
  lg: 'text-base px-6 py-3 min-h-[3rem]',
}
// Círculo y cuadrado necesitan un lado mínimo para que el texto quepa
const SQUARE_MIN = { sm: 'min-w-[3.5rem] !p-2', md: 'min-w-[4.5rem] !p-2', lg: 'min-w-[5.5rem] !p-3' }
const WEIGHT = { normal: 'font-normal', semibold: 'font-semibold', bold: 'font-bold' }
const FONT = { display: 'font-display', body: 'font-body' }

// UN solo botón para Banner y Hero. Ruta interna -> navegación de la app; https:// -> pestaña nueva.
// En `preview` (editor) no navega, pero se ve y se enfoca igual.
export default function HeroButton({ button, preview = false, fonts = null }) {
  const isLink = button.style === 'link'
  const custom = typeof button.font === 'string' && button.font.startsWith('f:') ? fonts?.get(button.font) : null
  const squareLike = ['square', 'square-rounded', 'circle'].includes(button.style)
  const className = [
    'pointer-events-auto inline-flex items-center justify-center whitespace-pre-line text-center leading-tight',
    'transition hover:brightness-95 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100',
    'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-ink',
    SHAPE[button.style] || SHAPE['rectangle-rounded'],
    BOX[button.size] || BOX.md,
    squareLike ? SQUARE_MIN[button.size] || SQUARE_MIN.md : '',
    WEIGHT[button.weight] || WEIGHT.bold,
    custom ? '' : FONT[button.font] || FONT.body,
  ].join(' ')
  const style = {
    ...(isLink ? { color: button.text_color } : { backgroundColor: button.bg_color, color: button.text_color }),
    ...(custom ? { fontFamily: `"${custom.family}", ${custom.fallback || 'sans-serif'}` } : {}),
  }

  if (preview) {
    return (
      <a href={button.url} onClick={(e) => e.preventDefault()} tabIndex={-1} draggable={false} className={className} style={style}>
        {button.label}
      </a>
    )
  }
  if (isInternalUrl(button.url)) {
    return (
      <Link to={button.url} className={className} style={style}>
        {button.label}
      </Link>
    )
  }
  return (
    <a href={button.url} target="_blank" rel="noopener noreferrer" className={className} style={style}>
      {button.label}
      <span className="sr-only"> (se abre en una pestaña nueva)</span>
    </a>
  )
}
