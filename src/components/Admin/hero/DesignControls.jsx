import React, { useRef } from 'react'
import { Paintbrush, Plus, Trash2, Eraser } from 'lucide-react'
import ColorField from '../ColorField.jsx'
import {
  ASPECTS,
  BUILTIN_FONTS,
  DEFAULT_SIZES,
  DEFAULT_TYPO,
  DEVICE_IDS,
  ELEMENT_LABEL,
  HEIGHT_MODES,
  HERO_PRESETS,
  MAX_SPANS,
  PX_LIMITS,
  SIZE_MAX,
  SIZE_MIN,
  VH_LIMITS,
  WEIGHT_LABEL,
  WIDTHS,
  applySpan,
  clearSpans,
  cpLength,
  matchPreset,
  segmentText,
  toCodePointIndex,
} from '../../../lib/heroDesign.js'
import { fontKey } from '../../../lib/fonts.js'

const DEVICE_LABEL = { desktop: 'Escritorio', tablet: 'Tablet', mobile: 'Móvil' }
const FieldError = ({ message }) =>
  message ? (
    <p role="alert" className="mt-1 text-xs font-semibold text-coral-700">
      {message}
    </p>
  ) : null

// --------------------------------------------------------------------------------------------
// Tipografía de un elemento: tamaño numérico en rem/em por dispositivo, tipo de letra y peso.
// (V5-2: el color y las MAYÚSCULAS se editan junto a cada texto, en «Textos»; ver UppercaseToggle.)
// --------------------------------------------------------------------------------------------
export function ElementTypography({ element, typography, onChange, fonts, errors = {}, onAddFont }) {
  const t = typography || {}
  const unit = t.size?.unit || 'rem'
  const def = DEFAULT_TYPO[element]
  const fontKeyValue = t.font || def.font
  const custom = fontKeyValue.startsWith('f:') ? fonts.find((f) => fontKey(f.slug) === fontKeyValue) : null
  const missing = fontKeyValue.startsWith('f:') && !custom
  const weights = custom ? custom.weights : (BUILTIN_FONTS[fontKeyValue] || BUILTIN_FONTS.body).weights
  const weightValue = t.weight || (custom ? custom.default_weight : def.weight)
  const weightOptions = weights.includes(weightValue) ? weights : [...weights, weightValue].sort((a, b) => a - b)

  const patch = (changes) => onChange({ ...t, ...changes })
  const setSize = (device, raw) => {
    const size = { ...(t.size || {}), unit }
    if (raw === '' || raw == null) delete size[device]
    else size[device] = raw // se conserva como texto mientras se escribe; compactDesign lo convierte a número
    patch({ size }) // la unidad se conserva aunque aún no haya valores (compactDesign descarta los tamaños vacíos)
  }

  const onFontChange = (value) => {
    const next = { font: value }
    const f = value.startsWith('f:') ? fonts.find((x) => fontKey(x.slug) === value) : null
    const avail = f ? f.weights : (BUILTIN_FONTS[value] || BUILTIN_FONTS.body).weights
    // si el peso actual no existe en la nueva fuente, se ajusta para no usar negrita «falsa»
    if (t.weight && !avail.includes(t.weight)) next.weight = f ? f.default_weight : undefined
    // Una fuente añadida sin peso elegido usa SU peso normal (si no, se dibujaría con el del título y saldría en «negrita falsa»)
    else if (f && !t.weight) next.weight = f.default_weight
    patch(next)
  }

  return (
    <fieldset className="space-y-3 rounded-2xl border border-ink/10 p-3">
      <legend className="px-1 text-sm font-bold">{ELEMENT_LABEL[element]}</legend>

      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <p className="text-xs font-semibold">Tamaño de letra</p>
          <select
            aria-label={`Unidad de medida de ${ELEMENT_LABEL[element].toLowerCase()}`}
            value={unit}
            onChange={(e) => patch({ size: { ...(t.size || {}), unit: e.target.value } })}
            className="input-field !w-auto !py-1 text-sm"
          >
            <option value="rem">rem</option>
            <option value="em">em</option>
          </select>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {DEVICE_IDS.map((dev) => (
            <div key={dev}>
              <label htmlFor={`typo-${element}-${dev}`} className="mb-0.5 block text-[11px] font-semibold text-ink/60">
                {DEVICE_LABEL[dev]}
              </label>
              <input
                id={`typo-${element}-${dev}`}
                type="number"
                inputMode="decimal"
                step="0.05"
                min={SIZE_MIN}
                max={SIZE_MAX}
                value={t.size?.[dev] ?? ''}
                placeholder={String(DEFAULT_SIZES[element][dev])}
                onChange={(e) => setSize(dev, e.target.value)}
                aria-label={`Tamaño de letra de ${ELEMENT_LABEL[element].toLowerCase()} en ${DEVICE_LABEL[dev].toLowerCase()} (${unit})`}
                aria-invalid={errors[`size-${element}-${dev}`] ? true : undefined}
                className="input-field !py-1.5 text-sm"
              />
              <FieldError message={errors[`size-${element}-${dev}`]} />
            </div>
          ))}
        </div>
        <p className="mt-1 text-xs text-ink/50">
          Entre {SIZE_MIN} y {SIZE_MAX} {unit}. Vacío = automático (el gris indica el valor actual). {unit === 'em' ? '«em» se mide respecto al tamaño de letra del contenedor (16 px).' : '«rem» se mide respecto al tamaño de letra base (16 px).'}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`typo-${element}-font`} className="mb-1 block text-xs font-semibold">
            Tipo de letra
          </label>
          <select id={`typo-${element}-font`} value={fontKeyValue} onChange={(e) => onFontChange(e.target.value)} className="input-field !py-1.5 text-sm">
            {Object.values(BUILTIN_FONTS).map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
            {fonts.map((f) => (
              <option key={f.slug} value={fontKey(f.slug)}>
                {f.family}
              </option>
            ))}
            {missing && <option value={fontKeyValue}>(tipo de letra no disponible)</option>}
          </select>
          {missing && <p className="mt-1 text-xs text-coral-700">Esta fuente se eliminó o desactivó: se muestra con el texto normal.</p>}
        </div>
        <div>
          <label htmlFor={`typo-${element}-weight`} className="mb-1 block text-xs font-semibold">
            Peso de la letra
          </label>
          <select
            id={`typo-${element}-weight`}
            value={weightValue}
            onChange={(e) => patch({ weight: Number(e.target.value) })}
            className="input-field !py-1.5 text-sm"
          >
            {weightOptions.map((w) => (
              <option key={w} value={w}>
                {w} · {WEIGHT_LABEL[w]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <button type="button" onClick={onAddFont} className="text-xs font-bold text-coral-600 underline">
        + Añadir otro tipo de letra (Google Fonts)
      </button>
    </fieldset>
  )
}

// --------------------------------------------------------------------------------------------
// V5-2: «Mostrar … en MAYÚSCULAS». Solo cambia la presentación (CSS): el texto guardado no se toca.
// Se guarda en design.typography.<elemento>.uppercase (etiqueta: activado por defecto, como en V4).
// --------------------------------------------------------------------------------------------
const UPPERCASE_TEXT = {
  label: 'Mostrar la etiqueta en MAYÚSCULAS',
  title: 'Mostrar Texto principal en MAYÚSCULAS',
  subtitle: 'Mostrar Texto secundario en MAYÚSCULAS',
  description: 'Mostrar Descripción en MAYÚSCULAS',
}
export const isUppercase = (typography, element) => typography?.uppercase ?? DEFAULT_TYPO[element]?.uppercase ?? false

export function UppercaseToggle({ id, element, typography, onChange }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
      <input
        id={id}
        type="checkbox"
        checked={isUppercase(typography, element)}
        onChange={(e) => onChange({ ...(typography || {}), uppercase: e.target.checked })}
        className="h-4 w-4 accent-coral-500"
      />
      {UPPERCASE_TEXT[element]}
    </label>
  )
}

// --------------------------------------------------------------------------------------------
// Partes de texto coloreadas: se elige texto en el campo y se le asigna un color
// --------------------------------------------------------------------------------------------
export function SpanToolbar({ id, label, text, spans = [], onChange, inputRef, defaultColor = '#FFEE00', error }) {
  const colorRef = useRef(null)
  const selection = () => {
    const el = inputRef.current
    if (!el) return null
    const start = toCodePointIndex(text, el.selectionStart ?? 0)
    const end = toCodePointIndex(text, el.selectionEnd ?? 0)
    return start < end ? { start, end } : null
  }
  const colorize = () => {
    const sel = selection()
    if (!sel) return
    const color = (colorRef.current?.value || defaultColor).toUpperCase()
    const next = applySpan(spans, sel.start, sel.end, color)
    onChange(next || undefined, next ? null : `Máximo ${MAX_SPANS} partes coloreadas por texto`)
  }
  const uncolor = () => {
    const sel = selection()
    if (!sel) return
    onChange(clearSpans(spans, sel.start, sel.end), null)
  }
  const parts = segmentText(text, spans).filter((s) => s.color)

  return (
    <div className="rounded-xl bg-ink/[0.03] p-2" role="group" aria-label={`Color de partes de ${label}`}>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`${id}-span-color`} className="text-xs font-semibold">
          Color de la selección
        </label>
        <input id={`${id}-span-color`} ref={colorRef} type="color" defaultValue={defaultColor} className="h-8 w-10 cursor-pointer rounded border border-ink/10 bg-white p-0.5" />
        <button type="button" onClick={colorize} className="btn-secondary !px-3 !py-1 text-xs">
          <Paintbrush size={13} aria-hidden="true" /> Colorear selección
        </button>
        <button type="button" onClick={uncolor} className="btn-secondary !px-3 !py-1 text-xs">
          <Eraser size={13} aria-hidden="true" /> Quitar color
        </button>
      </div>
      <p className="mt-1 text-[11px] text-ink/50">Selecciona palabras en el campo de arriba y pulsa «Colorear selección». Máximo {MAX_SPANS} partes.</p>
      {parts.length > 0 && (
        <ul className="mt-1 flex flex-wrap gap-1.5" aria-label="Partes coloreadas">
          {parts.map((p, i) => (
            <li key={i} className="flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-xs shadow-sm">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} aria-hidden="true" />
              <span className="max-w-[10rem] truncate">{p.text}</span>
            </li>
          ))}
        </ul>
      )}
      <FieldError message={error} />
    </div>
  )
}

// --------------------------------------------------------------------------------------------
// Capa de color (overlay)
// --------------------------------------------------------------------------------------------
const OVERLAY_MODES = [
  ['gradient', 'Degradado (como ahora)'],
  ['solid', 'Color sólido'],
  ['none', 'Sin capa'],
]
export function OverlayControls({ overlay, onChange }) {
  const o = { mode: 'gradient', color: '#000000', opacity: 50, ...(overlay || {}) }
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-sm font-semibold">Capa de color sobre la imagen o el vídeo</legend>
      <div role="radiogroup" aria-label="Tipo de capa" className="grid gap-2 sm:grid-cols-3">
        {OVERLAY_MODES.map(([value, text]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={o.mode === value}
            onClick={() => onChange({ ...o, mode: value })}
            className={`rounded-2xl border-2 px-3 py-2 text-left text-sm transition ${o.mode === value ? 'border-coral-500 bg-coral-50 font-semibold' : 'border-ink/10 hover:border-coral-400'}`}
          >
            {text}
          </button>
        ))}
      </div>
      {o.mode !== 'none' && (
        <>
          <ColorField id="overlay-color" label="Color de la capa" value={o.color} onChange={(color) => onChange({ ...o, color })} fallback="#000000" />
          <div>
            <label htmlFor="overlay-opacity" className="mb-1 block text-xs font-semibold">
              Opacidad de la capa: {o.opacity}%
            </label>
            <input id="overlay-opacity" type="range" min="0" max="90" step="5" value={o.opacity} onChange={(e) => onChange({ ...o, opacity: Number(e.target.value) })} className="w-full accent-coral-500" />
          </div>
        </>
      )}
      <p className="text-xs text-ink/50">Mejora la lectura del texto sobre fotos. Solo se aplica cuando hay imagen, GIF o vídeo.</p>
    </fieldset>
  )
}

