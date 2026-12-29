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
import { describeAgeFilter, normalizeAgeFilter } from '../lib/ageGroups.js'
import AgeFilter from '../components/Product/AgeFilter.jsx'
import ProductGrid from '../components/Product/ProductGrid.jsx'
import Spinner from '../components/UI/Spinner.jsx'
import Pagination, { PageSizeSelect } from '../components/UI/Pagination.jsx'
import { STORE_PAGE_SIZES, STORE_DEFAULT_PAGE_SIZE, clampPage, pageKeepingFirst, readPageSizePref, savePageSizePref, totalPagesFor, validPageSize } from '../lib/pagination.js'
import EmptyState from '../components/UI/EmptyState.jsx'
import { getPricing } from '../lib/pricing.js'
import { useNow } from '../hooks/useNow.js'
import PageHero from '../components/Hero/PageHero.jsx'
import { storePageKey } from '../lib/heroPages.js'
import { categorySlug, resolveCategorySlug, LEGACY_SLUG_ALIASES } from '../lib/categories.js'

// V7 · FASE 2: cantidad por página elegible (8 predeterminado, 12, 16, 24); se recuerda entre visitas
const PAGE_SIZE_PREF_KEY = 'tesoros-store-page-size'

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
  // V7 · FASE 1: filtro de edad (edad mínima o rango, en años)
  const [age, setAge] = useState(restored ? restored.age : null)
  const [sort, setSort] = useState(restored ? restored.sort : 'recientes')
  const [minPrice, setMinPrice] = useState(restored ? restored.minPrice : '')
  const [maxPrice, setMaxPrice] = useState(restored ? restored.maxPrice : '')
  const [page, setPage] = useState(restored ? restored.page : 1)
  const [pageSize, setPageSize] = useState(() =>
    restored?.pageSize ? validPageSize(restored.pageSize, STORE_PAGE_SIZES, STORE_DEFAULT_PAGE_SIZE) : readPageSizePref(PAGE_SIZE_PREF_KEY, STORE_PAGE_SIZES, STORE_DEFAULT_PAGE_SIZE)
  )
  const gridTopRef = useRef(null)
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
  const filtersKey = JSON.stringify([search, category, normalizeAgeFilter(age), sort, minPrice, maxPrice])
  const lastFiltersKey = useRef(filtersKey)
  useEffect(() => {
    if (filtersKey === lastFiltersKey.current) return
    lastFiltersKey.current = filtersKey
    setPage(1)
  }, [filtersKey])

  // Foto del estado actual, para poder volver exactamente aquí desde el detalle de un producto
  useEffect(() => {
    saveCatalogSnapshot({ urlSearch: location.search, search, age, sort, minPrice, maxPrice, page, pageSize })
  }, [location.search, search, age, sort, minPrice, maxPrice, page, pageSize])

  // V5-7: misma función que usa el catálogo PDF («Catálogo con filtros actuales»)
  const currentFilters = { search, category, age, promoOnly, minPrice, maxPrice, sort }
  const { user } = useAuth() // administrador autenticado
  const [pdfOpen, setPdfOpen] = useState(false)
  const filtered = useMemo(
    () => filterCatalog(products, { search, category, age, promoOnly, minPrice, maxPrice, sort }, now),
    [products, search, category, age, sort, minPrice, maxPrice, promoOnly, now]
  )

  // V7 · FASE 2: primero los filtros (filterCatalog) y después la paginación
  const totalPages = totalPagesFor(filtered.length, pageSize)
  // Si la página guardada ya no existe (p. ej. se desactivaron productos), se muestra la última
  const currentPage = loading ? page : clampPage(page, totalPages)
  const paginated = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  // Cambiar de página con los controles: sube suavemente al inicio de la cuadrícula
  // (no interfiere con la restauración al volver del detalle, que usa su propio desplazamiento al producto)
  const goToPage = (p) => {
    setPage(p)
    requestAnimationFrame(() => {
      const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      gridTopRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    })
  }
  // Cambiar la cantidad por página mantiene a la vista el primer producto que se estaba viendo
  const changePageSize = (size) => {
    const next = validPageSize(size, STORE_PAGE_SIZES, STORE_DEFAULT_PAGE_SIZE)
    setPage(pageKeepingFirst(currentPage, pageSize, next))
    setPageSize(next)
    savePageSizePref(PAGE_SIZE_PREF_KEY, next)
  }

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
  const ageActive = normalizeAgeFilter(age)
  const ageLabel = describeAgeFilter(age)
  const activeFilterCount = (ageActive ? 1 : 0) + (category ? 1 : 0) + (promoOnly ? 1 : 0)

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
    setAge(null)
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
    ageActive && `Edad: ${ageLabel}`,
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

  // Campo «Buscar…» de «Filtrar por» (lo usan el panel de escritorio y el de celular)
  const SearchField = (
    <div className="relative mb-2">
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Buscar…"
        aria-label="Buscar en la tienda"
        className="input-field pl-9 text-sm"
        data-testid="store-search"
      />
      <Search size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
    </div>
  )

  const FiltersPanel = (
    <>
      <FilterSection title="Edad">
        <AgeFilter value={age} onChange={setAge} products={products} />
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
        <div className="grid items-start gap-x-8 gap-y-4 lg:grid-cols-[250px_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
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

            {SearchField}

            {FiltersPanel}
          </aside>

          <div ref={gridTopRef} className="min-w-0 scroll-mt-24 lg:col-start-2 lg:row-start-1 lg:row-span-2">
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
                {/* V7 · FASE 2: productos por página, junto al orden (escritorio, tablet y celular) */}
                <PageSizeSelect value={pageSize} sizes={STORE_PAGE_SIZES} onChange={changePageSize} testId="store-page-size" />
              </div>
            </div>
            {user && pdfOpen && (
              <Suspense fallback={null}>
                <CatalogPdfDialog filters={currentFilters} filtersSummary={filtersSummary} onClose={() => setPdfOpen(false)} />
              </Suspense>
            )}

            {ageActive && (
              <div className="flex flex-wrap gap-2 mb-5">
                <button
                  type="button"
                  onClick={() => setAge(null)}
                  aria-label={`Quitar el filtro de edad: ${ageLabel}`}
                  data-testid="age-filter-chip"
                  className="flex items-center gap-1.5 text-xs font-bold rounded-full px-3 py-1.5 cursor-pointer bg-sky-100 text-sky-700"
                >
                  Edad: {ageLabel} <X size={11} aria-hidden="true" />
                </button>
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
                <ProductGrid products={paginated} startIndex={(currentPage - 1) * pageSize + 1} />

                {/* V7 · FASE 2: paginación responsiva (escritorio, tablet y celular) */}
                <Pagination
                  total={filtered.length}
                  page={currentPage}
                  pageSize={pageSize}
                  onPageChange={goToPage}
                  testId="store-pagination"
                />
              </>
            )}
          </div>
        </div>
      </div>

      {mobileFiltersOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-labelledby="store-filters-title">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setMobileFiltersOpen(false)} />
          {/* V7 · FASE 2 (F2c): en el celular ocupa todo el ancho y el contenido va centrado; en tablet, panel lateral */}
          <div className="absolute inset-y-0 right-0 w-full overflow-y-auto bg-white p-5 sm:w-96 sm:max-w-[85vw]" data-testid="store-filters-drawer">
            <div className="mx-auto w-full max-w-md">
              <div className="mb-4 flex items-center justify-between">
                <h2 id="store-filters-title" className="font-display font-bold">Filtrar por</h2>
                <div className="flex items-center gap-3">
                  {activeFilterCount > 0 && (
                    <button onClick={clearFilters} className="flex items-center gap-1 text-xs font-semibold text-coral-700">
                      <X size={12} aria-hidden="true" /> Limpiar
                    </button>
                  )}
                  <button onClick={() => setMobileFiltersOpen(false)} aria-label="Cerrar filtros"><X size={20} /></button>
                </div>
              </div>
              {SearchField}
              {FiltersPanel}
              <button
                onClick={() => setMobileFiltersOpen(false)}
                className="btn-primary w-full mt-4"
              >
                Ver {filtered.length} resultados
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
