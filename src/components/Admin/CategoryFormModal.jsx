import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { X, Upload } from 'lucide-react'
import { supabase } from '../../lib/supabase.js'

export default function CategoryFormModal({ category, onClose, onSaved }) {
  const isEditing = Boolean(category)
  const [form, setForm] = useState({
    name: category?.name || '',
    description: category?.description || '',
  })
  const [imageUrl, setImageUrl] = useState(category?.image_url || '')
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)

  const handleChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }))

  const handleUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    const path = `categories/${Date.now()}-${file.name.replace(/\s+/g, '-')}`
    const { error } = await supabase.storage.from('product-images').upload(path, file)
    if (error) {
      toast.error('No se pudo subir la imagen')
    } else {
      const { data } = supabase.storage.from('product-images').getPublicUrl(path)
      setImageUrl(data.publicUrl)
    }
    setUploading(false)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.name) {
      toast.error('El nombre es obligatorio')
      return
    }
    setSaving(true)
    const payload = { name: form.name, description: form.description, image_url: imageUrl || null }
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
    <div className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4">
      <div className="card w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-display font-bold text-xl">
            {isEditing ? 'Editar categoría' : 'Nueva categoría'}
          </h2>
          <button onClick={onClose} className="h-8 w-8 flex items-center justify-center rounded-full hover:bg-ink/5">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-sm font-semibold mb-1 block">Nombre *</label>
            <input name="name" value={form.name} onChange={handleChange} className="input-field" required />
          </div>
          <div>
            <label className="text-sm font-semibold mb-1 block">Descripción</label>
            <textarea name="description" value={form.description} onChange={handleChange} className="input-field min-h-20" />
          </div>
          <div>
            <label className="text-sm font-semibold mb-2 block">Imagen</label>
            <div className="flex items-center gap-3">
              {imageUrl && (
                <img src={imageUrl} alt="" className="h-16 w-16 rounded-xl object-cover" />
              )}
              <label className="h-16 w-16 rounded-xl border-2 border-dashed border-ink/20 flex items-center justify-center cursor-pointer hover:border-coral-400 transition">
                <Upload size={18} className="text-ink/40" />
                <input type="file" accept="image/*" onChange={handleUpload} className="hidden" />
              </label>
            </div>
            {uploading && <p className="text-xs text-ink/40 mt-1">Subiendo…</p>}
          </div>

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancelar</button>
            <button type="submit" disabled={saving || uploading} className="btn-primary flex-1">
              {saving ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
