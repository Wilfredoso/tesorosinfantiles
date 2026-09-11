import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { useCategories } from '../../hooks/useProducts.js'
import { supabase } from '../../lib/supabase.js'
import Spinner from '../../components/UI/Spinner.jsx'
import CategoryFormModal from '../../components/Admin/CategoryFormModal.jsx'

export default function AdminCategories() {
  const { categories, loading, refetch } = useCategories()
  const [editing, setEditing] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)

  const handleDelete = async (category) => {
    if (!confirm(`¿Eliminar la categoría "${category.name}"? Los productos asociados quedarán sin categoría.`)) return
    const { error } = await supabase.from('categories').delete().eq('id', category.id)
    if (error) toast.error('No se pudo eliminar. Verifica que no tenga productos asociados.')
    else {
      toast.success('Categoría eliminada')
      refetch()
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="font-display font-bold text-2xl">Categorías</h1>
        <button
          onClick={() => { setEditing(null); setModalOpen(true) }}
          className="btn-primary"
        >
          <Plus size={17} /> Nueva categoría
        </button>
      </div>

      {loading ? (
        <Spinner />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {categories.map((cat) => (
            <div key={cat.id} className="card p-5 flex flex-col gap-3">
              <div className="h-28 rounded-2xl bg-sun-50 overflow-hidden">
                {cat.image_url && <img src={cat.image_url} alt={cat.name} className="h-full w-full object-cover" />}
              </div>
              <div>
                <h3 className="font-display font-semibold">{cat.name}</h3>
                {cat.description && <p className="text-xs text-ink/50 mt-1 line-clamp-2">{cat.description}</p>}
              </div>
              <div className="flex gap-2 mt-auto pt-2">
                <button
                  onClick={() => { setEditing(cat); setModalOpen(true) }}
                  className="btn-secondary flex-1 !py-1.5 text-sm"
                >
                  <Pencil size={14} /> Editar
                </button>
                <button
                  onClick={() => handleDelete(cat)}
                  className="h-9 w-9 flex items-center justify-center rounded-full hover:bg-coral-50 text-coral-600"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <CategoryFormModal
          category={editing}
          onClose={() => setModalOpen(false)}
          onSaved={() => { setModalOpen(false); refetch() }}
        />
      )}
    </div>
  )
}
