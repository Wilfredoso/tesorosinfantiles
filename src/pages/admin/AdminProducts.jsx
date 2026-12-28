import React, { lazy, Suspense, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Plus, Pencil, Trash2, Search, Eye, EyeOff, FileDown, List, SlidersHorizontal } from 'lucide-react'
// V5-7: catálogo PDF (completo / sin stock 0); el de «filtros actuales» se genera desde la Tienda
const CatalogPdfDialog = lazy(() => import('../../components/Admin/CatalogPdfDialog.jsx'))
import { useProducts, useCategories } from '../../hooks/useProducts.js'
import { supabase } from '../../lib/supabase.js'
import Spinner from '../../components/UI/Spinner.jsx'
import ConditionBadge from '../../components/UI/ConditionBadge.jsx'
import { conditionLabel } from '../../lib/productDetails.js'
import OfferStatus from '../../components/Admin/OfferStatus.jsx'
import PriceDisplay from '../../components/UI/PriceDisplay.jsx'
import ProductFormModal from '../../components/Admin/ProductFormModal.jsx'
import DeleteProductDialog from '../../components/Admin/DeleteProductDialog.jsx'
import ProductDisplayControls from '../../components/Admin/ProductDisplayControls.jsx'

// V7-1: dos pestañas. «Productos» = buscador + lista (sin cambios); «Configurar vista» = Stock bajo + los
// controles de visualización de V6-3. La pestaña activa va en la URL (?tab=), igual que en Configuración.
const TABS = [
  { id: 'productos', label: 'Productos', icon: List },
  { id: 'vista', label: 'Configurar vista', icon: SlidersHorizontal },
]

export default function AdminProducts() {
  const [params, setParams] = useSearchParams()
  const activeTab = TABS.find((t) => t.id === params.get('tab'))?.id || TABS[0].id
  const tabRefs = useRef({})
  const selectTab = (id) => setParams(id === TABS[0].id ? {} : { tab: id }, { replace: true })
  const onTabKeyDown = (e, index) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const next = TABS[(index + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length]
    selectTab(next.id)
    tabRefs.current[next.id]?.focus()
  }

  const { products, loading, refetch } = useProducts({ onlyActive: false })
  const { categories } = useCategories({ includeInactive: true })
  const [search, setSearch] = useState(() => params.get('buscar') || '') // V7-M5: «Ver en Productos» abre ya filtrado
  const [editing, setEditing] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [pdfOpen, setPdfOpen] = useState(false)
  const [deleting, setDeleting] = useState(null) // V7-M5f: ventana «Eliminar producto»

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

  // V7-M5f: ventana con «Eliminar producto y sus fotos» / «Eliminar solo el producto» / «Cancelar»
  const handleDelete = (product) => setDeleting(product)

  const onDeleted = (res, withImages) => {
    setDeleting(null)
    if (!withImages) toast.success('Producto eliminado. Sus fotos se conservan en el Storage.')
    else {
      const parts = [`${res.removed} ${res.removed === 1 ? 'foto borrada' : 'fotos borradas'}`]
      if (res.kept) parts.push(`${res.kept} ${res.kept === 1 ? 'se conserva porque la usa' : 'se conservan porque las usa'} otro producto`)
      toast.success(`Producto eliminado: ${parts.join('; ')}.`)
      if (res.failed) toast.error(`${res.failed} ${res.failed === 1 ? 'foto no se pudo borrar' : 'fotos no se pudieron borrar'} del Storage. Puedes borrarlas desde Supabase → Storage.`)
    }
    refetch()
  }

  return (
    <div>
      {/* V7-1: «Catálogo PDF» en la cabecera, visible en ambas pestañas */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="font-display font-bold text-2xl">Productos</h1>
        <button onClick={() => setPdfOpen(true)} className="btn-secondary self-start sm:self-auto">
          <FileDown size={17} aria-hidden="true" /> Catálogo PDF
        </button>
      </div>

      <div role="tablist" aria-label="Secciones de productos" className="mb-5 flex max-w-md gap-1 overflow-x-auto rounded-full bg-ink/5 p-1">
        {TABS.map(({ id, label, icon: Icon }, index) => {
          const selected = id === activeTab
          return (
            <button
              key={id}
              ref={(el) => (tabRefs.current[id] = el)}
              type="button"
              role="tab"
              id={`products-tab-${id}`}
              aria-selected={selected}
              aria-controls={`products-panel-${id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => selectTab(id)}
              onKeyDown={(e) => onTabKeyDown(e, index)}
              className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${
                selected ? 'bg-white text-ink shadow-sm' : 'text-ink/60 hover:text-ink'
              }`}
            >
              <Icon size={16} aria-hidden="true" /> {label}
            </button>
          )
        })}
      </div>

      {activeTab === 'vista' && (
        <div role="tabpanel" id="products-panel-vista" aria-labelledby="products-tab-vista">
          <ProductDisplayControls />
        </div>
      )}

      {activeTab === 'productos' && (
      <div role="tabpanel" id="products-panel-productos" aria-labelledby="products-tab-productos">
      {/* Buscador y lista: sin cambios respecto a V6. «Nuevo producto» solo en esta pestaña */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-xs">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar producto…"
            aria-label="Buscar producto"
            className="input-field pl-9 text-sm"
          />
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
        </div>
        <button onClick={openCreate} className="btn-primary self-start sm:self-auto">
          <Plus size={17} /> Nuevo producto
        </button>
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
                  <td className="p-4"><ConditionBadge condition={p.condition} label={conditionLabel(p)} /><div><OfferStatus product={p} /></div></td>
                  <td className="p-4 font-semibold"><PriceDisplay product={p} size="card" /></td>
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
                      <button onClick={() => openEdit(p)} aria-label={`Editar producto ${p.name}`} title="Editar producto" className="h-8 w-8 flex items-center justify-center rounded-full hover:bg-ink/5">
                        <Pencil size={15} />
                      </button>
                      <button onClick={() => handleDelete(p)} aria-label={`Eliminar producto ${p.name}`} title="Eliminar producto" className="h-8 w-8 flex items-center justify-center rounded-full hover:bg-coral-50 text-coral-600">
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
      </div>
      )}

      {pdfOpen && (
        <Suspense fallback={null}>
          <CatalogPdfDialog onClose={() => setPdfOpen(false)} />
        </Suspense>
      )}

      {deleting && <DeleteProductDialog product={deleting} onClose={() => setDeleting(null)} onDeleted={onDeleted} />}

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
