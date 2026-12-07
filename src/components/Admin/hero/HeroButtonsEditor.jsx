import React from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import ColorField from '../ColorField.jsx'
import {
  BUTTON_FONTS,
  BUTTON_SIZES,
  BUTTON_STYLES,
  BUTTON_WEIGHTS,
  LABEL_MAX,
  LABEL_MAX_LINES,
  MAX_BUTTONS,
  buildDestinations,
  buttonSizeFor,
  countLines,
  newButton,
} from '../../../lib/heroButtons.js'

// V5-4: tamaño por dispositivo. Al elegir uno se fijan los tres (los demás conservan lo que mostraban)
// y `size` (V4) queda igual al de escritorio, como respaldo para lectores antiguos.
const SIZE_DEVICES = [
  ['desktop', 'Escritorio'],
  ['tablet', 'Tablet'],
  ['mobile', 'Móvil'],
]
function ButtonSizes({ id, button, onChange }) {
  const current = Object.fromEntries(SIZE_DEVICES.map(([dev]) => [dev, buttonSizeFor(button, dev)]))
  const pick = (dev, value) => {
    const sizes = { ...current, [dev]: value }
    onChange({ sizes, size: sizes.desktop })
  }
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1 text-xs font-semibold">Tamaño por dispositivo</legend>
      {SIZE_DEVICES.map(([dev, devLabel]) => (
        <div key={dev} className="flex flex-wrap items-center gap-2">
          <span id={`${id}-${dev}`} className="w-20 text-xs text-ink/70">
            {devLabel}
          </span>
          <div role="radiogroup" aria-labelledby={`${id}-${dev}`} className="flex gap-1 rounded-full bg-white p-1">
            {BUTTON_SIZES.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={current[dev] === o.value}
                onClick={() => pick(dev, o.value)}
                className={`rounded-full px-3 py-1 text-xs font-semibold focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-coral-500 ${
                  current[dev] === o.value ? 'bg-coral-500 text-white' : 'text-ink/60 hover:text-ink'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </fieldset>
  )
}

const CUSTOM = '__custom__'
const select = 'input-field'

function Select({ id, label, value, onChange, options }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={select}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

// Editor de botones COMÚN: lo usan los slides del Banner hoy y el Hero V4 después.
export default function HeroButtonsEditor({ buttons, onChange, categories, errors = [], idPrefix = 'btn', fonts = [] }) {
  const destinations = buildDestinations(categories)
  const update = (index, patch) => onChange(buttons.map((b, i) => (i === index ? { ...b, ...patch } : b)))
  const remove = (index) => onChange(buttons.filter((_, i) => i !== index))
  const move = (index, dir) => {
    const target = index + dir
    if (target < 0 || target >= buttons.length) return
    const next = [...buttons]
    ;[next[index], next[target]] = [next[target], next[index]]
    onChange(next)
  }

  return (
    <div className="space-y-3">
      {buttons.length === 0 && <p className="text-sm text-ink/60">Este slide no tiene botones.</p>}

      {buttons.map((b, i) => {
        const e = errors[i] || {}
        const known = destinations.some((d) => d.value === b.url)
        const destValue = known ? b.url : CUSTOM
        const pre = `${idPrefix}-${i}`
        const lines = countLines(b.label)
        return (
          <fieldset
            key={b.id}
            className={`space-y-3 rounded-2xl border-2 p-4 ${b.visible ? 'border-ink/10' : 'border-dashed border-ink/20 bg-ink/[0.03]'}`}
          >
            <legend className="flex items-center gap-2 px-1 text-sm font-bold">
              Botón {i + 1}
              {!b.visible && <span className="rounded-full bg-ink/10 px-2 py-0.5 text-xs font-semibold text-ink/60">Oculto</span>}
            </legend>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={b.visible}
                  onChange={(ev) => update(i, { visible: ev.target.checked })}
                  className="h-4 w-4 accent-coral-500"
                />
                Visible en la tienda
              </label>
              <div className="flex gap-1">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Subir botón ${i + 1}`} className="btn-secondary !px-2.5 !py-1.5">
                  <ArrowUp size={14} aria-hidden="true" />
                </button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === buttons.length - 1} aria-label={`Bajar botón ${i + 1}`} className="btn-secondary !px-2.5 !py-1.5">
                  <ArrowDown size={14} aria-hidden="true" />
                </button>
                <button type="button" onClick={() => remove(i)} aria-label={`Eliminar botón ${i + 1}`} className="btn-secondary !px-2.5 !py-1.5 hover:!border-coral-600">
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div>
              <label htmlFor={`${pre}-label`} className="mb-1 block text-xs font-semibold">
                Texto del botón
              </label>
              <textarea
                id={`${pre}-label`}
                rows={2}
                value={b.label}
                maxLength={LABEL_MAX}
                onChange={(ev) => update(i, { label: ev.target.value })}
                aria-invalid={e.label ? true : undefined}
                aria-describedby={`${pre}-label-hint`}
                className="input-field min-h-[3.25rem]"
              />
              <p id={`${pre}-label-hint`} className="mt-1 text-xs text-ink/50">
                {lines}/{LABEL_MAX_LINES} líneas · {b.label.length}/{LABEL_MAX} caracteres
              </p>
              {e.label && (
                <p role="alert" className="mt-1 text-xs font-semibold text-coral-700">
                  {e.label}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Select
                id={`${pre}-dest`}
                label="Destino"
                value={destValue}
                onChange={(v) => update(i, { url: v === CUSTOM ? '/' : v })}
                options={[...destinations.map((d) => ({ value: d.value, label: d.label + (d.inactive ? ' (inactiva)' : '') })), { value: CUSTOM, label: 'Enlace personalizado…' }]}
              />
              {destValue === CUSTOM && (
                <div>
                  <label htmlFor={`${pre}-url`} className="mb-1 block text-xs font-semibold">
                    Enlace personalizado
                  </label>
                  <input
                    id={`${pre}-url`}
                    type="text"
                    value={b.url}
                    spellCheck={false}
                    autoComplete="off"
                    placeholder="/tienda  o  https://…"
                    onChange={(ev) => update(i, { url: ev.target.value })}
                    aria-invalid={e.url ? true : undefined}
                    className="input-field"
                  />
                </div>
              )}
              {e.url && (
                <p role="alert" className="text-xs font-semibold text-coral-700">
                  {e.url}
                </p>
              )}
            </div>

            <details className="rounded-xl bg-ink/[0.03] p-3">
              <summary className="cursor-pointer text-sm font-semibold">Apariencia del botón</summary>
              <div className="mt-3 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select id={`${pre}-style`} label="Estilo" value={b.style} onChange={(v) => update(i, { style: v })} options={BUTTON_STYLES} />
                  <Select id={`${pre}-weight`} label="Peso de la letra" value={b.weight} onChange={(v) => update(i, { weight: v })} options={BUTTON_WEIGHTS} />
                  <Select id={`${pre}-font`} label="Tipo de letra" value={b.font} onChange={(v) => update(i, { font: v })} options={[...BUTTON_FONTS, ...fonts.map((f) => ({ value: `f:${f.slug}`, label: f.family }))]} />
                </div>
                <ButtonSizes id={`${pre}-size`} button={b} onChange={(patch) => update(i, patch)} />
                {b.style !== 'link' && (
                  <ColorField id={`${pre}-bg`} label="Color de fondo del botón" value={b.bg_color} onChange={(v) => update(i, { bg_color: v })} error={e.bg_color} />
                )}
                <ColorField id={`${pre}-fg`} label={b.style === 'link' ? 'Color del enlace' : 'Color del texto del botón'} value={b.text_color} onChange={(v) => update(i, { text_color: v })} error={e.text_color} />
              </div>
            </details>
          </fieldset>
        )
      })}

      <button
        type="button"
        onClick={() => onChange([...buttons, newButton()])}
        disabled={buttons.length >= MAX_BUTTONS}
        className="btn-secondary !py-2 text-sm"
      >
        <Plus size={16} aria-hidden="true" /> Agregar botón
      </button>
      <p className="text-xs text-ink/50">
        Hasta {MAX_BUTTONS} botones. Los botones ocultos conservan su configuración.
      </p>
    </div>
  )
}
