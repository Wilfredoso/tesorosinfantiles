import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { X, Upload } from 'lucide-react'
import { toCompatibleImage } from '../../lib/imageCompat.js'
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
  const [imageUrl, setImageUrl] = useState(category?.image_url || '')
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
    }
    setUploading(false)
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
    onSaved()
  }

  return (
    <Modal onClose={onClose} labelledBy="category-form-title" size="max-w-md" dismissible={!saving}>
      <div className="flex items-center justify-between mb-5">
        <h2 id="category-form-title" className="font-display font-bold text-xl">
          {isEditing ? 'Editar categoría' : 'Nueva categoría'}
        </h2>
        <button
          type="button"
          onClick={onClose}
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
              <img src={imageUrl} alt="Imagen actual de la categoría" className="h-16 w-16 rounded-xl object-cover" />
            )}
            <label className="h-16 w-16 rounded-xl border-2 border-dashed border-ink/20 flex items-center justify-center cursor-pointer hover:border-coral-400 focus-within:border-coral-400 transition">
              <Upload size={18} className="text-ink/40" aria-hidden="true" />
              <span className="sr-only">Subir imagen</span>
              <input type="file" accept="image/*" onChange={handleUpload} className="sr-only" />
            </label>
          </div>
          {uploading && <p className="text-xs text-ink/40 mt-1">Subiendo…</p>}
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
          <button type="button" onClick={onClose} disabled={saving} className="btn-secondary flex-1">Cancelar</button>
          <button type="submit" disabled={saving || uploading} className="btn-primary flex-1">
            {saving ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
