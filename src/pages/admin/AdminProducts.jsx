import React, { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Plus, Pencil, Trash2, Search, Eye, EyeOff, FileDown, List, SlidersHorizontal } from 'lucide-react'
// V5-7: catálogo PDF (completo / sin stock 0); el de «filtros actuales» se genera desde la Tienda
const CatalogPdfDialog = lazy(() => import('../../components/Admin/CatalogPdfDialog.jsx'))
import { useCategories } from '../../hooks/useProducts.js'
import { useAdminProducts } from '../../hooks/useAdminProducts.js'
import { useStoreSettings } from '../../context/StoreSettingsContext.jsx'
import { CONDITIONS } from '../../lib/conditions.js'
import { ADMIN_DEFAULT_PAGE_SIZE, ADMIN_PAGE_SIZES, NO_CATEGORY, readAdminView, writeAdminView } from '../../lib/adminProducts.js'
import { pageKeepingFirst, readPageSizePref, savePageSizePref, totalPagesFor } from '../../lib/pagination.js'
import Pagination, { PageSizeSelect } from '../../components/UI/Pagination.jsx'
import CategoryNav from '../../components/Admin/products/CategoryNav.jsx'
import ProductFilters from '../../components/Admin/products/ProductFilters.jsx'
import { supabase } from '../../lib/supabase.js'
import Spinner from '../../components/UI/Spinner.jsx'
import ConditionBadge from '../../components/UI/ConditionBadge.jsx'
import { conditionLabel } from '../../lib/productDetails.js'
import OfferStatus from '../../components/Admin/OfferStatus.jsx'
import PriceDisplay from '../../components/UI/PriceDisplay.jsx'
import ProductFormModal from '../../components/Admin/ProductFormModal.jsx'
import DeleteProductDialog from '../../components/Admin/DeleteProductDialog.jsx'
import ProductDisplayControls from '../../components/Admin/ProductDisplayControls.jsx'

