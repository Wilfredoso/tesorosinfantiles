import React, { useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { X, Save, Loader2, ChevronLeft, ChevronRight, Star, ExternalLink, Images } from 'lucide-react'
import { productAgeRange, validateAgeRange } from '../../../lib/ageGroups.js'
import AgeRangeField from '../AgeRangeField.jsx'
import { MAX_PRODUCT_IMAGES as MAX_IMAGES, USED_DETAILS, DEFAULT_USED_DETAIL, CATALOG_DESC_MAX } from '../../../lib/productDetails.js'
import { metaCandidates } from '../../../lib/metaApi.js'
import { galleryItemsByIds } from '../../../lib/metaSources.js'
import { stripEmojis, hasEmojis } from '../../../lib/emojis.js'
import SafeImg from './SafeImg.jsx'
import GalleryPicker from './GalleryPicker.jsx'

// V7-M4 — Revisar un producto propuesto antes de importarlo: los MISMOS datos que el formulario de Productos
// (Nombre*, Descripción, Categoría*, Precio*, Stock, Dimensiones, Variante, Grupo etario, Condición*, Imágenes máx. 7).
// Edad → Grupo etario · Medidas → Dimensiones · Categoría sugerida → Categoría. No crea el producto todavía (M5).
// Ofertas y promociones se configuran después, en Productos, como con cualquier producto.
// V7-M5: también se pueden elegir fotos de la galería de la página («g:<id>»). Elegir una foto NO la copia:
// se copia al Storage solo al importar el producto.

const toForm = (c, categories) => {
  const byName = (n) => categories.find((k) => k.name.trim().toLowerCase() === String(n || '').trim().toLowerCase())?.id || ''
  return {
    name: c.name || '',
    description: c.description || '',
    description_emojis: c.description_emojis !== false, // V7-M5d
    catalog_description: c.catalog_description || '', // V7 · FASE 5
    category_id: c.category_id || byName(c.category_hint),
    price: c.price ?? '',
    stock: c.stock ?? 0,
    width_cm: c.width_cm ?? '',
    length_cm: c.length_cm ?? '',
    variant: c.variant || '',
    // V7 · FASE 1: edad mínima y máxima en meses (las fichas antiguas se leen desde sus grupos)
    min_age_months: productAgeRange(c).min,
    max_age_months: productAgeRange(c).max,
    condition: c.condition === 'Usado' ? 'Usado' : 'Nuevo',
    condition_detail: c.condition_detail || DEFAULT_USED_DETAIL,
    // Imágenes: las asignadas; si no hay, las sugeridas (hay que confirmarlas guardando)
    photo_ids: (c.photo_ids?.length ? c.photo_ids : c.suggested_photo_ids || []).slice(0, MAX_IMAGES),
  }
}

export default function CandidateEditor({ candidate, item, categories, onClose, onSaved }) {
  const [form, setForm] = useState(() => toForm(candidate, categories))
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [showSource, setShowSource] = useState(false)
  // Texto original de Facebook: el de la publicación, o el nombre + la descripción del producto del catálogo
  const originalText = useMemo(
    () => [item?.message, item?.extra?.description && item.extra.description.trim() !== String(item?.message || '').trim() ? item.extra.description : null].filter(Boolean).join('\n\n').trim(),
    [item],
  )
  const firstRef = useRef(null)
  const photos = useMemo(() => (item?.media || []).filter((m) => m.type === 'photo' && m.id), [item])
  const [gallery, setGallery] = useState(() => new Map()) // «g:<id>» → src
  const [picking, setPicking] = useState(false)
  const byId = useMemo(() => new Map([...photos.map((p) => [p.id, p]), ...[...gallery].map(([ref, src]) => [ref, { id: ref, src }])]), [photos, gallery])

  // Fotos de la galería ya elegidas antes: se busca su dirección para mostrarlas
  useEffect(() => {
    const refs = form.photo_ids.filter((r) => r.startsWith('g:') && !gallery.has(r))
    if (!refs.length) return
    galleryItemsByIds(refs.map((r) => r.slice(2)))
      .then((rows) => setGallery((m) => new Map([...m, ...rows.map((g) => [`g:${g.id}`, g.media?.[0]?.src])])))
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    firstRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && !saving && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }))
    if (errors[k]) setErrors(({ [k]: _, ...rest }) => rest) // el aviso se va al corregir el campo
  }
  const togglePhoto = (id, src) => {
    if (src && id.startsWith('g:')) setGallery((m) => new Map(m).set(id, src))
    setForm((f) => {
      if (f.photo_ids.includes(id)) return { ...f, photo_ids: f.photo_ids.filter((x) => x !== id) }
      if (f.photo_ids.length >= MAX_IMAGES) {
        toast.error(`Máximo ${MAX_IMAGES} imágenes por producto`)
        return f
      }
      return { ...f, photo_ids: [...f.photo_ids, id] }
    })
  }
  const move = (i, d) =>
    setForm((f) => {
      const a = [...f.photo_ids]
      const j = i + d
      if (j < 0 || j >= a.length) return f
      ;[a[i], a[j]] = [a[j], a[i]]
      return { ...f, photo_ids: a }
    })

  const submit = async (e) => {
    e.preventDefault()
    const local = {}
    if (!form.name.trim()) local.name = 'Escribe el nombre del producto'
    const ageError = validateAgeRange(form.min_age_months, form.max_age_months)
    if (ageError) local.min_age_months = ageError
    if (Object.keys(local).length) return setErrors(local)
    setSaving(true)
    try {
      const { candidate: saved } = await metaCandidates({ action: 'candidate-save', id: candidate.id, fields: form })
      toast.success(saved.status === 'ready' ? 'Guardado: listo para importar' : 'Guardado. Falta completar: ' + missingText(saved.issues))
      onSaved?.(saved)
    } catch (err) {
      if (err.errors) setErrors(err.errors)
      toast.error(err.message || 'No se pudo guardar')
    } finally {
      setSaving(false)
    }
  }

  const label = 'mb-1 block text-sm font-semibold'
  const err = (k) =>
    errors[k] ? (
      <p id={`ce-${k}-error`} role="alert" className="mt-1 text-xs font-semibold text-coral-700">
        {errors[k]}
      </p>
    ) : null
  const a11y = (k) => ({ 'aria-invalid': errors[k] ? true : undefined, 'aria-describedby': errors[k] ? `ce-${k}-error` : undefined })

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 lg:items-center" data-testid="fb-editor">
      <div role="dialog" aria-modal="true" aria-labelledby="ce-title" className="card my-8 flex w-full max-w-lg flex-col lg:my-0 lg:max-h-[calc(100vh-3rem)] lg:max-w-5xl">
        <div className="flex items-center justify-between gap-3 border-b border-ink/5 px-6 py-4">
          <div className="min-w-0">
            <h2 id="ce-title" className="font-display text-xl font-bold">
              Revisar producto
            </h2>
            <p className="truncate text-xs text-ink/50">
              {candidate.source === 'catalog' ? 'Del catálogo de Meta' : 'De una publicación de Facebook'} · se importará como borrador (no visible en la tienda)
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-ink/5">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="grid gap-x-8 gap-y-5 p-6 lg:min-h-0 lg:grid-cols-2 lg:overflow-y-auto">
            <section aria-labelledby="ce-data" className="space-y-4">
              <h3 id="ce-data" className="text-xs font-bold uppercase tracking-wide text-ink/45">
                Datos del producto
              </h3>
              <div>
                <label htmlFor="ce-name" className={label}>
                  Nombre *
                </label>
                <input ref={firstRef} id="ce-name" value={form.name} onChange={set('name')} maxLength={200} className="input-field" required {...a11y('name')} data-testid="ce-name" />
                <p className="mt-1 text-xs text-ink/40">El texto de la publicación no siempre es el nombre: escríbelo como quieres que aparezca en la tienda.</p>
                {err('name')}
              </div>
              <div>
                <label htmlFor="ce-description" className={label}>
                  Descripción
                </label>
                <textarea id="ce-description" value={form.description} onChange={set('description')} maxLength={5000} rows={9} className="input-field resize-y leading-relaxed" {...a11y('description')} />
                <p className="mt-1 text-xs text-ink/40">Pulsa Enter para cambiar de renglón: los saltos de línea y los párrafos se respetan en la tienda.</p>
                {err('description')}
                {/* V7-M5d (punto 4): con o sin emojis al importar; y volver a tomar el texto original */}
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs" role="group" aria-label="Emojis en la descripción" data-testid="ce-emojis">
                  <span className="text-ink/55">Importar la descripción:</span>
                  {[
                    { v: true, label: 'Con emojis' },
                    { v: false, label: 'Sin emojis' },
                  ].map((o) => (
                    <button
                      key={String(o.v)}
                      type="button"
                      aria-pressed={form.description_emojis === o.v}
                      onClick={() => setForm((f) => ({ ...f, description_emojis: o.v }))}
                      className={`rounded-full px-3 py-1 font-semibold transition ${form.description_emojis === o.v ? 'bg-navy-500 text-white' : 'bg-ink/5 text-ink/60 hover:text-ink'}`}
                    >
                      {o.label}
                    </button>
                  ))}
                  {originalText && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!form.description.trim() || window.confirm('¿Reemplazar la descripción por el texto original de Facebook (con sus emojis y saltos de línea)?'))
                          setForm((f) => ({ ...f, description: originalText.slice(0, 5000) }))
                      }}
                      className="ml-auto font-semibold text-coral-700 hover:underline"
                      data-testid="ce-use-original"
                    >
                      Usar el texto original
                    </button>
                  )}
                </div>
                {!form.description_emojis && hasEmojis(form.description) && (
                  <div className="mt-2 rounded-2xl bg-ink/5 p-3 text-xs" data-testid="ce-plain-preview">
                    <p className="mb-1 font-semibold text-ink/60">Así se importará (sin emojis):</p>
                    <p className="max-h-40 overflow-y-auto whitespace-pre-line text-ink/70">{stripEmojis(form.description)}</p>
                  </div>
                )}
              </div>
              {/* V7 · FASE 5: resumen para la ficha del Catálogo PDF; se conserva al importar */}
              <div>
                <label htmlFor="ce-catalog-description" className={`${label} flex items-center justify-between gap-2`}>
                  <span>Desc. Catálogo PDF</span>
                  <span className="text-[11px] font-normal tabular-nums text-ink/45">{form.catalog_description.length}/{CATALOG_DESC_MAX}</span>
                </label>
                <textarea id="ce-catalog-description" value={form.catalog_description} onChange={set('catalog_description')} maxLength={CATALOG_DESC_MAX} rows={3} className="input-field resize-y leading-relaxed" {...a11y('catalog_description')} data-testid="ce-catalog-description" />
                <p className="mt-1 text-xs text-ink/40">Resumen corto para la ficha del Catálogo PDF (hasta 4 líneas). No cambia la descripción y se copia al producto al importarlo.</p>
                {err('catalog_description')}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 sm:col-span-1">
                  <label htmlFor="ce-category" className={label}>
                    Categoría *
                  </label>
                  <select id="ce-category" value={form.category_id} onChange={set('category_id')} className="input-field" {...a11y('category_id')} data-testid="ce-category">
                    <option value="">Elige una categoría</option>
                    {categories.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name}
                      </option>
                    ))}
                  </select>
                  {candidate.category_hint && <p className="mt-1 text-xs text-ink/40">Sugerida: {candidate.category_hint}</p>}
                  {err('category_id')}
                </div>
                <div>
                  <label htmlFor="ce-price" className={label}>
                    Precio (Bs) *
                  </label>
                  <input id="ce-price" type="number" step="0.01" min="0" inputMode="decimal" value={form.price} onChange={set('price')} className="input-field" {...a11y('price')} data-testid="ce-price" />
                  {err('price')}
                </div>
                <div>
                  <label htmlFor="ce-stock" className={label}>
                    Stock *
                  </label>
                  <input id="ce-stock" type="number" step="1" min="0" inputMode="numeric" required value={form.stock} onChange={set('stock')} className="input-field" {...a11y('stock')} />
                  <p className="mt-1 text-xs text-ink/45">Obligatorio · número entero desde 0.</p>
                  {err('stock')}
                </div>
              </div>
              <fieldset>
                <legend className={label}>Dimensiones (opcional)</legend>
                <div className="grid grid-cols-2 gap-4">
                  {[
                    ['width_cm', 'Ancho'],
                    ['length_cm', 'Largo'],
                  ].map(([k, t]) => (
                    <div key={k}>
                      <label htmlFor={`ce-${k}`} className="mb-1 block text-xs font-semibold">
                        {t} (cm)
                      </label>
                      <input id={`ce-${k}`} type="number" step="0.01" min="0" inputMode="decimal" value={form[k]} onChange={set(k)} className="input-field" {...a11y(k)} />
                      {err(k)}
                    </div>
                  ))}
                </div>
              </fieldset>
              <div>
                <label htmlFor="ce-variant" className={label}>
                  Variante (opcional)
                </label>
                <input id="ce-variant" value={form.variant} onChange={set('variant')} maxLength={200} className="input-field" placeholder="Ej.: Rojo, Azul, Verde" />
                <p className="mt-1 text-xs text-ink/40">Separa las opciones con comas.</p>
              </div>
              <AgeRangeField
                idPrefix="ce-age"
                value={{ min: form.min_age_months, max: form.max_age_months }}
                onChange={(v) => setForm((f) => ({ ...f, min_age_months: v.min, max_age_months: v.max }))}
                error={errors?.min_age_months || errors?.max_age_months}
              />
            </section>

            <section aria-labelledby="ce-media" className="space-y-4">
              <h3 id="ce-media" className="text-xs font-bold uppercase tracking-wide text-ink/45">
                Condición e imágenes
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ce-condition" className={label}>
                    Condición *
                  </label>
                  <select id="ce-condition" value={form.condition} onChange={set('condition')} className="input-field" {...a11y('condition')}>
                    <option value="Nuevo">Nuevo</option>
                    <option value="Usado">Usado</option>
                  </select>
                  {err('condition')}
                </div>
                {form.condition === 'Usado' && (
                  <div>
                    <label htmlFor="ce-detail" className={label}>
                      Estado
                    </label>
                    <select id="ce-detail" value={form.condition_detail} onChange={set('condition_detail')} className="input-field">
                      {USED_DETAILS.map((d) => (
                        <option key={d.value} value={d.value}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <p className="-mt-2 text-xs text-ink/40">«En Oferta» y «En Promoción» se configuran después en Productos, con sus precios y fechas.</p>

              <div>
                <p className={label}>
                  Imágenes (máx. {MAX_IMAGES}) <span className="font-normal text-ink/50">· {form.photo_ids.length}/{MAX_IMAGES} · la primera es la principal</span>
                </p>
                {form.photo_ids.length > 0 ? (
                  <ol className="flex flex-wrap gap-2" aria-label="Imágenes elegidas, en orden" data-testid="ce-chosen">
                    {form.photo_ids.map((id, i) => {
                      const p = byId.get(id)
                      return (
                        <li key={id} className="relative">
                          <SafeImg src={p?.src} alt={`Imagen ${i + 1}`} className="h-20 w-20 rounded-xl" />
                          {id.startsWith('g:') && <span className="absolute bottom-6 left-1 rounded bg-white/90 px-1 text-[9px] font-semibold">Galería</span>}
                          {i === 0 && (
                            <span className="absolute left-1 top-1 inline-flex items-center gap-0.5 rounded-full bg-sun-400 px-1.5 text-[10px] font-bold text-ink">
                              <Star size={10} aria-hidden="true" /> Principal
                            </span>
                          )}
                          <span className="absolute bottom-1 left-1 right-1 flex justify-between">
                            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Mover imagen ${i + 1} a la izquierda`} className="rounded-full bg-white/90 p-0.5 disabled:opacity-30">
                              <ChevronLeft size={14} />
                            </button>
                            <button type="button" onClick={() => move(i, 1)} disabled={i === form.photo_ids.length - 1} aria-label={`Mover imagen ${i + 1} a la derecha`} className="rounded-full bg-white/90 p-0.5 disabled:opacity-30">
                              <ChevronRight size={14} />
                            </button>
                          </span>
                        </li>
                      )
                    })}
                  </ol>
                ) : (
                  <p className="text-sm text-ink/50">Sin imágenes. Elige abajo (opcional).</p>
                )}
                {errors.photo_ids && err('photo_ids')}
              </div>

              <div>
                <p className="mb-1 text-sm font-semibold">Fotos de {candidate.source === 'catalog' ? 'este producto del catálogo' : 'la publicación'}</p>
                {photos.length ? (
                  <ul className="grid grid-cols-4 gap-2 sm:grid-cols-5" data-testid="ce-photos">
                    {photos.map((p) => {
                      const pos = form.photo_ids.indexOf(p.id)
                      return (
                        <li key={p.id}>
                          <button type="button" onClick={() => togglePhoto(p.id)} aria-pressed={pos >= 0} aria-label={pos >= 0 ? `Quitar foto (es la ${pos + 1}.ª)` : 'Agregar foto'} className={`relative block w-full overflow-hidden rounded-xl border-2 ${pos >= 0 ? 'border-coral-500' : 'border-transparent hover:border-ink/20'}`}>
                            <SafeImg src={p.src} className="aspect-square w-full" />
                            {pos >= 0 && <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-coral-500 text-[11px] font-bold text-white">{pos + 1}</span>}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p className="text-sm text-ink/50">Esta publicación no tiene fotos.</p>
                )}
                <button type="button" onClick={() => setPicking(true)} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-coral-700 hover:underline" data-testid="ce-gallery">
                  <Images size={14} aria-hidden="true" /> Elegir de las fotos de la página…
                </button>
                <p className="mt-1 text-xs text-ink/40">Elegir una foto no la copia: solo las elegidas se copian a tu Storage, al importar.</p>
              </div>

              {(item?.message || item?.extra?.description) && (
                <div className="rounded-2xl bg-ink/5 p-3 text-sm">
                  <button type="button" onClick={() => setShowSource((v) => !v)} aria-expanded={showSource} className="font-semibold text-coral-700 hover:underline">
                    {showSource ? 'Ocultar el texto original' : 'Ver el texto original'}
                  </button>
                  {/* V7-M5b (punto 5): en el catálogo el texto es el nombre + la descripción completa del producto */}
                  {showSource && (
                    <p className="mt-2 max-h-60 overflow-y-auto whitespace-pre-line text-ink/70" data-testid="ce-source-text">
                      {[item.message, item.extra?.description && item.extra.description.trim() !== String(item.message || '').trim() ? item.extra.description : null].filter(Boolean).join('\n\n')}
                    </p>
                  )}
                  {item.permalink && candidate.source === 'post' && (
                    <a href={item.permalink} target="_blank" rel="noopener noreferrer" className="mt-2 flex items-center gap-1 text-xs text-ink/55 hover:text-ink">
                      <ExternalLink size={12} aria-hidden="true" /> Ver la publicación en Facebook
                    </a>
                  )}
                </div>
              )}
            </section>
          </div>

          <div className="flex flex-wrap justify-end gap-3 border-t border-ink/5 px-6 py-4">
            <button type="button" onClick={onClose} disabled={saving} className="btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="btn-primary" data-testid="ce-save">
              {saving ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />} Guardar revisión
            </button>
          </div>
        </form>
      </div>
      {picking && <GalleryPicker chosen={form.photo_ids} max={MAX_IMAGES} onToggle={togglePhoto} onClose={() => setPicking(false)} />}
    </div>
  )
}

const MISSING = { sin_nombre: 'nombre', sin_precio: 'precio', sin_categoria: 'categoría' }
export const missingText = (issues = []) => issues.filter((i) => MISSING[i]).map((i) => MISSING[i]).join(', ') || 'datos'
