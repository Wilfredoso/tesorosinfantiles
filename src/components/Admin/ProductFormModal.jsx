import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { X } from 'lucide-react'
import { toCompatibleImage } from '../../lib/imageCompat.js'
import { supabase } from '../../lib/supabase.js'
import { storagePathFor, uploadErrorReason } from '../../lib/storageNames.js'
import { releaseProductImages, removedImages } from '../../lib/productImages.js'
import { productAgeRange, validateAgeRange } from '../../lib/ageGroups.js'
import AgeRangeField from './AgeRangeField.jsx'
import { DEFAULT_CONDITION, isLegacyCondition } from '../../lib/conditions.js'
import { buildConditionFields, fromEndAtIso } from '../../lib/pricing.js'
import ConditionFields from './ConditionFields.jsx'
import ImageOrderGrid from './ImageOrderGrid.jsx'
import {
  MAX_PRODUCT_IMAGES as MAX_IMAGES,
  DEFAULT_USED_DETAIL,
  DIMENSION_FIELDS,
  normalizeDimension,
  usedDetailForSave,
  validateDimension,
  CATALOG_DESC_MAX,
  catalogDescForSave,
} from '../../lib/productDetails.js'
import { isMissingColumnError } from '../../lib/storeSettingsApi.js'

export default function ProductFormModal({ product, categories, onClose, onSaved }) {
  const isEditing = Boolean(product)
  const [form, setForm] = useState({
    name: product?.name || '',
    description: product?.description || '',
    catalog_description: product?.catalog_description || '', // V7 · FASE 5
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
  // V7 · FASE 1: edad mínima y máxima en meses (los productos antiguos se leen desde sus grupos)
  const [age, setAge] = useState(() => productAgeRange(product))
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
    for (const picked of files) {
      // V7 · F8: AVIF → WebP (iPhone con iOS 15 no muestra AVIF)
      let file
      try {
        file = await toCompatibleImage(picked)
        if (file !== picked) toast.success(`${picked.name}: convertida a ${file.name.split('.').pop().toUpperCase()} para que se vea en todos los celulares`)
      } catch (err) {
        toast.error(err.message || `No se pudo preparar ${picked.name}`)
        continue
      }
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

    const ageError = validateAgeRange(age.min, age.max)
    if (ageError) {
      toast.error(`Revisa la edad: ${ageError}`)
      return
    }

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
      min_age_months: age.min,
      max_age_months: age.min === null ? null : age.max,
      condition,
      ...conditionFields, // Nuevo/Usado dejan todos los campos de oferta/promoción en null
      // V5-6 (columnas de la migración 015)
      condition_detail: usedDetailForSave(condition, usedDetail),
      width_cm: normalizeDimension(dims.width_cm),
      length_cm: normalizeDimension(dims.length_cm),
    }
    // V7 · FASE 5 (migración 032): «Desc. Catálogo PDF». Si la columna aún no existe y el campo está vacío,
    // no se envía (el producto se guarda igual).
    const catalogDesc = catalogDescForSave(form.catalog_description)
    if (catalogDesc !== null || (product && 'catalog_description' in product)) payload.catalog_description = catalogDesc

    const query = isEditing
      ? supabase.from('products').update(payload).eq('id', product.id)
      : supabase.from('products').insert(payload)

    const { error } = await query
    setSaving(false)

    if (error) {
      toast.error(
        'catalog_description' in payload && isMissingColumnError(error)
          ? 'Falta ejecutar la migración 032_v7_catalog_pdf.sql en Supabase para guardar «Desc. Catálogo PDF»'
          : error.code === '23514'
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

              {/* V7 · FASE 5: resumen para la ficha del Catálogo PDF (no cambia la descripción) */}
              <div>
                <label htmlFor="pf-catalog-description" className={`${label} flex items-center justify-between gap-2`}>
                  <span>Desc. Catálogo PDF</span>
                  <span className="text-[11px] font-normal tabular-nums text-ink/45">{form.catalog_description.length}/{CATALOG_DESC_MAX}</span>
                </label>
                <textarea id="pf-catalog-description" name="catalog_description" value={form.catalog_description} onChange={handleChange} maxLength={CATALOG_DESC_MAX} rows={3} className="input-field min-h-16 resize-y leading-relaxed" aria-describedby="pf-catalog-description-help" data-testid="pf-catalog-description" />
                <p id="pf-catalog-description-help" className="mt-1 text-xs text-ink/45">Resumen corto que aparece en la ficha del Catálogo PDF, debajo del precio (hasta 4 líneas). No cambia la descripción. Vacío = no se muestra.</p>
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

              <AgeRangeField idPrefix="pf-age" value={age} onChange={setAge} />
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
                <ImageOrderGrid
                  images={images}
                  max={MAX_IMAGES}
                  onChange={setImages}
                  onRemove={removeImage}
                  onUpload={handleImageUpload}
                  uploading={uploading}
                  disabled={saving}
                />
                <p className="text-xs text-ink/40" data-testid="product-images-help">
                  {images.length > 1 ? 'Arrastra las fotos o usa las flechas para ordenarlas. ' : ''}La primera es la principal (tarjetas, catálogo PDF y vista previa al compartir).
                </p>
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
