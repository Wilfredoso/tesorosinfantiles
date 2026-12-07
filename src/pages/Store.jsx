import React, { lazy, Suspense, useMemo, useRef, useState, useEffect } from 'react'
import { Link, useSearchParams, useLocation, useNavigationType } from 'react-router-dom'
import { SlidersHorizontal, Search, X, ChevronRight, ChevronDown } from 'lucide-react'
import { useProducts, useCategories } from '../hooks/useProducts.js'
import { filterCatalog } from '../lib/catalogFilters.js'
import { readCatalogSnapshot, readOpenedProduct, saveCatalogSnapshot, shouldRestore } from '../lib/catalogNav.js'
import { useAuth } from '../context/AuthContext.jsx'
import { FileDown } from 'lucide-react'
// V5-7: el diálogo del catálogo PDF (y jsPDF) solo se descarga cuando un administrador lo abre
const CatalogPdfDialog = lazy(() => import('../components/Admin/CatalogPdfDialog.jsx'))
import { AGE_GROUPS } from '../lib/ageGroups.js'
import ProductGrid from '../components/Product/ProductGrid.jsx'
import Spinner from '../components/UI/Spinner.jsx'
import EmptyState from '../components/UI/EmptyState.jsx'
import { getPricing } from '../lib/pricing.js'
import { useNow } from '../hooks/useNow.js'
import PageHero from '../components/Hero/PageHero.jsx'
import { storePageKey } from '../lib/heroPages.js'
import { categorySlug, resolveCategorySlug, LEGACY_SLUG_ALIASES } from '../lib/categories.js'

const PAGE_SIZE = 8