// --------------------------------------------------------------------------------------------
// Punto de enfoque de la imagen (una sola imagen responsive: se recorta alrededor de este punto)
// --------------------------------------------------------------------------------------------
export function FocalControls({ focal, imageUrl, onChange }) {
  const f = focal || { x: 50, y: 50 }
  const pick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    onChange({ x: Math.min(100, Math.max(0, Math.round(((e.clientX - rect.left) / rect.width) * 100))), y: Math.min(100, Math.max(0, Math.round(((e.clientY - rect.top) / rect.height) * 100))) })
  }
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-sm font-semibold">Punto de enfoque de la imagen</legend>
      <p className="text-xs text-ink/50">En pantallas más angostas o más anchas la imagen se recorta: el punto de enfoque indica qué zona debe quedar siempre visible.</p>
      {imageUrl && (
        <button type="button" onClick={pick} aria-label="Elegir el punto de enfoque haciendo clic en la imagen" className="relative block w-full max-w-sm overflow-hidden rounded-2xl border border-ink/10">
          <img src={imageUrl} alt="" className="block h-auto w-full" />
          <span className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-coral-500 shadow" style={{ left: `${f.x}%`, top: `${f.y}%` }} aria-hidden="true" />
        </button>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {[['x', 'Enfoque horizontal'], ['y', 'Enfoque vertical']].map(([axis, text]) => (
          <div key={axis}>
            <label htmlFor={`focal-${axis}`} className="mb-1 block text-xs font-semibold">
              {text}: {f[axis]}%
            </label>
            <input id={`focal-${axis}`} type="range" min="0" max="100" step="1" value={f[axis]} onChange={(e) => onChange({ ...f, [axis]: Number(e.target.value) })} className="w-full accent-coral-500" />
          </div>
        ))}
      </div>
    </fieldset>
  )
}

