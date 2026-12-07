import React, { useLayoutEffect, useRef, useState } from 'react'
import SlideMedia from './SlideMedia.jsx'
import HeroButton from './HeroButton.jsx'
import { getMediaKind } from '../../lib/media.js'
import { publicButtons, buttonSizeFor } from '../../lib/heroButtons.js'
import { arrangeBlocks, resolveDevicePlacements, presetsOf, H_ALIGN, TEXT_MODES, BUTTONS_MODES, normalizePlacements } from '../../lib/heroLayout.js'
import {
  BUILTIN_FONTS,
  customFontKeys,
  focalPosition,
  heroBox,
  isFullBleed,
  normalizeDesign,
  normalizeSize,
  overlayStyle,
  typographyFor,
  segmentStyled,
  animationStyle,
  partAnimationStyle,
} from '../../lib/heroDesign.js'
import { useSiteFonts } from '../../hooks/useSiteFonts.js'
import usePrefersReducedMotion from '../../hooks/usePrefersReducedMotion.js'

const FALLBACK_BG = '#61BBDB' // punto medio del degradado celeste de V3
const HEX = /^#[0-9A-Fa-f]{6}$/

// El tamaño sale del ANCHO REAL del contenedor (no de la pantalla): así la vista previa
// «Móvil» del editor se ve exactamente como en un teléfono, con el mismo componente.
const sizeFor = (w) => (w < 520 ? 'mobile' : w < 900 ? 'tablet' : 'desktop')