const ADMIN_PAGE_SIZE_PREF = 'tesoros-admin-products-page-size'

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
  // V7 · FASE 4: cambiar de pestaña conserva la vista de la lista (categoría, filtros, página) en la dirección
  const selectTab = (id) => {
    const next = new URLSearchParams(params)
    if (id === TABS[0].id) next.delete('tab')
    else next.set('tab', id)
    setParams(next, { replace: true })
  }
  const onTabKeyDown = (e, index) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const next = TABS[(index + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length]
    selectTab(next.id)
    tabRefs.current[next.id]?.focus()
  }

  // V7 · FASE 4: la vista (categoría, búsqueda, filtros, orden, página y cantidad) vive en la dirección de la página
  // y la lista llega paginada desde Supabase. «?buscar=» (Facebook → «Ver en Productos») sigue funcionando.
  const { categories } = useCategories({ includeInactive: true })
  const { settings } = useStoreSettings()
  const lowMax = settings.low_stock_max
  const view = readAdminView(params, CONDITIONS)
  const [search, setSearch] = useState(view.search)
  const [pageSize, setPageSize] = useState(() => view.pageSize || readPageSizePref(ADMIN_PAGE_SIZE_PREF, ADMIN_PAGE_SIZES, ADMIN_DEFAULT_PAGE_SIZE))
  const current = { ...view, search }
  const { products, total, counts, loading, refetch } = useAdminProducts(current, { pageSize, lowMax })
  const totalPages = totalPagesFor(total, pageSize)
  const listTopRef = useRef(null)
  const firstLoad = useRef(true)
  if (!loading) firstLoad.current = false

  // Cualquier cambio de categoría, búsqueda, filtro u orden vuelve a la página 1
  const updateView = (patch) => {
    const next = { ...current, pageSize, ...patch }
    if (!('page' in patch)) next.page = 1
    setParams(writeAdminView(params, next), { replace: true })
  }
  const onSearch = (value) => {
    setSearch(value)
    updateView({ search: value })
  }
  const clearFilters = () => updateView({ status: '', condition: '', stock: '', sort: 'recientes' })
  const goToPage = (page) => {
    updateView({ page })
    requestAnimationFrame(() => listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
  const changePageSize = (size) => {
    const page = pageKeepingFirst(view.page, pageSize, size) // el primer producto visible sigue a la vista
    setPageSize(size)
    savePageSizePref(ADMIN_PAGE_SIZE_PREF, size)
    updateView({ page, pageSize: size })
  }
  // Si la página quedó vacía (p. ej. al eliminar el último producto de la última página), se muestra la anterior
  useEffect(() => {
    if (!loading && total > 0 && view.page > totalPages) updateView({ page: totalPages })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, total, totalPages, view.page])

  const selectedCategory = view.category === NO_CATEGORY ? { name: 'Sin categoría' } : categories.find((c) => c.id === view.category)
  const [editing, setEditing] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [pdfOpen, setPdfOpen] = useState(false)
  const [deleting, setDeleting] = useState(null) // V7-M5f: ventana «Eliminar producto»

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

  // Botón de estado y acciones (los mismos en la tabla y en las tarjetas del celular)
  const statusButton = (p) => (
    <button
      onClick={() => toggleActive(p)}
      className={`inline-flex min-h-[2rem] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
        p.is_active ? 'bg-mint-100 text-mint-600' : 'bg-ink/5 text-ink/50'
      }`}
    >
      {p.is_active ? <Eye size={13} /> : <EyeOff size={13} />}
      {p.is_active ? 'Activo' : 'Inactivo'}
    </button>
  )
  const actionButtons = (p, touch = false) => (
    <div className="flex items-center justify-end gap-2">
      <button onClick={() => openEdit(p)} aria-label={`Editar producto ${p.name}`} title="Editar producto" className={`${touch ? 'h-11 w-11' : 'h-8 w-8'} flex items-center justify-center rounded-full hover:bg-ink/5`}>
        <Pencil size={15} />
      </button>
      <button onClick={() => handleDelete(p)} aria-label={`Eliminar producto ${p.name}`} title="Eliminar producto" className={`${touch ? 'h-11 w-11' : 'h-8 w-8'} flex items-center justify-center rounded-full hover:bg-coral-50 text-coral-600`}>
        <Trash2 size={15} />
      </button>
    </div>
  )
  const emptyText = search.trim() || view.status || view.condition || view.stock ? 'No hay productos que coincidan con la búsqueda o los filtros.' : 'No hay productos en esta categoría.'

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
      {/* Buscador, categorías, filtros y lista. «Nuevo producto» solo en esta pestaña */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <input
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Buscar producto…"
            aria-label="Buscar producto"
            className="input-field pl-9 text-sm"
            data-testid="admin-product-search"
          />
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
        </div>
        <button onClick={openCreate} className="btn-primary self-start whitespace-nowrap sm:self-auto">
          <Plus size={17} /> Nuevo producto
        </button>
      </div>

      {/* V7 · FASE 4: navegación por categorías (dinámica, con cantidades) */}
      <div className="mb-3">
        <CategoryNav categories={categories} counts={counts} value={view.category} onChange={(category) => updateView({ category })} />
      </div>

      <div ref={listTopRef} className="mb-3 flex scroll-mt-24 flex-col gap-3">
        <p className="text-sm text-ink/60" data-testid="admin-products-heading">
          <strong className="text-ink">{selectedCategory?.name || 'Todas las categorías'}</strong>
          {selectedCategory?.is_active === false && <span className="ml-1.5 rounded-full bg-ink/10 px-1.5 text-[10px] font-bold uppercase text-ink/60">Inactiva</span>}
          <span className="mx-1.5 text-ink/30">·</span>
          {total} {total === 1 ? 'producto' : 'productos'}
          {search.trim() && <> que coinciden con «{search.trim()}»</>}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <ProductFilters view={current} onChange={updateView} onClear={clearFilters} lowMax={lowMax} />
          <PageSizeSelect value={pageSize} sizes={ADMIN_PAGE_SIZES} onChange={changePageSize} testId="admin-page-size" className="!w-full sm:!w-auto" />
        </div>
      </div>

      {loading && firstLoad.current ? (
        <Spinner />
      ) : (
        <div className={`transition-opacity ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
          {/* Escritorio (≥1024 px): la misma tabla; en pantallas medianas la categoría va debajo del nombre */}
          <div className="card hidden overflow-x-auto lg:block">
            <table className="w-full text-sm" data-testid="admin-products-table">
              <thead>
                <tr className="border-b border-ink/10 text-left text-ink/50">
                  <th className="p-3 xl:p-4">Producto</th>
                  <th className="hidden p-3 xl:table-cell xl:p-4">Categoría</th>
                  <th className="hidden p-3 lg:table-cell xl:p-4">Condición</th>
                  <th className="p-3 xl:p-4">Precio</th>
                  <th className="p-3 xl:p-4">Stock</th>
                  <th className="p-3 xl:p-4">Estado</th>
                  <th className="p-3 text-right xl:p-4">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id} className="border-b border-ink/5 last:border-0">
                    <td className="p-3 xl:p-4">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-sun-50 overflow-hidden shrink-0">
                          {p.images?.[0] && <img src={p.images[0]} alt="" className="h-full w-full object-cover" />}
                        </div>
                        <div className="min-w-0">
                          <span className="font-semibold">{p.name}</span>
                          {/* En pantallas medianas, la categoría y la condición van debajo del nombre (sin desplazamiento lateral) */}
                          <div className="mt-0.5 text-xs text-ink/55 xl:hidden">{p.category?.name || 'Sin categoría'}</div>
                          <div className="mt-1 lg:hidden"><ConditionBadge condition={p.condition} label={conditionLabel(p)} /></div>
                        </div>
                      </div>
                    </td>
                    <td className="hidden p-3 text-ink/60 xl:table-cell xl:p-4">{p.category?.name || '—'}</td>
                    <td className="hidden p-3 lg:table-cell xl:p-4"><ConditionBadge condition={p.condition} label={conditionLabel(p)} /><div><OfferStatus product={p} /></div></td>
                    <td className="p-3 font-semibold xl:p-4"><PriceDisplay product={p} size="card" /></td>
                    <td className="p-3 xl:p-4">{p.stock}</td>
                    <td className="p-3 xl:p-4">{statusButton(p)}</td>
                    <td className="p-3 xl:p-4">{actionButtons(p)}</td>
                  </tr>
                ))}
                {!products.length && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-ink/40">
                      {emptyText}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Celular y tablet (<1024 px): una tarjeta por producto, en 1 o 2 columnas (sin desplazamiento lateral) */}
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden" data-testid="admin-products-cards">
            {products.map((p) => (
              <li key={p.id} className="card flex flex-col p-3" data-testid="admin-product-card">
                <div className="flex gap-3">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-sun-50">
                    {p.images?.[0] && <img src={p.images[0]} alt="" className="h-full w-full object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-semibold leading-snug">{p.name}</p>
                    <p className="mt-0.5 text-xs text-ink/55">{p.category?.name || 'Sin categoría'}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <ConditionBadge condition={p.condition} label={conditionLabel(p)} />
                      <span className="text-xs text-ink/60">Stock: <strong className="text-ink">{p.stock}</strong></span>
                      {statusButton(p)}
                    </div>
                  </div>
                </div>
                <div className="mb-3 mt-2"><OfferStatus product={p} /></div>
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-ink/5 pt-3">
                  <div className="whitespace-nowrap font-semibold"><PriceDisplay product={p} size="card" /></div>
                  <div className="shrink-0">{actionButtons(p, true)}</div>
                </div>
              </li>
            ))}
            {!products.length && <li className="card p-6 text-center text-sm text-ink/40">{emptyText}</li>}
          </ul>

          {/* V7 · FASE 4: misma paginación responsiva de la Tienda (FASE 2) */}
          <Pagination total={total} page={Math.min(view.page, totalPages)} pageSize={pageSize} onPageChange={goToPage} testId="admin-pagination" />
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
