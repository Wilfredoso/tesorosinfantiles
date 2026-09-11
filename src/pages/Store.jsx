import React, { useMemo, useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { SlidersHorizontal, Search, X, ChevronRight, ChevronDown } from 'lucide-react'
import { useProducts, useCategories } from '../hooks/useProducts.js'
import { AGE_GROUPS } from '../lib/ageGroups.js'
import ProductGrid from '../components/Product/ProductGrid.jsx'
import Spinner from '../components/UI/Spinner.jsx'

const PAGE_SIZE = 8

function FilterSection({ title, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="border-b border-ink/10 py-4">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between text-sm font-bold text-ink/80"
      >
        {title}
        <ChevronDown size={15} className={`transition ${open ? 'rotate-180' : ''}`} />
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

export default function Store() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { products, loading } = useProducts()
  const { categories } = useCategories()

  const [search, setSearch] = useState(searchParams.get('buscar') || '')
  const [category, setCategory] = useState(searchParams.get('categoria') || '')
  const [ages, setAges] = useState([])
  const [sort, setSort] = useState('recientes')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [page, setPage] = useState(1)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  useEffect(() => {
    setSearch(searchParams.get('buscar') || '')
    setCategory(searchParams.get('categoria') || '')
  }, [searchParams])

  useEffect(() => setPage(1), [search, category, ages, sort, minPrice, maxPrice])

  const toggleAge = (age) =>
    setAges((prev) => (prev.includes(age) ? prev.filter((a) => a !== age) : [...prev, age]))

  const filtered = useMemo(() => {
    let list = [...products]

    if (search) {
      const q = search.toLowerCase()
      list = list.filter((p) => p.name.toLowerCase().includes(q))
    }
    if (category) {
      list = list.filter((p) => {
        const slug = p.category?.name?.toLowerCase().replace(/\s+/g, '-')
        return slug === category
      })
    }
    if (ages.length) {
      list = list.filter((p) => (p.age_groups || []).some((a) => ages.includes(a)))
    }
    if (minPrice) list = list.filter((p) => p.price >= Number(minPrice))
    if (maxPrice) list = list.filter((p) => p.price <= Number(maxPrice))

    if (sort === 'precio-asc') list.sort((a, b) => a.price - b.price)
    if (sort === 'precio-desc') list.sort((a, b) => b.price - a.price)

    return list
  }, [products, search, category, ages, sort, minPrice, maxPrice])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const activeFilterCount = ages.length + (category ? 1 : 0)

  const ageCounts = (age) => products.filter((p) => (p.age_groups || []).includes(age)).length

  const updateCategory = (slug) => {
    setCategory(slug)
    const next = new URLSearchParams(searchParams)
    if (slug) next.set('categoria', slug)
    else next.delete('categoria')
    setSearchParams(next)
  }

  const clearFilters = () => {
    setAges([])
    updateCategory('')
    setMinPrice('')
    setMaxPrice('')
  }

  const currentCategoryName = categories.find(
    (c) => c.name.toLowerCase().replace(/\s+/g, '-') === category
  )?.name

  const FiltersPanel = (
    <>
      <FilterSection title="Grupo etario">
        {AGE_GROUPS.map((age) => (
          <Checkbox key={age} label={age} checked={ages.includes(age)} onChange={() => toggleAge(age)} count={ageCounts(age)} />
        ))}
      </FilterSection>

      <FilterSection title="Categoría">
        <button
          onClick={() => updateCategory('')}
          className={`text-left text-sm rounded-full px-3 py-1.5 transition ${
            !category ? 'bg-navy-500 text-white' : 'hover:bg-ink/5'
          }`}
        >
          Todas
        </button>
        {categories.map((c) => {
          const slug = c.name.toLowerCase().replace(/\s+/g, '-')
          return (
            <button
              key={c.id}
              onClick={() => updateCategory(slug)}
              className={`text-left text-sm rounded-full px-3 py-1.5 transition ${
                category === slug ? 'bg-navy-500 text-white' : 'hover:bg-ink/5'
              }`}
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
      {/* Breadcrumb */}
      <div className="container-page pt-4 text-xs text-ink/45 flex items-center gap-1.5">
        <span>Inicio</span>
        <ChevronRight size={12} />
        <span className="text-ink/70 font-semibold">
          {currentCategoryName || 'Tienda'}
        </span>
      </div>

      <div className="container-page pt-2 pb-6">
        <h1 className="font-display font-bold text-3xl sm:text-4xl text-navy-500">
          {currentCategoryName || 'Tienda'}
        </h1>
        <p className="text-ink/50 mt-2 max-w-2xl text-sm">
          Explora nuestro catálogo completo de juguetes, libros, material escolar y
          actividades de aprendizaje, filtrado por edad y categoría.
        </p>
      </div>

      <div className="container-page pb-16">
        <div className="grid lg:grid-cols-[240px_1fr] gap-8">
          <aside className="hidden lg:block">
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-display font-bold text-sm uppercase tracking-wide">Filtrar por</h2>
              {activeFilterCount > 0 && (
                <button onClick={clearFilters} className="text-xs font-semibold flex items-center gap-1 text-coral-600">
                  <X size={12} /> Limpiar
                </button>
              )}
            </div>

            <div className="relative mb-4">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar…"
                className="input-field pl-9 text-sm"
              />
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
            </div>

            {FiltersPanel}
          </aside>

          <button
            onClick={() => setMobileFiltersOpen(true)}
            className="lg:hidden btn-secondary w-fit mb-2"
          >
            <SlidersHorizontal size={15} /> Filtrar {activeFilterCount > 0 && `(${activeFilterCount})`}
          </button>

          <div>
            <div className="flex items-center justify-between mb-5 border-b border-ink/10 pb-4">
              <p className="text-sm text-ink/50">{filtered.length} productos</p>
              <select value={sort} onChange={(e) => setSort(e.target.value)} className="input-field text-sm py-1.5 !w-auto">
                <option value="recientes">Más recientes</option>
                <option value="precio-asc">Precio: menor a mayor</option>
                <option value="precio-desc">Precio: mayor a menor</option>
              </select>
            </div>

            {ages.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-5">
                {ages.map((age) => (
                  <span
                    key={age}
                    onClick={() => toggleAge(age)}
                    className="flex items-center gap-1.5 text-xs font-bold rounded-full px-3 py-1.5 cursor-pointer bg-sky-100 text-sky-700"
                  >
                    {age} <X size={11} />
                  </span>
                ))}
              </div>
            )}

            {loading ? (
              <Spinner />
            ) : (
              <>
                <ProductGrid products={paginated} />

                {totalPages > 1 && (
                  <div className="flex items-center justify-center gap-2 mt-10">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                      <button
                        key={p}
                        onClick={() => setPage(p)}
                        className={`h-9 w-9 rounded-full font-bold text-sm transition ${
                          p === page ? 'bg-navy-500 text-white' : 'hover:bg-ink/5 text-ink/60'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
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
