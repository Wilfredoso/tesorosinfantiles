import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { Plus, Pencil, Trash2, Search, Eye, EyeOff } from 'lucide-react'
import { useProducts, useCategories } from '../../hooks/useProducts.js'
import { supabase } from '../../lib/supabase.js'
import { formatBs } from '../../lib/whatsapp.js'
import Spinner from '../../components/UI/Spinner.jsx'
import ConditionBadge from '../../components/UI/ConditionBadge.jsx'
import ProductFormModal from '../../components/Admin/ProductFormModal.jsx'

export default function AdminProducts() {
  const { products, loading, refetch } = useProducts({ onlyActive: false })
  const { categories } = useCategories()
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)

  const filtered = products.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))

  const openCreate = () => {
    setEditing(null)
    setModalOpen(true)
  }

  const openEdit = (product) => {
    setEditing(product)
    setModalOpen(true)
  }

  const toggleActive = async (product) => {
    const { error } = await supabase
      .from('products')
      .update({ is_active: !product.is_active })
      .eq('id', product.id)
    if (error) toast.error('No se pudo actualizar')
    else {
      toast.success(product.is_active ? 'Producto desactivado' : 'Producto activado')
      refetch()
    }
  }

  const handleDelete = async (product) => {
    if (!confirm(`¿Eliminar "${product.name}"? Esta acción no se puede deshacer.`)) return
    const { error } = await supabase.from('products').delete().eq('id', product.id)
    if (error) toast.error('No se pudo eliminar')
    else {
      toast.success('Producto eliminado')
      refetch()
    }
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <h1 className="font-display font-bold text-2xl">Productos</h1>
        <button onClick={openCreate} className="btn-primary">
          <Plus size={17} /> Nuevo producto
        </button>
      </div>

      <div className="relative max-w-xs mb-5">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar producto…"
          className="input-field pl-9 text-sm"
        />
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
      </div>

      {loading ? (
        <Spinner />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-ink/10 text-left text-ink/50">
                <th className="p-4">Producto</th>
                <th className="p-4">Categoría</th>
                <th className="p-4">Condición</th>
                <th className="p-4">Precio</th>
                <th className="p-4">Stock</th>
                <th className="p-4">Estado</th>
                <th className="p-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="border-b border-ink/5 last:border-0">
                  <td className="p-4 flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-sun-50 overflow-hidden shrink-0">
                      {p.images?.[0] && <img src={p.images[0]} alt="" className="h-full w-full object-cover" />}
                    </div>
                    <span className="font-semibold">{p.name}</span>
                  </td>
                  <td className="p-4 text-ink/60">{p.category?.name || '—'}</td>
                  <td className="p-4"><ConditionBadge condition={p.condition} /></td>
                  <td className="p-4 font-semibold">{formatBs(p.price)}</td>
                  <td className="p-4">{p.stock}</td>
                  <td className="p-4">
                    <button
                      onClick={() => toggleActive(p)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                        p.is_active ? 'bg-mint-100 text-mint-600' : 'bg-ink/5 text-ink/50'
                      }`}
                    >
                      {p.is_active ? <Eye size={13} /> : <EyeOff size={13} />}
                      {p.is_active ? 'Activo' : 'Inactivo'}
                    </button>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center justify-end gap-2">
                      <button onClick={() => openEdit(p)} className="h-8 w-8 flex items-center justify-center rounded-full hover:bg-ink/5">
                        <Pencil size={15} />
                      </button>
                      <button onClick={() => handleDelete(p)} className="h-8 w-8 flex items-center justify-center rounded-full hover:bg-coral-50 text-coral-600">
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!filtered.length && (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-ink/40">
                    No hay productos que coincidan con la búsqueda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <ProductFormModal
          product={editing}
          categories={categories}
          onClose={() => setModalOpen(false)}
          onSaved={() => {
            setModalOpen(false)
            refetch()
          }}
        />
      )}
    </div>
  )
}
