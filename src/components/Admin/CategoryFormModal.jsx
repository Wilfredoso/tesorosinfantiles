import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { X, Upload, Trash2 } from 'lucide-react'
import { toCompatibleImage } from '../../lib/imageCompat.js'
import { categoryImagesToRelease, releaseCategoryImages } from '../../lib/categoryImages.js'
import { supabase } from '../../lib/supabase.js'
import { storagePathFor, uploadErrorReason } from '../../lib/storageNames.js'
import Modal from '../UI/Modal.jsx'

export default function CategoryFormModal({ category, onClose, onSaved }) {
  const isEditing = Boolean(category)
  const [form, setForm] = useState({
    name: category?.name || '',
    description: category?.description || '',
  })
  // Una categoría nueva nace activa; al editar se respeta su estado actual
  const [isActive, setIsActive] = useState(category ? category.is_active !== false : true)
  const originalImage = category?.image_url || ''
  const [imageUrl, setImageUrl] = useState(originalImage)
  // V7 · F9: fotos subidas en esta ventana (las que no quedan elegidas se borran al guardar o cancelar)
  const [sessionUploads, setSessionUploads] = useState([])
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)

  const handleChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }))

  const handleUpload = async (e) => {
    const picked = e.target.files?.[0]
    if (!picked) return
    setUploading(true)
    // V7 · F8: AVIF → WebP (iPhone con iOS 15 no muestra AVIF)
    let file
    try {
      file = await toCompatibleImage(picked)
      if (file !== picked) toast.success(`Imagen convertida a ${file.name.split('.').pop().toUpperCase()} para que se vea en todos los celulares`)
    } catch (err) {
      toast.error(err.message || 'No se pudo preparar la imagen')
      setUploading(false)
      e.target.value = ''
      return
    }
    // V7-M5f: Storage rechaza tildes, «ñ» y emojis en el nombre del archivo
    const path = storagePathFor('categories', file.name)
    const { error } = await supabase.storage.from('product-images').upload(path, file)
    if (error) {
      toast.error(`No se pudo subir la imagen: ${uploadErrorReason(error)}`)
    } else {
      const { data } = supabase.storage.from('product-images').getPublicUrl(path)
      setImageUrl(data.publicUrl)
      setSessionUploads((prev) => [...prev, data.publicUrl])
    }
    setUploading(false)
    e.target.value = ''
  }

  // V7 · F9: quitar la foto (se guarda sin foto y el archivo se borra de Supabase al guardar)
  const removeImage = () => setImageUrl('')

  // Cancelar / cerrar: lo guardado no cambia; solo se borran las fotos subidas en esta ventana
  const handleClose = () => {
    if (saving) return
    const unused = categoryImagesToRelease({ before: '', after: originalImage, uploads: sessionUploads })
    if (unused.length) releaseCategoryImages(unused, { exceptId: category?.id ?? null })
    onClose()
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.name.trim()) {
      toast.error('El nombre es obligatorio')
      return
    }
    setSaving(true)
    // El slug no se envía: lo genera la base de datos al crear y no cambia al renombrar.
    const payload = {
      name: form.name.trim(),
      description: form.description,
      image_url: imageUrl || null,
      is_active: isActive,
    }
    const query = isEditing
      ? supabase.from('categories').update(payload).eq('id', category.id)
      : supabase.from('categories').insert(payload)

    const { error } = await query
    setSaving(false)
    if (error) {
      toast.error('No se pudo guardar la categoría')
      return
    }
    toast.success(isEditing ? 'Categoría actualizada' : 'Categoría creada')
    // V7 · F9: borrar de Supabase la foto anterior (quitada o reemplazada) y las subidas descartadas,
    // solo si ninguna otra categoría las usa
    const toRelease = categoryImagesToRelease({ before: originalImage, after: imageUrl, uploads: sessionUploads })
    if (toRelease.length) {
      const res = await releaseCategoryImages(toRelease, { exceptId: category?.id ?? null })
      if (res.failed > 0) toast.error('La categoría se guardó, pero no se pudo borrar la foto anterior de Supabase')
    }
    onSaved()
  }

  return (
    <Modal onClose={handleClose} labelledBy="category-form-title" size="max-w-md" dismissible={!saving}>
      <div className="flex items-center justify-between mb-5">
        <h2 id="category-form-title" className="font-display font-bold text-xl">
          {isEditing ? 'Editar categoría' : 'Nueva categoría'}
        </h2>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Cerrar"
          className="h-8 w-8 flex items-center justify-center rounded-full hover:bg-ink/5"
        >
          <X size={18} />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="cat-name" className="text-sm font-semibold mb-1 block">Nombre *</label>
          <input id="cat-name" name="name" value={form.name} onChange={handleChange} className="input-field" required data-autofocus />
        </div>
        <div>
          <label htmlFor="cat-desc" className="text-sm font-semibold mb-1 block">Descripción</label>
          <textarea id="cat-desc" name="description" value={form.description} onChange={handleChange} className="input-field min-h-20" />
        </div>
        <div>
          <span className="text-sm font-semibold mb-2 block">Imagen</span>
          <div className="flex items-center gap-3">
            {imageUrl && (
              <div className="relative h-16 w-16 shrink-0">
                <img src={imageUrl} alt="Imagen actual de la categoría" className="h-16 w-16 rounded-xl object-cover" />
                {/* V7 · F9: quitar la foto */}
                <button
                  type="button"
                  onClick={removeImage}
                  disabled={uploading || saving}
                  aria-label="Quitar foto"
                  title="Quitar foto"
                  className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-white text-red-600 shadow ring-1 ring-ink/10 transition hover:bg-red-50 disabled:opacity-50"
                  data-testid="category-remove-image"
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            )}
            <label className="h-16 w-16 rounded-xl border-2 border-dashed border-ink/20 flex items-center justify-center cursor-pointer hover:border-coral-400 focus-within:border-coral-400 transition">
              <Upload size={18} className="text-ink/40" aria-hidden="true" />
              <span className="sr-only">Subir imagen</span>
              <input type="file" accept="image/*" onChange={handleUpload} className="sr-only" />
            </label>
          </div>
          {uploading && <p className="text-xs text-ink/40 mt-1">Subiendo…</p>}
          {!uploading && originalImage && imageUrl !== originalImage && (
            <p className="text-xs text-ink/50 mt-1" data-testid="category-image-note">
              {imageUrl ? 'La foto anterior se borrará de Supabase al guardar.' : 'Sin foto: se borrará de Supabase al guardar. En la tienda se verá el ícono de la categoría.'}
            </p>
          )}
        </div>

        <label className="flex items-start gap-3 rounded-2xl border-2 border-ink/10 p-3 cursor-pointer">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-coral-500"
          />
          <span className="text-sm">
            <span className="font-semibold">Categoría activa (visible en la tienda)</span>
            <span className="block text-xs text-ink/50 mt-0.5">
              Si la desactivas deja de verse en Inicio, Tienda y Footer, pero se conserva aquí y sus
              productos siguen en la tienda sin etiqueta de categoría.
            </span>
          </span>
        </label>

        <div className="flex gap-3 pt-2">
          <button type="button" onClick={handleClose} disabled={saving} className="btn-secondary flex-1">Cancelar</button>
          <button type="submit" disabled={saving || uploading} className="btn-primary flex-1">
            {saving ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