// --------------------------------------------------------------------------------------------
// Imagen del título
// --------------------------------------------------------------------------------------------
export function TitleImageControls({ titleImage, onUpload, uploading, onChange, onRemove, hasTitle }) {
  const ti = titleImage
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-sm font-semibold">Imagen del título (opcional)</legend>
      <p className="text-xs text-ink/50">
        Para un título con un diseño ya hecho (letras especiales, logotipo). No se lee el texto de la imagen de forma automática: «Usar como título» la muestra en lugar del texto y «Solo referencia» la superpone en la vista previa para que iguales el diseño a mano con los controles de tipografía.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="btn-secondary cursor-pointer !py-2 text-sm focus-within:outline focus-within:outline-[3px] focus-within:outline-coral-500">
          <Plus size={15} aria-hidden="true" />
          {uploading ? 'Subiendo…' : ti ? 'Cambiar imagen del título' : 'Agregar imagen del título'}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onUpload} disabled={uploading} className="sr-only" />
        </label>
        {ti && (
          <button type="button" onClick={onRemove} className="btn-secondary !py-2 text-sm">
            <Trash2 size={15} aria-hidden="true" /> Quitar imagen del título
          </button>
        )}
      </div>
      {ti && (
        <>
          <div role="radiogroup" aria-label="Uso de la imagen del título" className="grid gap-2 sm:grid-cols-2">
            {[
              ['replace', 'Usar como título', 'Se publica en lugar del texto; el texto queda como alternativa.'],
              ['reference', 'Solo referencia', 'Solo se ve en este editor; nunca se publica.'],
            ].map(([value, text, help]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={ti.mode === value}
                onClick={() => onChange({ ...ti, mode: value })}
                className={`rounded-2xl border-2 p-3 text-left transition ${ti.mode === value ? 'border-coral-500 bg-coral-50' : 'border-ink/10 hover:border-coral-400'}`}
              >
                <span className="block text-sm font-bold">{text}</span>
                <span className="block text-xs text-ink/60">{help}</span>
              </button>
            ))}
          </div>
          {ti.mode === 'replace' ? (
            <div>
              <label htmlFor="title-image-width" className="mb-1 block text-xs font-semibold">
                Ancho de la imagen del título: {ti.width_pct ?? 60}%
              </label>
              <input id="title-image-width" type="range" min="10" max="100" step="5" value={ti.width_pct ?? 60} onChange={(e) => onChange({ ...ti, width_pct: Number(e.target.value) })} className="w-full accent-coral-500" />
              {!hasTitle && <p role="alert" className="mt-1 text-xs font-semibold text-coral-700">Escribe también el texto principal: se usa como texto alternativo y como respaldo si la imagen no carga.</p>}
            </div>
          ) : (
            <div>
              <label htmlFor="title-image-opacity" className="mb-1 block text-xs font-semibold">
                Opacidad de la referencia: {ti.opacity ?? 50}%
              </label>
              <input id="title-image-opacity" type="range" min="10" max="100" step="5" value={ti.opacity ?? 50} onChange={(e) => onChange({ ...ti, opacity: Number(e.target.value) })} className="w-full accent-coral-500" />
            </div>
          )}
        </>
      )}
    </fieldset>
  )
}

