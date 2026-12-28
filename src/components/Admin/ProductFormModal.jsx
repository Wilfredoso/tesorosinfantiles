import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { X, Upload, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase.js'
import { storagePathFor, uploadErrorReason } from '../../lib/storageNames.js'
import { releaseProductImages, removedImages } from '../../lib/productImages.js'
import { AGE_GROUPS } from '../../lib/ageGroups.js'
import { DEFAULT_CONDITION, isLegacyCondition } from '../../lib/conditions.js'
import { buildConditionFields, fromEndAtIso } from '../../lib/pricing.js'
import ConditionFields from './ConditionFields.jsx'
import {
  MAX_PRODUCT_IMAGES as MAX_IMAGES,
  DEFAULT_USED_DETAIL,
  DIMENSION_FIELDS,
  normalizeDimension,
  usedDetailForSave,
  validateDimension,
} from '../../lib/productDetails.js'

export default function ProductFormModal({ product, categories, onClose, onSaved }) {
  const isEditing = Boolean(product)
  const [form, setForm] = useState({
    name: product?.name || '',
    description: product?.description || '',
    price: product?.price || '',
    category_id: product?.category_id || categories[0]?.id || '',
    stock: product?.stock ?? 0,
    variant: product?.variant || '',
    is_active: product?.is_active ?? true,
  })
  // Productos con «Oferta Nuevo/Usado» (condición antigua): se conservan; el admin debe elegir una nueva
  const legacyCondition = isLegacyCondition(product?.condition) ? product.condition : null
  const [condition, setCondition] = useState(legacyCondition ? '' : product?.condition || DEFAULT_CONDITION)
  const endParts = fromEndAtIso(product?.sale_end_at || product?.promotion_end_at)
  const [offer, setOffer] = useState({
    saleType: product?.sale_type || '',
    salePrice: product?.sale_price ?? '',
    saleDuration: product?.sale_duration_type || '',
    promoType: product?.promotion_type || '',
    promoPercent: product?.promotion_discount_percent ?? '',
    promoDescription: product?.promotion_description || '',
    promoDuration: product?.promotion_duration_type || '',
    endDate: endParts.date,
    endTime: endParts.time,
  })
  const [condErrors, setCondErrors] = useState({})
  const chooseCondition = (c) => {
    setCondition(c)
    setCondErrors({})
  }
  // V5-6: estado detallado de un «Usado» y dimensiones (opcionales, cm)
  const [usedDetail, setUsedDetail] = useState(product?.condition_detail || DEFAULT_USED_DETAIL)
  const [dims, setDims] = useState({
    width_cm: product?.width_cm != null ? String(normalizeDimension(product.width_cm) ?? '').replace('.', ',') : '',
    length_cm: product?.length_cm != null ? String(normalizeDimension(product.length_cm) ?? '').replace('.', ',') : '',
  })
  const dimErrors = Object.fromEntries(DIMENSION_FIELDS.map(({ key }) => [key, validateDimension(dims[key])]))
  const [showDimErrors, setShowDimErrors] = useState(false)
  const [ageGroups, setAgeGroups] = useState(product?.age_groups || [])
  const [images, setImages] = useState(product?.images || [])
  // V7-M5f: fotos subidas en esta ventana. Las que se quitan (✕) o no se guardan se borran del Storage
  // si ningún producto las usa; lo decide la base de datos (migración 029).
  const [originalImages] = useState(() => product?.images || [])
  const [sessionUploads, setSessionUploads] = useState([])
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target
    setForm((f) => ({ ...f, [name]: type === 'checkbox' ? checked : value }))
  }

  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files || [])
    if (!files.length) return
    if (images.length + files.length > MAX_IMAGES) {
      const left = MAX_IMAGES - images.length
      toast.error(`Máximo ${MAX_IMAGES} imágenes por producto. ${left > 0 ? `Puedes agregar ${left} más.` : 'Elimina alguna para agregar otra.'}`)
      e.target.value = ''
      return
    }

    setUploading(true)
    const uploaded = []
    for (const file of files) {
      // V7-M5f: Storage rechaza tildes, «ñ» y emojis en el nombre («Fábulas_de_Granja.png» → 400 InvalidKey)
      const path = storagePathFor('products', file.name)
      const { error } = await supabase.storage.from('product-images').upload(path, file)
      if (error) {
        toast.error(`No se pudo subir ${file.name}: ${uploadErrorReason(error)}`)
        continue
      }
      const { data } = supabase.storage.from('product-images').getPublicUrl(path)
      uploaded.push(data.publicUrl)
    }
    setImages((prev) => [...prev, ...uploaded].slice(0, MAX_IMAGES))
    setSessionUploads((prev) => [...prev, ...uploaded])
    setUploading(false)
    e.target.value = ''
  }

  const removeImage = (url) => setImages((prev) => prev.filter((u) => u !== url))

  // Borra del Storage las fotos que quedaron fuera (si ningún producto las usa). Nunca bloquea al usuario.
  const releaseUnused = (keep) => {
    const urls = removedImages([...originalImages, ...sessionUploads], keep)
    if (!urls.length) return
    releaseProductImages(urls).then((res) => {
      if (res.missing) toast('Las fotos quitadas se conservan en el Storage: falta ejecutar la migración 029.', { icon: 'ℹ️' })
      else if (res.failed) toast.error(`${res.failed} ${res.failed === 1 ? 'foto quitada no se pudo borrar' : 'fotos quitadas no se pudieron borrar'} del Storage.`)
    })
  }

  // Cerrar sin guardar: solo se borran las fotos subidas en esta ventana (las guardadas antes no se tocan).
  const handleClose = () => {
    if (sessionUploads.length) {
      const urls = removedImages(sessionUploads, originalImages)
      if (urls.length) releaseProductImages(urls)
    }
    onClose()
  }

  const toggleAgeGroup = (age) =>
    setAgeGroups((prev) => (prev.includes(age) ? prev.filter((a) => a !== age) : [...prev, age]))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.name || !form.price || !form.category_id) {
      toast.error('Completa nombre, precio y categoría')
      return
    }

    if (!condition) {
      setCondErrors({ condition: 'Elige la condición del producto' })
      toast.error('Elige la condición del producto')
      return
    }
    // Oferta/promoción: validación de negocio (la base de datos la vuelve a exigir)
    const { errors: offerErrors, fields: conditionFields } = buildConditionFields({
      condition,
      price: form.price,
      offer,
    })
    if (Object.keys(offerErrors).length) {
      setCondErrors(offerErrors)
      toast.error('Revisa los datos de la oferta o promoción')
      requestAnimationFrame(() =>
        document.querySelector('[aria-invalid="true"], [data-cond-error]')?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
      )
      return
    }
    setCondErrors({})

    if (Object.values(dimErrors).some(Boolean)) {
      setShowDimErrors(true)
      toast.error('Revisa las dimensiones: deben ser números positivos')
      return
    }

    setSaving(true)
    const payload = {
      name: form.name,
      description: form.description,
      price: Number(form.price),
      category_id: form.category_id,
      stock: Number(form.stock),
      variant: form.variant || null,
      is_active: form.is_active,
      images,
      age_groups: ageGroups,
      condition,
      ...conditionFields, // Nuevo/Usado dejan todos los campos de oferta/promoción en null
      // V5-6 (columnas de la migración 015)
      condition_detail: usedDetailForSave(condition, usedDetail),
      width_cm: normalizeDimension(dims.width_cm),
      length_cm: normalizeDimension(dims.length_cm),
    }

    const query = isEditing
      ? supabase.from('products').update(payload).eq('id', product.id)
      : supabase.from('products').insert(payload)

    const { error } = await query
    setSaving(false)

    if (error) {
      toast.error(
        error.code === '23514'
          ? 'Los datos de oferta o promoción no son válidos. Revisa el precio, el porcentaje y las fechas.'
          : 'No se pudo guardar el producto'
      )
      return
    }
    toast.success(isEditing ? 'Producto actualizado' : 'Producto creado')
    releaseUnused(images)
    onSaved()
  }

  const label = 'text-sm font-semibold mb-1 block'

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 lg:items-center">
      {/* V5-6: en escritorio, dos columnas con desplazamiento interno y botones siempre visibles */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-form-title"
        className="card my-8 flex w-full max-w-lg flex-col lg:my-0 lg:max-h-[calc(100vh-3rem)] lg:max-w-5xl"
      >
        <div className="flex items-center justify-between border-b border-ink/5 px-6 py-4">
          <h2 id="product-form-title" className="font-display text-xl font-bold">
            {isEditing ? 'Editar producto' : 'Nuevo producto'}
          </h2>
          <button type="button" onClick={handleClose} disabled={uploading || saving} aria-label="Cerrar" className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-ink/5">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="grid gap-x-8 gap-y-5 p-6 lg:min-h-0 lg:grid-cols-2 lg:overflow-y-auto">
            {/* ---------- Columna 1: datos del producto ---------- */}
            <section aria-labelledby="pf-data" className="space-y-4">
              <h3 id="pf-data" className="text-xs font-bold uppercase tracking-wide text-ink/45">Datos del producto</h3>
              <div>
                <label htmlFor="pf-name" className={label}>Nombre *</label>
                <input id="pf-name" name="name" value={form.name} onChange={handleChange} className="input-field" required />
              </div>

              <div>
                <label htmlFor="pf-description" className={label}>Descripción</label>
                <textarea id="pf-description" name="description" value={form.description} onChange={handleChange} rows={7} className="input-field min-h-20 resize-y leading-relaxed" aria-describedby="pf-description-help" />
                <p id="pf-description-help" className="mt-1 text-xs text-ink/45">Pulsa Enter para cambiar de renglón: los saltos de línea se muestran igual en la tienda.</p>
              </div>

              <div>
                <label htmlFor="pf-category" className={label}>Categoría *</label>
                <select id="pf-category" name="category_id" value={form.category_id} onChange={handleChange} className="input-field" required>
                  <option value="" disabled>Selecciona una categoría</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="pf-price" className={label}>Precio (Bs) *</label>
                  <input id="pf-price" type="number" step="0.01" min="0" name="price" value={form.price} onChange={handleChange} className="input-field" required />
                </div>
                <div>
                  <label htmlFor="pf-stock" className={label}>Stock</label>
                  <input id="pf-stock" type="number" min="0" name="stock" value={form.stock} onChange={handleChange} className="input-field" />
                </div>
              </div>

              <fieldset>
                <legend className={label}>Dimensiones (opcional)</legend>
                <div className="grid grid-cols-2 gap-4">
                  {DIMENSION_FIELDS.map(({ key, label: text }) => {
                    const err = showDimErrors && dimErrors[key]
                    return (
                      <div key={key}>
                        <label htmlFor={`pf-${key}`} className="mb-1 block text-xs font-semibold">{text} (cm)</label>
                        <input
                          id={`pf-${key}`}
                          type="text"
                          inputMode="decimal"
                          value={dims[key]}
                          onChange={(e) => setDims((d) => ({ ...d, [key]: e.target.value }))}
                          onBlur={() => setShowDimErrors(true)}
                          placeholder="Ej.: 15"
                          className="input-field"
                          aria-invalid={err ? true : undefined}
                          aria-describedby={err ? `pf-${key}-error` : undefined}
                        />
                        {err && (
                          <p id={`pf-${key}-error`} role="alert" className="mt-1 text-xs font-semibold text-coral-700">{err}</p>
                        )}
                      </div>
                    )
                  })}
                </div>
                <p className="mt-1 text-xs text-ink/40">Se muestran en la tienda como «15 cm × 10 cm». Déjalas vacías si no aplican.</p>
              </fieldset>

              <div>
                <label htmlFor="pf-variant" className={label}>Variante (opcional)</label>
                <input
                  id="pf-variant"
                  name="variant"
                  value={form.variant}
                  onChange={handleChange}
                  placeholder="Ej: 3-5 años, 6-8 años"
                  className="input-field"
                />
                <p className="text-xs text-ink/40 mt-1">Separa las opciones con comas.</p>
              </div>

              <div>
                <span className={label}>Grupo etario</span>
                <div className="flex flex-wrap gap-2">
                  {AGE_GROUPS.map((age) => (
                    <button
                      key={age}
                      type="button"
                      aria-pressed={ageGroups.includes(age)}
                      onClick={() => toggleAgeGroup(age)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold border-2 transition ${
                        ageGroups.includes(age)
                          ? 'bg-navy-500 border-navy-500 text-white'
                          : 'border-ink/10 hover:border-navy-500'
                      }`}
                    >
                      {age}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* ---------- Columna 2: condición, imágenes y visibilidad ---------- */}
            <section aria-labelledby="pf-sale" className="space-y-4">
              <h3 id="pf-sale" className="text-xs font-bold uppercase tracking-wide text-ink/45">Condición e imágenes</h3>
              <ConditionFields
                condition={condition}
                onConditionChange={chooseCondition}
                offer={offer}
                setOffer={setOffer}
                errors={condErrors}
                price={form.price}
                legacyCondition={legacyCondition}
                usedDetail={usedDetail}
                onUsedDetailChange={setUsedDetail}
              />

              <div>
                <span className="text-sm font-semibold mb-2 block">
                  Imágenes (máx. {MAX_IMAGES}) <span className="font-normal text-ink/50">· {images.length}/{MAX_IMAGES}</span>
                </span>
                <div className="flex flex-wrap gap-3 mb-2">
                  {images.map((url, i) => (
                    <div key={url} className="relative h-16 w-16 rounded-xl overflow-hidden group">
                      <img src={url} alt={`Imagen ${i + 1}${i === 0 ? ' (principal)' : ''}`} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => removeImage(url)}
                        aria-label={`Quitar imagen ${i + 1}`}
                        className="absolute inset-0 bg-ink/50 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 flex items-center justify-center text-white transition"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                  {images.length < MAX_IMAGES && (
                    <label className="h-16 w-16 rounded-xl border-2 border-dashed border-ink/20 flex items-center justify-center cursor-pointer hover:border-coral-400 transition focus-within:border-coral-500">
                      <Upload size={18} className="text-ink/40" aria-hidden="true" />
                      <span className="sr-only">Agregar imágenes</span>
                      <input data-testid="product-images-input" type="file" accept="image/*" multiple onChange={handleImageUpload} className="sr-only" />
                    </label>
                  )}
                </div>
                <p className="text-xs text-ink/40">La primera imagen es la principal (tarjetas y vista previa al compartir).</p>
                {uploading && <p className="text-xs text-ink/40">Subiendo imágenes…</p>}
              </div>

              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" name="is_active" checked={form.is_active} onChange={handleChange} />
                Producto activo (visible en la tienda)
              </label>
            </section>
          </div>

          <div className="flex gap-3 border-t border-ink/5 px-6 py-4">
            <button type="button" onClick={handleClose} disabled={uploading || saving} className="btn-secondary flex-1">Cancelar</button>
            <button type="submit" disabled={saving || uploading} className="btn-primary flex-1">
              {saving ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