function FilterSection({ title, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="border-b border-ink/10 py-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between rounded-lg font-display text-[15px] font-bold text-navy-500 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-coral-500"
      >
        {title}
        <ChevronDown size={16} aria-hidden="true" className={`transition motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="mt-3 flex flex-col gap-2">{children}</div>}
    </div>
  )
}

function Checkbox({ label, checked, onChange, count }) {
  return (
    <label className="flex items-center justify-between gap-2 cursor-pointer text-sm text-ink/70 hover:text-ink">
      <span className="flex items-center gap-2">
        <input type="checkbox" checked={checked} onChange={onChange} className="h-4 w-4 rounded border-ink/30 accent-navy-500" />
        {label}
      </span>
      {typeof count === 'number' && <span className="text-xs text-ink/35">({count})</span>}
    </label>
  )
}

const PROMO_FILTER = 'promociones-ofertas'
// V6-4: categoría activa en azul marino, como landingPageTiendaRediseñado.png (contraste 11:1; V5-8 usaba naranja)
const CATEGORY_ACTIVE = 'bg-navy-500 text-white font-bold shadow-sm'
const CATEGORY_IDLE = 'text-ink/70 hover:bg-white hover:text-navy-500'

export default function Store() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { products, loading } = useProducts()
  const { categories, loading: categoriesLoading } = useCategories()
  const now = useNow()
  // Filtro estable por URL: /tienda?filtro=promociones-ofertas (funciona al abrir el enlace o recargar)
  const promoOnly = searchParams.get('filtro') === PROMO_FILTER

  // V7-3b: al volver desde un producto («Regresar al catálogo» o Atrás) se restaura el estado anterior:
  // página, edades, orden, búsqueda y precio. La categoría y la oferta ya viven en la URL.
  const location = useLocation()
  const navigationType = useNavigationType()
  const [restored] = useState(() => {
    const snapshot = readCatalogSnapshot()
    return shouldRestore(snapshot, { state: location.state, navigationType, search: location.search }) ? snapshot : null
  })

  const [search, setSearch] = useState(restored ? restored.search : searchParams.get('buscar') || '')
  const [category, setCategory] = useState(resolveCategorySlug(searchParams.get('categoria')))
  const [ages, setAges] = useState(restored ? restored.ages : [])
  const [sort, setSort] = useState(restored ? restored.sort : 'recientes')
  const [minPrice, setMinPrice] = useState(restored ? restored.minPrice : '')
  const [maxPrice, setMaxPrice] = useState(restored ? restored.maxPrice : '')
  const [page, setPage] = useState(restored ? restored.page : 1)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  // Al montar, el estado inicial ya salió de la URL (o de la foto restaurada): este efecto solo reacciona
  // a cambios POSTERIORES de la URL (buscador del menú, enlaces de categoría…), como en V6.
  // (Se compara con la URL anterior en vez de «primera ejecución» para ser seguro con React.StrictMode.)
  const lastUrlParams = useRef(searchParams.toString())
  useEffect(() => {
    const current = searchParams.toString()
    if (current !== lastUrlParams.current) {
      lastUrlParams.current = current
      setSearch(searchParams.get('buscar') || '')
      setCategory(resolveCategorySlug(searchParams.get('categoria')))
    }
    // Enlaces antiguos (p. ej. ?categoria=aprendizaje-y-desarrollo) se pasan al slug actual
    const raw = (searchParams.get('categoria') || '').trim().toLowerCase()
    if (LEGACY_SLUG_ALIASES[raw]) {
      const next = new URLSearchParams(searchParams)
      next.set('categoria', LEGACY_SLUG_ALIASES[raw])
      setSearchParams(next, { replace: true })
    }
  }, [searchParams, setSearchParams])

  // Cambiar un filtro vuelve a la página 1 (como en V6), pero NO al montar: así no se pierde la página restaurada
  const filtersKey = JSON.stringify([search, category, ages, sort, minPrice, maxPrice])
  const lastFiltersKey = useRef(filtersKey)
  useEffect(() => {
    if (filtersKey === lastFiltersKey.current) return
    lastFiltersKey.current = filtersKey
    setPage(1)
  }, [filtersKey])

  // Foto del estado actual, para poder volver exactamente aquí desde el detalle de un producto
  useEffect(() => {
    saveCatalogSnapshot({ urlSearch: location.search, search, ages, sort, minPrice, maxPrice, page })
  }, [location.search, search, ages, sort, minPrice, maxPrice, page])

  const toggleAge = (age) =>
    setAges((prev) => (prev.includes(age) ? prev.filter((a) => a !== age) : [...prev, age]))

  // V5-7: misma función que usa el catálogo PDF («Catálogo con filtros actuales»)
  const currentFilters = { search, category, ages, promoOnly, minPrice, maxPrice, sort }
  const { user } = useAuth() // administrador autenticado
  const [pdfOpen, setPdfOpen] = useState(false)
  const filtered = useMemo(
    () => filterCatalog(products, { search, category, ages, promoOnly, minPrice, maxPrice, sort }, now),
    [products, search, category, ages, sort, minPrice, maxPrice, promoOnly, now]
  )

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  // Si la página guardada ya no existe (p. ej. se desactivaron productos), se muestra la última
  const currentPage = loading ? page : Math.min(page, totalPages)
  const paginated = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  // Al volver, se lleva la vista al producto que se había abierto (y recibe el foco del teclado)
  const focusDone = useRef(!restored)
  useEffect(() => {
    if (focusDone.current || loading) return
    focusDone.current = true
    const id = location.state?.focusProduct || readOpenedProduct()
    if (!id) return
    requestAnimationFrame(() => {
      const link = document.getElementById(`product-card-${id}-name`)
      if (!link) return
      link.closest('article')?.scrollIntoView({ block: 'center' })
      link.focus({ preventScroll: true })
    })
  }, [loading, paginated, location.state])
  const activeFilterCount = ages.length + (category ? 1 : 0) + (promoOnly ? 1 : 0)

  const ageCounts = (age) => products.filter((p) => (p.age_groups || []).includes(age)).length

  const updateCategory = (slug) => {
    setCategory(slug)
    const next = new URLSearchParams(searchParams)
    if (slug) next.set('categoria', slug)
    else next.delete('categoria')
    setSearchParams(next)
  }

  const setPromoOnly = (on) => {
    const next = new URLSearchParams(searchParams)
    if (on) next.set('filtro', PROMO_FILTER)
    else next.delete('filtro')
    setSearchParams(next)
  }
  const promoCount = products.filter((p) => getPricing(p, now).kind !== 'regular').length

  const clearFilters = () => {
    setAges([])
    setCategory('')
    setMinPrice('')
    setMaxPrice('')
    // Un solo cambio de URL: dos setSearchParams seguidos se pisarían entre sí
    const next = new URLSearchParams(searchParams)
    next.delete('categoria')
    next.delete('filtro')
    setSearchParams(next)
  }

  const currentCategory = categories.find((c) => categorySlug(c) === category)
  // Descripción de los filtros activos para el PDF «con filtros actuales»
  const SORT_LABEL = { 'precio-asc': 'precio de menor a mayor', 'precio-desc': 'precio de mayor a menor' }
  const filtersSummary = [
    search && `Búsqueda: «${search}»`,
    category && `Categoría: ${currentCategory?.name || category}`,
    ages.length && `Edad: ${ages.join(', ')}`,
    promoOnly && 'Solo promociones y ofertas',
    (minPrice || maxPrice) && `Precio: ${minPrice ? `desde Bs ${minPrice}` : ''}${minPrice && maxPrice ? ' ' : ''}${maxPrice ? `hasta Bs ${maxPrice}` : ''}`,
    SORT_LABEL[sort] && `Orden: ${SORT_LABEL[sort]}`,
  ]
    .filter(Boolean)
    .join(' · ')
  const currentCategoryName = currentCategory?.name
  const heroPageKey = storePageKey({ category, promoOnly })
  const breadcrumb = (
    <nav aria-label="Ruta de navegación" data-testid="store-breadcrumb" className="mx-auto w-full max-w-[1440px] px-4 pt-4 text-xs text-ink/55 flex items-center gap-1.5 sm:px-6 lg:px-8">
      <Link to="/" className="hover:text-coral-700 hover:underline">Inicio</Link>
      <ChevronRight size={12} aria-hidden="true" />
      <span className="text-ink/70 font-semibold" aria-current="page">
        {currentCategoryName || 'Tienda'}
      </span>
    </nav>
  )
  // Enlace a una categoría inexistente o inactiva: no se muestra como si estuviera vacía
  const categoryUnavailable = Boolean(category) && !categoriesLoading && !currentCategory

  const FiltersPanel = (
    <>
      <FilterSection title="Grupo etario">
        {AGE_GROUPS.map((age) => (
          <Checkbox key={age} label={age} checked={ages.includes(age)} onChange={() => toggleAge(age)} count={ageCounts(age)} />
        ))}
      </FilterSection>

      <FilterSection title="Ofertas">
        <Checkbox
          label="Promociones y Ofertas"
          checked={promoOnly}
          onChange={() => setPromoOnly(!promoOnly)}
          count={promoCount}
        />
      </FilterSection>

      <FilterSection title="Categoría">
        {/* V5-8: la categoría seleccionada en naranja (texto oscuro: contraste AA 5,7:1) */}
        <button
          onClick={() => updateCategory('')}
          aria-pressed={!category}
          className={`text-left text-sm rounded-full px-3 py-1.5 transition ${!category ? CATEGORY_ACTIVE : CATEGORY_IDLE}`}
        >
          Todas
        </button>
        {categories.map((c) => {
          const slug = categorySlug(c)
          return (
            <button
              key={c.id}
              onClick={() => updateCategory(slug)}
              aria-pressed={category === slug}
              className={`text-left text-sm rounded-full px-3 py-1.5 transition ${category === slug ? CATEGORY_ACTIVE : CATEGORY_IDLE}`}
            >
              {c.name}
            </button>
          )
        })}
      </FilterSection>

      <FilterSection title="Precio (Bs)" defaultOpen={false}>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min="0"
            value={minPrice}
            onChange={(e) => setMinPrice(e.target.value)}
            placeholder="Mín"
            className="input-field text-sm py-1.5 w-full"
          />
          <span className="text-ink/30">–</span>
          <input
            type="number"
            min="0"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder="Máx"
            className="input-field text-sm py-1.5 w-full"
          />
        </div>
      </FilterSection>
    </>
  )

  return (
    <div>
      {/* V5-8: con un Hero de CATEGORÍA publicado, el breadcrumb (redundante entre la cabecera y el Hero)
          se oculta: PageHero lo muestra solo como respaldo cuando esa categoría no tiene Hero.
          En /tienda y en Promociones y Ofertas el breadcrumb se mantiene como antes. */}
      {category ? (
        <PageHero
          pageKey={heroPageKey}
          label={`Hero: ${currentCategoryName || 'Promociones y Ofertas'}`}
          fallback={breadcrumb}
          loadingPlaceholder={breadcrumb}
        />
      ) : (
        <>
          {breadcrumb}
          {/* Hero de Promociones y Ofertas; sin Hero publicado no se muestra nada */}
          <PageHero pageKey={heroPageKey} label={`Hero: ${currentCategoryName || 'Promociones y Ofertas'}`} />
        </>
      )}

      {/* V6-4: panel izquierdo (título, búsqueda y filtros) y panel derecho (cantidad, orden, PDF y cuadrícula) */}
      {/* Más ancho que container-page (max-w-6xl) para dar espacio a cuatro tarjetas junto al panel de filtros */}
      <div className="mx-auto w-full max-w-[1440px] px-4 pb-16 pt-2 sm:px-6 lg:px-8">
        <div className="grid items-start gap-x-8 gap-y-4 lg:grid-cols-[250px_minmax(0,1fr)]">
          <div className="lg:col-start-1 lg:row-start-1">
            <h1 className="font-display font-bold text-3xl sm:text-4xl text-navy-500">
              {currentCategoryName || 'Tienda'}
            </h1>
            <p className="text-ink/60 mt-2 max-w-2xl text-sm">
              Explora nuestro catálogo completo de juguetes, libros, material escolar y
              actividades de aprendizaje, filtrado por edad y categoría.
            </p>
          </div>

          <aside aria-label="Filtros" className="hidden lg:block lg:col-start-1 lg:row-start-2">
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-display font-bold text-sm uppercase tracking-wide text-navy-500">Filtrar por</h2>
              {activeFilterCount > 0 && (
                <button onClick={clearFilters} className="text-xs font-semibold flex items-center gap-1 text-coral-700">
                  <X size={12} aria-hidden="true" /> Limpiar
                </button>
              )}
            </div>

            <div className="relative mb-2">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar…"
                aria-label="Buscar en la tienda"
                className="input-field pl-9 text-sm"
              />
              <Search size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
            </div>

            {FiltersPanel}
          </aside>

          <div className="min-w-0 lg:col-start-2 lg:row-start-1 lg:row-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5 border-b border-ink/10 pb-4">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setMobileFiltersOpen(true)}
                  className="lg:hidden btn-secondary !px-4 !py-2 text-sm"
                >
                  <SlidersHorizontal size={15} aria-hidden="true" /> Filtrar {activeFilterCount > 0 && `(${activeFilterCount})`}
                </button>
                <p className="text-sm font-semibold text-ink/60" aria-live="polite" data-testid="store-count">{filtered.length} productos</p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {user && (
                  <button type="button" onClick={() => setPdfOpen(true)} className="btn-secondary !px-3 !py-1.5 text-sm" title="Solo administradores">
                    <FileDown size={15} aria-hidden="true" /> Catálogo PDF
                  </button>
                )}
                <select value={sort} onChange={(e) => setSort(e.target.value)} className="input-field text-sm !py-2 !w-auto !rounded-xl shadow-sm" aria-label="Ordenar">
                  <option value="recientes">Más recientes</option>
                  <option value="precio-asc">Precio: menor a mayor</option>
                  <option value="precio-desc">Precio: mayor a menor</option>
                </select>
              </div>
            </div>
            {user && pdfOpen && (
              <Suspense fallback={null}>
                <CatalogPdfDialog filters={currentFilters} filtersSummary={filtersSummary} onClose={() => setPdfOpen(false)} />
              </Suspense>
            )}

            {ages.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-5">
                {ages.map((age) => (
                  <button
                    type="button"
                    key={age}
                    onClick={() => toggleAge(age)}
                    aria-label={`Quitar el filtro ${age}`}
                    className="flex items-center gap-1.5 text-xs font-bold rounded-full px-3 py-1.5 cursor-pointer bg-sky-100 text-sky-700"
                  >
                    {age} <X size={11} aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}

            {categoryUnavailable ? (
              <EmptyState
                title="Esta categoría no está disponible"
                description="Puedes ver todos los productos de la tienda."
                action={
                  <button onClick={() => updateCategory('')} className="btn-primary mt-2">
                    Ver toda la tienda
                  </button>
                }
              />
            ) : loading ? (
              <Spinner />
            ) : (
              <>
                {/* V6-4: numeración según el orden de presentación (continúa en cada página) */}
                <ProductGrid products={paginated} startIndex={(currentPage - 1) * PAGE_SIZE + 1} />

                {totalPages > 1 && (
                  <nav aria-label="Paginación" className="flex flex-wrap items-center justify-center gap-2 mt-10">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                      <button
                        key={p}
                        onClick={() => setPage(p)}
                        aria-label={`Página ${p}`}
                        aria-current={p === currentPage ? 'page' : undefined}
                        className={`h-10 w-10 rounded-full font-bold text-sm transition ${
                          p === currentPage ? 'bg-navy-500 text-white shadow-sm' : 'bg-white text-ink/70 shadow-sm hover:text-navy-500'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </nav>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {mobileFiltersOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setMobileFiltersOpen(false)} />
          <div className="absolute right-0 top-0 bottom-0 w-80 max-w-[85vw] bg-white p-5 overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display font-bold">Filtrar por</h2>
              <button onClick={() => setMobileFiltersOpen(false)}><X size={20} /></button>
            </div>
            {FiltersPanel}
            <button
              onClick={() => setMobileFiltersOpen(false)}
              className="btn-primary w-full mt-4"
            >
              Ver {filtered.length} resultados
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