// --------------------------------------------------------------------------------------------
// Tamaño del Hero (el banner conserva 8:3)
// --------------------------------------------------------------------------------------------
export function HeroSizeControls({ size, onChange, errors = {} }) {
  const preset = matchPreset(size)
  const custom = !preset
  const s = size || { width: 'container', height: { mode: 'aspect', aspect: '8:3' } }
  const h = s.height || { mode: 'aspect', aspect: '8:3' }
  const setHeight = (height) => onChange({ ...s, height })

  const pxInput = (dev) => (
    <div key={dev}>
      <label htmlFor={`size-px-${dev}`} className="mb-0.5 block text-[11px] font-semibold text-ink/60">
        {DEVICE_LABEL[dev]} (px)
      </label>
      <input
        id={`size-px-${dev}`}
        type="number"
        min={PX_LIMITS.min}
        max={PX_LIMITS.max}
        step="10"
        value={h.px?.[dev] ?? ''}
        placeholder={dev === 'desktop' ? '500' : 'auto'}
        onChange={(e) => {
          const px = { ...(h.px || {}) }
          if (e.target.value === '') delete px[dev]
          else px[dev] = e.target.value
          setHeight({ mode: 'px', px })
        }}
        aria-invalid={errors[`px-${dev}`] ? true : undefined}
        className="input-field !py-1.5 text-sm"
      />
      <FieldError message={errors[`px-${dev}`]} />
    </div>
  )

  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-sm font-semibold">Tamaño del Hero</legend>
      <p className="text-xs text-ink/50">Los slides del banner de Inicio siempre mantienen su proporción 8:3. En un carrusel de varios Hero, todos usan el tamaño del primero.</p>
      <div role="radiogroup" aria-label="Tamaños recomendados" className="grid gap-2 sm:grid-cols-2">
        {HERO_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={preset?.id === p.id}
            onClick={() => onChange(p.size)}
            className={`rounded-2xl border-2 p-3 text-left transition ${preset?.id === p.id ? 'border-coral-500 bg-coral-50' : 'border-ink/10 hover:border-coral-400'}`}
          >
            <span className="block text-sm font-bold">{p.label}</span>
            <span className="block text-xs text-ink/60">{p.hint}</span>
          </button>
        ))}
        <button
          type="button"
          role="radio"
          aria-checked={custom}
          onClick={() => onChange(size || { width: 'container', height: { mode: 'aspect', aspect: '16:5' } })}
          className={`rounded-2xl border-2 p-3 text-left transition ${custom ? 'border-coral-500 bg-coral-50' : 'border-ink/10 hover:border-coral-400'}`}
        >
          <span className="block text-sm font-bold">Personalizado</span>
          <span className="block text-xs text-ink/60">Elige el ancho y el alto a tu medida.</span>
        </button>
      </div>

      {(custom || size) && (
        <div className="space-y-3 rounded-2xl bg-ink/[0.03] p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="size-width" className="mb-1 block text-xs font-semibold">
                Ancho
              </label>
              <select id="size-width" value={s.width} onChange={(e) => onChange({ ...s, width: e.target.value })} className="input-field !py-1.5 text-sm">
                {WIDTHS.map((w) => (
                  <option key={w.value} value={w.value}>
                    {w.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="size-height-mode" className="mb-1 block text-xs font-semibold">
                Alto
              </label>
              <select
                id="size-height-mode"
                value={h.mode}
                onChange={(e) => {
                  const mode = e.target.value
                  setHeight(
                    mode === 'aspect' ? { mode, aspect: '16:5' } : mode === 'vh' ? { mode, vh: 60 } : mode === 'px' ? { mode, px: { desktop: 500, tablet: 420, mobile: 360 } } : { mode }
                  )
                }}
                className="input-field !py-1.5 text-sm"
              >
                {HEIGHT_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {h.mode === 'aspect' && (
            <div>
              <label htmlFor="size-aspect" className="mb-1 block text-xs font-semibold">
                Proporción
              </label>
              <select id="size-aspect" value={h.aspect} onChange={(e) => setHeight({ mode: 'aspect', aspect: e.target.value })} className="input-field !py-1.5 text-sm">
                {ASPECTS.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          {h.mode === 'vh' && (
            <div>
              <label htmlFor="size-vh" className="mb-1 block text-xs font-semibold">
                Alto: {h.vh}% de la pantalla
              </label>
              <input id="size-vh" type="range" min={VH_LIMITS.min} max={VH_LIMITS.max} step="5" value={h.vh} onChange={(e) => setHeight({ mode: 'vh', vh: Number(e.target.value) })} className="w-full accent-coral-500" />
              <p className="mt-1 text-xs text-ink/50">Entre 50% y 70% deja visible parte del contenido siguiente (lo que se ve sin desplazarse).</p>
            </div>
          )}
          {h.mode === 'px' && (
            <div>
              <div className="grid grid-cols-3 gap-2">{DEVICE_IDS.map(pxInput)}</div>
              <p className="mt-1 text-xs text-ink/50">
                Entre {PX_LIMITS.min} y {PX_LIMITS.max} px. Recomendado en escritorio: 500 a 1080 px. Si dejas tablet o móvil vacíos se usan valores proporcionados (máx. 720 y 520 px).
              </p>
            </div>
          )}
          {h.mode === 'screen' && <p className="text-xs text-ink/50">Ocupa todo el alto visible del navegador bajo la barra superior (mínimo 20 rem).</p>}
        </div>
      )}
    </fieldset>
  )
}

export { cpLength }