function useSlideSize(ref, override) {
  const [size, setSize] = useState(override || 'desktop')
  useLayoutEffect(() => {
    if (override) return undefined
    const el = ref.current
    if (!el) return undefined
    const w = el.getBoundingClientRect().width
    if (w) setSize(sizeFor(w))
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(([entry]) => setSize(sizeFor(entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref, override])
  return override || size
}

// Proporción 8:3 de siempre (banner y Hero sin tamaño propio)
const ROOT = { mobile: 'min-h-[12rem]', tablet: 'aspect-[8/3]', desktop: 'aspect-[8/3]' }
const PAD = { mobile: 'p-4', tablet: 'p-6', desktop: 'p-8' }
const ROW_START = { top: 'row-start-1', middle: 'row-start-2', bottom: 'row-start-3' }
const ROW_ALIGN_Y = { top: 'items-start', middle: 'items-center', bottom: 'items-end' }
const ROW_JUSTIFY_Y = { top: 'justify-start', middle: 'justify-center', bottom: 'justify-end' }
// V5-3: capa de posiciones libres con el mismo margen interior que la cuadrícula (= «área válida»)
const INSET = { mobile: 'inset-4', tablet: 'inset-6', desktop: 'inset-8' }
const BLOCK_ORDER = ['label', 'title', 'subtitle', 'description', 'buttons']
const BLOCK_NAME = { label: 'etiqueta', title: 'texto principal', subtitle: 'texto secundario', description: 'descripción', buttons: 'botones', text: 'textos' }
const clampPct = (n) => Math.round(Math.min(100, Math.max(0, n)) * 100) / 100
// Alineación horizontal según dónde está el punto (izquierda / centro / derecha)
const hFromX = (x) => (x <= 33.33 ? 'left' : x >= 66.67 ? 'right' : 'center')

// Imagen que sustituye al título (diseño ya hecho en una imagen). Si no carga, vuelve el texto.
function TitleImage({ image, alt, fallback, animation }) {
  const [failed, setFailed] = useState(false)
  if (failed) return fallback
  return (
    <img
      src={image.url}
      alt={alt}
      decoding="async"
      onError={() => setFailed(true)}
      className={`h-auto max-w-full ${animation ? 'hero-anim' : ''}`}
      style={{ width: `${image.widthPct}%`, ...(animation ? { animation } : {}) }}
    />
  )
}

// Vista de UN slide/Hero: la usan la tienda (banner y Hero) y la vista previa del editor.
// Capas: color de fondo -> medio (imagen/GIF/vídeo) + overlay -> textos y botones.
//   sizeSpec: tamaño que impone el carrusel (el del primer Hero) para que todos midan igual.
//   viewport: solo en la vista previa del editor ({ h, above }): las alturas de pantalla se refieren al dispositivo simulado.
//   animationKey: (editor) al cambiar, las animaciones iniciales se vuelven a reproducir.
//   onPointDrag(keys, {x, y}): (editor) hace movibles con mouse/táctil y teclado los bloques con posición libre.
export default function BannerSlideView({
  slide,
  className = '',
  active = true,
  priority = false,
  preview = false,
  carousel = false,
  sizeOverride,
  sizeSpec,
  viewport = null,
  animationKey = '',
  onPointDrag = null,
}) {
  const rootRef = useRef(null)
  const layerRef = useRef(null)
  const dragRef = useRef(null)
  // Con «reducir movimiento» no se anima nada (el contenido aparece directamente). Ver también index.css.
  const animate = !usePrefersReducedMotion()
  const size = useSlideSize(rootRef, sizeOverride)
  const design = normalizeDesign(slide?.design)

  const kind = getMediaKind(slide)
  const bg = HEX.test(slide?.background_color || '') ? slide.background_color : FALLBACK_BG
  const title = slide?.title?.trim()
  const subtitle = slide?.subtitle?.trim()
  const label = slide?.label?.trim()
  const description = slide?.description?.trim()
  const fonts = useSiteFonts(customFontKeys(slide))
  const buttons = publicButtons(slide)
  const shadow = kind !== 'none' ? { textShadow: '0 1px 8px rgba(0,0,0,0.35)' } : undefined

  // Tamaño propio: solo los Hero (el banner conserva 8:3)
  const spec = slide?.kind === 'hero' ? normalizeSize(sizeSpec !== undefined ? sizeSpec : slide?.design?.size) : null
  const box = spec ? heroBox(spec, size, viewport) : null
  const roundedCls = spec && isFullBleed(spec) ? 'rounded-none' : 'rounded-3xl'

  const titleImage = design.titleImage?.mode === 'replace' && title ? design.titleImage : null
  const referenceImage = preview && design.titleImage?.mode === 'reference' ? design.titleImage : null

  // V5-3: posiciones del dispositivo actual. Sin datos V5 = exactamente las posiciones V4.
  const resolved = resolveDevicePlacements(slide, size, buttons)
  const present = {
    label: Boolean(label),
    title: Boolean(title) || Boolean(titleImage),
    subtitle: Boolean(subtitle),
    description: Boolean(description),
    buttons: buttons.length > 0,
  }
  // V5-4: botones en posición independiente = un bloque por botón ('btn:<id>'); mover uno no mueve los demás
  const presets = presetsOf(resolved)
  const pointOf = (b) => (b.startsWith('btn:') ? resolved.button[b.slice(4)]?.point : resolved[b].point)
  const buttonsIndependent = buttons.length > 0 && normalizePlacements(slide?.design?.placements).buttonsMode === BUTTONS_MODES.INDEPENDENT
  const order = buttonsIndependent ? [...BLOCK_ORDER.filter((b) => b !== 'buttons'), ...buttons.map((b) => `btn:${b.id}`)] : BLOCK_ORDER
  if (buttonsIndependent) {
    present.buttons = false
    for (const b of buttons) {
      present[`btn:${b.id}`] = true
      presets[`btn:${b.id}`] = resolved.button[b.id]?.preset || presets.buttons
    }
  }
  // Los bloques con punto libre salen de la cuadrícula y se dibujan en la capa absoluta
  const inGrid = { ...present }
  const free = []
  const independent = slide?.text_position_mode === TEXT_MODES.INDEPENDENT
  for (const b of order) {
    const point = present[b] && pointOf(b)
    if (!point) continue
    inGrid[b] = false
    // Bloques en el MISMO punto se apilan juntos (p. ej. la etiqueta que sigue al título)
    const at = `${point.x}:${point.y}`
    const dragKey = b === 'buttons' || b.startsWith('btn:') ? b : independent ? b : 'text'
    const g = free.find((f) => f.at === at)
    if (g) {
      g.blocks.push(b)
      if (!g.dragKeys.includes(dragKey)) g.dragKeys.push(dragKey)
    } else free.push({ at, point, blocks: [b], dragKeys: [dragKey] })
  }
  // Clave ESTABLE (no depende de las coordenadas): al arrastrar o mover con flechas el bloque no se
  // vuelve a crear, así conserva el foco del teclado y la captura del puntero.
  for (const g of free) g.key = g.dragKeys.join('+')
  const rows = arrangeBlocks(presets, inGrid, order)
  const mobile = size === 'mobile'
  const anim = (el) => (animate ? animationStyle(design.animations[el]) : null)

  // Espacio para no quedar debajo de los controles superpuestos:
  //  - carrusel: flechas (centro izq./der.) y pausa+puntos (arriba a la derecha)
  //  - vídeo: botón de pausa (arriba a la izquierda)
  const rowSafe = (row, cells) => {
    const hs = cells.map((c) => c.h)
    const cls = []
    if (row === 'top' && ((carousel && hs.includes('right')) || (kind === 'video' && hs.includes('left')))) cls.push('pt-10')
    if (row === 'middle' && carousel) cls.push('px-12')
    return cls.join(' ')
  }

  // Estilo tipográfico de un elemento (tamaño rem/em, peso, tipo de letra, color)
  const textStyle = (element, color) => {
    const t = typographyFor(slide?.design, element, size)
    const custom = t.fontKey.startsWith('f:') ? fonts.get(t.fontKey) : null
    const builtin = BUILTIN_FONTS[custom ? 'body' : BUILTIN_FONTS[t.fontKey] ? t.fontKey : 'body']
    return {
      className: custom ? '' : builtin.className,
      style: {
        fontSize: t.fontSize,
        fontWeight: t.fontWeight,
        color: t.color || color,
        // MAYÚSCULAS solo por CSS (el texto guardado no cambia). El espaciado extra es el de la etiqueta en V4.
        ...(t.uppercase ? { textTransform: 'uppercase', ...(element === 'label' ? { letterSpacing: '0.05em' } : {}) } : {}),
        ...(custom ? { fontFamily: `"${custom.family}", ${custom.fallback || 'sans-serif'}` } : {}),
        ...shadow,
      },
    }
  }

  // Texto con partes coloreadas y (V5-3) partes animadas. Siempre texto plano: nunca se interpreta HTML.
  const content = (text, spans, element) => {
    const elementAnim = design.animations[element]
    let initialIndex = 0
    return segmentStyled(text, spans, elementAnim?.parts).map((seg, i) => {
      const color = seg.color ? { color: seg.color } : null
      const moving = animate && (seg.initial || seg.loop)
      if (!moving) {
        return color ? (
          <span key={i} style={color}>
            {seg.text}
          </span>
        ) : (
          <React.Fragment key={i}>{seg.text}</React.Fragment>
        )
      }
      const animation = partAnimationStyle(seg, elementAnim, seg.initial ? initialIndex++ : 0)
      // Los espacios de los bordes quedan fuera del bloque animado para no perderlos
      const [, lead, core, trail] = seg.text.match(/^(\s*)([\s\S]*?)(\s*)$/)
      return (
        <React.Fragment key={i}>
          {lead}
          <span className="hero-anim hero-anim-part" data-anim-part style={{ ...color, animation }}>
            {core}
          </span>
          {trail}
        </React.Fragment>
      )
    })
  }

  // Estilo + animación de un bloque de texto
  const withAnim = (element, t) => {
    const animation = anim(element)
    return animation ? { className: `${t.className} hero-anim`, style: { ...t.style, animation } } : t
  }

  // ---- Edición en la vista previa: arrastrar (mouse/táctil) o flechas del teclado ----
  const moveBy = (g, dx, dy) => onPointDrag?.(g.dragKeys, { x: clampPct(g.point.x + dx), y: clampPct(g.point.y + dy) })
  const dragProps = (g) => {
    if (!onPointDrag) return {}
    const names = g.dragKeys.map((k) => (k.startsWith('btn:') ? `botón «${buttons.find((b) => `btn:${b.id}` === k)?.label || ''}»` : BLOCK_NAME[k])).join(', ')
    return {
      tabIndex: 0,
      role: 'group',
      'aria-roledescription': 'elemento movible',
      'aria-label': `Mover ${names}: arrastra o usa las flechas (Mayús = 5 %). Posición ${g.point.x} %, ${g.point.y} %`,
      'data-draggable': g.dragKeys.join(','),
      onPointerDown: (e) => {
        const rect = layerRef.current?.getBoundingClientRect()
        if (!rect?.width || !rect?.height) return
        e.preventDefault()
        e.currentTarget.setPointerCapture?.(e.pointerId)
        dragRef.current = { g, sx: e.clientX, sy: e.clientY, w: rect.width, h: rect.height }
      },
      onPointerMove: (e) => {
        const d = dragRef.current
        if (!d) return
        moveBy(d.g, ((e.clientX - d.sx) / d.w) * 100, ((e.clientY - d.sy) / d.h) * 100)
      },
      onPointerUp: () => {
        dragRef.current = null
      },
      onPointerCancel: () => {
        dragRef.current = null
      },
      onKeyDown: (e) => {
        const step = e.shiftKey ? 5 : 1
        const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
        if (!delta) return
        e.preventDefault()
        moveBy(g, ...delta)
      },
      className: 'pointer-events-auto cursor-move touch-none rounded-lg outline-dashed outline-2 outline-offset-4 outline-white/80 focus-visible:outline-coral-500',
    }
  }

  const renderBlock = (block, h) => {
    if (block === 'label') {
      const t = withAnim('label', textStyle('label', slide.subtitle_color || '#FFFFFF'))
      return (
        <p key="label" className={`whitespace-pre-line break-words leading-tight ${t.className}`} style={t.style}>
          {content(label, [], 'label')}
        </p>
      )
    }
    if (block === 'description') {
      const t = withAnim('description', textStyle('description', slide.subtitle_color || '#FFFFFF'))
      return (
        <p key="description" className={`whitespace-pre-line break-words leading-snug ${t.className}`} style={t.style}>
          {content(description, design.spans.description, 'description')}
        </p>
      )
    }
    if (block === 'title') {
      const t = withAnim('title', textStyle('title', slide.title_color || '#FFFFFF'))
      const text = (
        <p key="title" className={`whitespace-pre-line break-words leading-tight ${t.className}`} style={t.style}>
          {content(title, design.spans.title, 'title')}
        </p>
      )
      return titleImage ? <TitleImage key="title" image={titleImage} alt={title} fallback={text} animation={anim('title')} /> : text
    }
    if (block === 'subtitle') {
      const t = withAnim('subtitle', textStyle('subtitle', slide.subtitle_color || '#FFFFFF'))
      return (
        <p key="subtitle" className={`whitespace-pre-line break-words ${t.className}`} style={t.style}>
          {content(subtitle, design.spans.subtitle, 'subtitle')}
        </p>
      )
    }
    return (
      <div key="buttons" className={`flex flex-wrap items-center gap-2 ${H_ALIGN[h].justify}`}>
        {buttons.map(buttonEl)}
      </div>
    )
  }

  // V5-4: tamaño del botón según el dispositivo (sin `sizes` = su tamaño V4 de siempre)
  function buttonEl(b) {
    return <HeroButton key={b.id} button={{ ...b, size: buttonSizeFor(b, size) }} preview={preview} fonts={fonts} />
  }

  // Bloques de una celda; los botones independientes seguidos en la misma celda van en una fila
  const renderBlocks = (blocks, h) => {
    const out = []
    let run = []
    const flush = () => {
      if (!run.length) return
      out.push(
        <div key={run.join('|')} className={`flex flex-wrap items-center gap-2 ${H_ALIGN[h].justify}`}>
          {run.map((k) => buttonEl(buttons.find((b) => `btn:${b.id}` === k)))}
        </div>
      )
      run = []
    }
    for (const b of blocks) {
      if (b.startsWith('btn:')) run.push(b)
      else {
        flush()
        out.push(renderBlock(b, h))
      }
    }
    flush()
    return out
  }

  return (
    <div
      ref={rootRef}
      data-slide-size={size}
      data-testid="banner-slide"
      className={`relative overflow-hidden ${roundedCls} ${box ? box.className : ROOT[size]} ${className}`}
      style={{ backgroundColor: bg, ...(box ? box.style : {}) }}
    >
      <SlideMedia slide={slide} active={active} priority={priority} overlay={overlayStyle(slide?.design)} focal={focalPosition(slide?.design)} />

      {/* La clave hace que las animaciones iniciales se repitan al volver a mostrarse el slide (carrusel) o al pedirlo el editor */}
      <React.Fragment key={`${active ? 'on' : 'off'}-${animationKey}`}>
      {rows.length > 0 && (
        <div className={`pointer-events-none relative z-10 grid h-full grid-rows-[auto_1fr_auto] gap-3 ${PAD[size]}`}>
          {rows.map(({ row, cells }) => (
            <div
              key={row}
              className={`${ROW_START[row]} ${rowSafe(row, cells)} flex ${mobile ? `flex-col gap-3 ${ROW_JUSTIFY_Y[row]}` : `flex-row gap-6 ${ROW_ALIGN_Y[row]}`}`}
            >
              {cells.map(({ h, blocks }) => (
                <div
                  key={h}
                  className={`flex min-w-0 flex-col gap-2 ${H_ALIGN[h].item} ${H_ALIGN[h].text} ${
                    mobile ? `${H_ALIGN[h].self} max-w-full` : `${H_ALIGN[h].margin} ${cells.length > 1 ? 'max-w-[46%]' : 'max-w-xl'}`
                  }`}
                >
                  {renderBlocks(blocks, h)}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* V5-3: bloques con posición libre ({x, y} en % del área válida; nunca píxeles). El ancla se desplaza
          con el punto (translate -x %, -y %), así un bloque en 0 % o 100 % queda dentro del área. */}
      {free.length > 0 && (
        <div ref={layerRef} data-free-layer className={`pointer-events-none absolute z-20 ${INSET[size]}`}>
          {free.map((g) => {
            const h = hFromX(g.point.x)
            const drag = dragProps(g)
            return (
              <div
                key={g.key}
                data-point={`${g.point.x},${g.point.y}`}
                {...drag}
                className={`absolute flex w-max flex-col gap-2 ${H_ALIGN[h].item} ${H_ALIGN[h].text} ${drag.className || ''}`}
                style={{
                  left: `${g.point.x}%`,
                  top: `${g.point.y}%`,
                  transform: `translate(-${g.point.x}%, -${g.point.y}%)`,
                  maxWidth: mobile ? '100%' : g.blocks.length > 1 ? '60%' : '46%',
                }}
              >
                {renderBlocks(g.blocks, h)}
              </div>
            )
          })}
        </div>
      )}
      </React.Fragment>

      {referenceImage && (
        <img
          src={referenceImage.url}
          alt=""
          data-reference-image
          className="pointer-events-none absolute inset-0 z-30 h-full w-full object-contain"
          style={{ opacity: referenceImage.opacity / 100 }}
        />
      )}
    </div>
  )
}
