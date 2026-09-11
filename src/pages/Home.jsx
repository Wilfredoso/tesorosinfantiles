import React from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, BookOpen, Blocks, Backpack, Brain } from 'lucide-react'
import { useProducts, useCategories } from '../hooks/useProducts.js'
import ProductGrid from '../components/Product/ProductGrid.jsx'
import Spinner from '../components/UI/Spinner.jsx'

const categoryIcons = {
  juguetes: Blocks,
  libros: BookOpen,
  'material escolar': Backpack,
  'aprendizaje y desarrollo': Brain,
}

const categoryFallback = [
  { name: 'Juguetes', slug: 'juguetes' },
  { name: 'Libros', slug: 'libros' },
  { name: 'Material escolar', slug: 'material-escolar' },
  { name: 'Aprendizaje y desarrollo', slug: 'aprendizaje-y-desarrollo' },
]

export default function Home() {
  const { products, loading } = useProducts()
  const { categories } = useCategories()

  const featured = products.slice(0, 8)
  const displayCategories = categories.length ? categories : categoryFallback

  return (
    <div>
      {/* Hero */}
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

      {/* Categorías */}
      <section className="container-page py-10">
        <h2 className="font-display font-bold text-2xl mb-6">Categorías</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {displayCategories.map((cat) => {
            const slug = cat.slug || cat.name.toLowerCase().replace(/\s+/g, '-')
            const Icon = categoryIcons[cat.name.toLowerCase()] || Blocks
            return (
              <Link
                key={cat.id || cat.name}
                to={`/tienda?categoria=${slug}`}
                className="card flex flex-col items-center justify-center gap-3 py-8 px-4 text-center hover:-translate-y-1 transition"
              >
                <span className="h-12 w-12 rounded-full bg-coral-100 text-coral-600 flex items-center justify-center">
                  <Icon size={22} />
                </span>
                <span className="font-display font-semibold text-sm">{cat.name}</span>
              </Link>
            )
          })}
        </div>
      </section>

      {/* Banner promocional */}
      <section className="container-page py-4">
        <div className="rounded-3xl bg-sky-500 text-white px-6 sm:px-10 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <p className="font-display font-bold text-xl sm:text-2xl">
              Envíos a domicilio en toda la ciudad
            </p>
            <p className="text-sky-50/90 text-sm mt-1">
              Coordina tu pedido directamente por WhatsApp, sin complicaciones.
            </p>
          </div>
          <Link to="/tienda" className="btn-primary !bg-white !text-sky-600 hover:!bg-sky-50">
            Comprar ahora
          </Link>
        </div>
      </section>

      {/* Destacados */}
      <section className="container-page py-14">
        <div className="flex items-center justify-between mb-6">
          <h2 className="font-display font-bold text-2xl">Productos destacados</h2>
          <Link to="/tienda" className="text-coral-600 font-semibold text-sm flex items-center gap-1">
            Ver todo <ArrowRight size={15} />
          </Link>
        </div>
        {loading ? <Spinner /> : <ProductGrid products={featured} />}
      </section>
    </div>
  )
}
