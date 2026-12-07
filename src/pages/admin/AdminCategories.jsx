import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { Plus, Pencil, Trash2, Eye, EyeOff } from 'lucide-react'
import { useCategories, invalidateCategoriesCache } from '../../hooks/useProducts.js'
import { supabase } from '../../lib/supabase.js'
import Spinner from '../../components/UI/Spinner.jsx'
import ConfirmDialog from '../../components/UI/ConfirmDialog.jsx'
import CategoryFormModal from '../../components/Admin/CategoryFormModal.jsx'

export default function AdminCategories() {
  // En administración se ven TODAS las categorías (activas e inactivas)
  const { categories, loading, refetch } = useCategories({ includeInactive: true })
  const [editing, setEditing] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [deleting, setDeleting] = useState(null)
  const [togglingId, setTogglingId] = useState(null)

  const activeCount = categories.filter((c) => c.is_active).length
  const inactiveCount = categories.length - activeCount

  const handleToggle = async (category) => {
    if (togglingId) return
    setTogglingId(category.id)
    const next = !category.is_active
    const { error } = await supabase.from('categories').update({ is_active: next }).eq('id', category.id)
    setTogglingId(null)
    if (error) {
      toast.error('No se pudo cambiar el estado de la categoría')
      return
    }
    invalidateCategoriesCache()
    toast.success(next ? 'Categoría visible en la tienda' : 'Categoría oculta de la tienda')
    refetch()
  }

  const confirmDelete = async () => {
    const { error } = await supabase.from('categories').delete().eq('id', deleting.id)
    if (error) return { ok: false, message: 'No se pudo eliminar la categoría. Inténtalo nuevamente.' }
    invalidateCategoriesCache()
    toast.success('Categoría eliminada')
    refetch()
    return { ok: true }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <h1 className="font-display font-bold text-2xl">Categorías</h1>
        <button
          onClick={() => { setEditing(null); setModalOpen(true) }}
          className="btn-primary"
        >
          <Plus size={17} /> Nueva categoría
        </button>
      </div>
      {!loading && (
        <p className="mb-6 text-sm text-ink/60" aria-live="polite">
          {activeCount} {activeCount === 1 ? 'activa' : 'activas'} · {inactiveCount}{' '}
          {inactiveCount === 1 ? 'inactiva' : 'inactivas'}. Solo las activas se muestran en la tienda.
        </p>
      )}

      {loading ? (
        <Spinner />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {categories.map((cat) => (
            <div key={cat.id} className={`card p-5 flex flex-col gap-3 ${cat.is_active ? '' : 'bg-ink/[0.03]'}`}>
              <div className="relative h-28 rounded-2xl bg-sun-50 overflow-hidden">
                {cat.image_url && (
                  <img
                    src={cat.image_url}
                    alt={cat.name}
                    className={`h-full w-full object-cover ${cat.is_active ? '' : 'opacity-50 grayscale'}`}
                  />
                )}
                <span
                  className={`absolute left-2 top-2 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                    cat.is_active ? 'bg-mint-100 text-mint-600' : 'bg-ink/80 text-white'
                  }`}
                >
                  {cat.is_active ? 'Activa' : 'Inactiva · oculta'}
                </span>
              </div>
              <div>
                <h3 className="font-display font-semibold">{cat.name}</h3>
                {cat.description && <p className="text-xs text-ink/50 mt-1 line-clamp-2">{cat.description}</p>}
              </div>
              <div className="flex flex-wrap gap-2 mt-auto pt-2">
                <button
                  onClick={() => { setEditing(cat); setModalOpen(true) }}
                  className="btn-secondary flex-1 !py-1.5 text-sm"
                >
                  <Pencil size={14} /> Editar
                </button>
                <button
                  onClick={() => handleToggle(cat)}
                  disabled={togglingId === cat.id}
                  className="btn-secondary !py-1.5 text-sm"
                >
                  {cat.is_active ? <EyeOff size={14} /> : <Eye size={14} />}
                  {cat.is_active ? 'Ocultar' : 'Mostrar'}
                </button>
                <button
                  onClick={() => setDeleting(cat)}
                  className="h-9 w-9 flex items-center justify-center rounded-full hover:bg-coral-50 text-coral-600"
                  aria-label={`Eliminar la categoría ${cat.name}`}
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
          onSaved={() => { setModalOpen(false); invalidateCategoriesCache(); refetch() }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title={`¿Eliminar la categoría "${deleting.name}"?`}
          confirmLabel="Eliminar"
          onConfirm={confirmDelete}
          onClose={() => setDeleting(null)}
        >
          <p>Los productos asociados quedarán sin categoría. Esta acción no se puede deshacer.</p>
          <p className="font-semibold">
            Si solo quieres que no se vea en la tienda, usa «Ocultar»: la categoría se conserva y
            puedes volver a mostrarla cuando quieras.
          </p>
        </ConfirmDialog>
      )}
    </div>
  )
}
