import React from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useProducts, useCategories } from '../hooks/useProducts.js'
import ProductGrid from '../components/Product/ProductGrid.jsx'
import Spinner from '../components/UI/Spinner.jsx'
import HomeBanner from '../components/Home/HomeBanner.jsx'
import CategoryImage from '../components/UI/CategoryImage.jsx'
import PageHero from '../components/Hero/PageHero.jsx'
import { categorySlug } from '../lib/categories.js'

function DefaultHero() {
  return (
    <section className="relative overflow-hidden">
        <div className="absolute -top-24 -right-24 h-72 w-72 rounded-blob bg-sun-300/50 blur-2xl" />
        <div className="absolute -bottom-16 -left-16 h-56 w-56 rounded-blob bg-mint-300/40 blur-2xl" />
        <div className="container-page relative py-14 sm:py-20 grid md:grid-cols-2 gap-10 items-center">
          <div>
            <span className="inline-block rounded-full bg-mint-100 text-mint-600 font-bold text-xs px-3 py-1 mb-4">
              Nueva colección de temporada
            </span>
            <h1 className="font-display font-bold text-4xl sm:text-5xl leading-[1.05] text-ink">
              Un universo de juego y aprendizaje para cada niño
            </h1>
            <p className="mt-4 text-ink/60 text-lg max-w-md">
              Juguetes, libros, material escolar y actividades de aprendizaje pensados para
              acompañar cada etapa de su crecimiento.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/tienda" className="btn-primary">
                Explorar tienda <ArrowRight size={17} />
              </Link>
              <Link to="/tienda?categoria=juguetes" className="btn-secondary">
                Ver juguetes
              </Link>
            </div>
          </div>
          <div className="relative">
            <div className="aspect-square rounded-blob bg-gradient-to-br from-coral-300 via-sun-300 to-mint-300 rotate-3" />
            <div className="absolute inset-6 rounded-blob bg-cream rotate-2 flex items-center justify-center">
              <span className="font-display font-bold text-2xl text-center text-ink/70 px-8">
                Tesoros Infantiles
              </span>
            </div>
          </div>
        </div>
      </section>
  )
}

export default function Home() {
  const { products, loading } = useProducts()
  const { categories, loading: categoriesLoading } = useCategories()

  const featured = products.slice(0, 8)

  return (
    <div>
      {/* Hero de Inicio: el publicado desde Editor Hero; si no hay ninguno, el Hero de siempre */}
      <PageHero
        pageKey="inicio"
        label="Hero de inicio"
        srHeading="Tesoros Infantiles"
        fallback={<DefaultHero />}
        loadingPlaceholder={<div className="min-h-[20rem] sm:min-h-[26rem]" aria-hidden="true" />}
      />

      {/* Categorías: solo las activas (ver useCategories). Sin categorías no se muestra la sección. */}
      {(categoriesLoading || categories.length > 0) && (
        <section className="container-page py-10" aria-labelledby="home-categorias">
          <h2 id="home-categorias" className="font-display font-bold text-2xl mb-6">
            Categorías
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {categoriesLoading && categories.length === 0
              ? Array.from({ length: 4 }, (_, i) => (
                  <div key={i} className="card overflow-hidden animate-pulse" aria-hidden="true">
                    <div className="aspect-[4/3] bg-sun-100" />
                    <div className="h-4 m-4 rounded bg-ink/10" />
                  </div>
                ))
              : categories.map((cat) => (
                  <Link
                    key={cat.id}
                    to={`/tienda?categoria=${categorySlug(cat)}`}
                    className="group card overflow-hidden flex flex-col text-center hover:-translate-y-1 transition"
                  >
                    <div className="aspect-[4/3] bg-sun-50 overflow-hidden">
                      <CategoryImage
                        category={cat}
                        className="transition duration-300 group-hover:scale-105"
                      />
                    </div>
                    <span className="font-display font-semibold text-sm sm:text-base px-3 py-3 sm:py-4">
                      {cat.name}
                    </span>
                  </Link>
                ))}
          </div>
        </section>
      )}

      {/* Banner promocional: administrable; se oculta solo si no hay slides válidos */}
      <HomeBanner />

      {/* Destacados */}
      <section className="container-page py-14">
        <div className="flex items-center justify-between mb-6">
          <h2 className="font-display font-bold text-2xl">Productos destacados</h2>
          <Link to="/tienda" className="text-coral-600 font-semibold text-sm flex items-center gap-1">
            Ver todo <ArrowRight size={15} />
          </Link>
        </div>
        {loading ? <Spinner /> : <ProductGrid products={featured} wide />}
      </section>
    </div>
  )
}
