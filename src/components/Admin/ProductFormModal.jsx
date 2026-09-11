import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { X, Upload, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase.js'
import { AGE_GROUPS } from '../../lib/ageGroups.js'
import { CONDITIONS, DEFAULT_CONDITION } from '../../lib/conditions.js'
import ConditionBadge from '../UI/ConditionBadge.jsx'

const MAX_IMAGES = 4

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
  const [condition, setCondition] = useState(product?.condition || DEFAULT_CONDITION)
  const [ageGroups, setAgeGroups] = useState(product?.age_groups || [])
  const [images, setImages] = useState(product?.images || [])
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
      toast.error(`Máximo ${MAX_IMAGES} imágenes por producto`)
      return
    }

    setUploading(true)
    const uploaded = []
    for (const file of files) {
      const path = `products/${Date.now()}-${file.name.replace(/\s+/g, '-')}`
      const { error } = await supabase.storage.from('product-images').upload(path, file)
      if (error) {
        toast.error(`No se pudo subir ${file.name}`)
        continue
      }
      const { data } = supabase.storage.from('product-images').getPublicUrl(path)
      uploaded.push(data.publicUrl)
    }
    setImages((prev) => [...prev, ...uploaded])
    setUploading(false)
  }

  const removeImage = (url) => setImages((prev) => prev.filter((u) => u !== url))

  const toggleAgeGroup = (age) =>
    setAgeGroups((prev) => (prev.includes(age) ? prev.filter((a) => a !== age) : [...prev, age]))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.name || !form.price || !form.category_id) {
      toast.error('Completa nombre, precio y categoría')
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
    }

    const query = isEditing
      ? supabase.from('products').update(payload).eq('id', product.id)
      : supabase.from('products').insert(payload)

    const { error } = await query
    setSaving(false)

    if (error) {
      toast.error('No se pudo guardar el producto')
      return
    }
    toast.success(isEditing ? 'Producto actualizado' : 'Producto creado')
    onSaved()
  }

  return (
    <div className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4 overflow-y-auto">
      <div className="card w-full max-w-lg p-6 my-8">
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-display font-bold text-xl">
            {isEditing ? 'Editar producto' : 'Nuevo producto'}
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

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-semibold mb-1 block">Precio (Bs) *</label>
              <input type="number" step="0.01" min="0" name="price" value={form.price} onChange={handleChange} className="input-field" required />
            </div>
            <div>
              <label className="text-sm font-semibold mb-1 block">Stock</label>
              <input type="number" min="0" name="stock" value={form.stock} onChange={handleChange} className="input-field" />
            </div>
          </div>

          <div>
            <label className="text-sm font-semibold mb-1 block">Categoría *</label>
            <select name="category_id" value={form.category_id} onChange={handleChange} className="input-field" required>
              <option value="" disabled>Selecciona una categoría</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-sm font-semibold mb-2 block">Condición</label>
            <div className="flex flex-wrap gap-2">
              {CONDITIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCondition(c)}
                  className={`transition rounded-full ${
                    condition === c ? 'ring-2 ring-navy-500' : 'opacity-60 hover:opacity-100'
                  }`}
                >
                  <ConditionBadge condition={c} />
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-sm font-semibold mb-2 block">Grupo etario</label>
            <div className="flex flex-wrap gap-2">
              {AGE_GROUPS.map((age) => (
                <button
                  key={age}
                  type="button"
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

          <div>
            <label className="text-sm font-semibold mb-1 block">Variante (opcional)</label>
            <input
              name="variant"
              value={form.variant}
              onChange={handleChange}
              placeholder="Ej: 3-5 años, 6-8 años"
              className="input-field"
            />
            <p className="text-xs text-ink/40 mt-1">Separa las opciones con comas.</p>
          </div>

          <div>
            <label className="text-sm font-semibold mb-2 block">Imágenes (máx. {MAX_IMAGES})</label>
            <div className="flex flex-wrap gap-3 mb-2">
              {images.map((url) => (
                <div key={url} className="relative h-16 w-16 rounded-xl overflow-hidden group">
                  <img src={url} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removeImage(url)}
                    className="absolute inset-0 bg-ink/50 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
              {images.length < MAX_IMAGES && (
                <label className="h-16 w-16 rounded-xl border-2 border-dashed border-ink/20 flex items-center justify-center cursor-pointer hover:border-coral-400 transition">
                  <Upload size={18} className="text-ink/40" />
                  <input type="file" accept="image/*" multiple onChange={handleImageUpload} className="hidden" />
                </label>
              )}
            </div>
            {uploading && <p className="text-xs text-ink/40">Subiendo imágenes…</p>}
          </div>

          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" name="is_active" checked={form.is_active} onChange={handleChange} />
            Producto activo (visible en la tienda)
          </label>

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
