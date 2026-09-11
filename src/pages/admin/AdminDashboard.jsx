import React, { useEffect, useState } from 'react'
import { Package, FolderTree, ClipboardList } from 'lucide-react'
import { supabase } from '../../lib/supabase.js'

export default function AdminDashboard() {
  const [counts, setCounts] = useState({ products: 0, categories: 0, orders: 0 })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function loadCounts() {
      const [products, categories, orders] = await Promise.all([
        supabase.from('products').select('id', { count: 'exact', head: true }),
        supabase.from('categories').select('id', { count: 'exact', head: true }),
        supabase.from('orders').select('id', { count: 'exact', head: true }),
      ])
      setCounts({
        products: products.count || 0,
        categories: categories.count || 0,
        orders: orders.count || 0,
      })
      setLoading(false)
    }
    loadCounts()
  }, [])

  const cards = [
    { label: 'Productos', value: counts.products, icon: Package, color: 'bg-coral-100 text-coral-600' },
    { label: 'Categorías', value: counts.categories, icon: FolderTree, color: 'bg-sky-100 text-sky-600' },
    { label: 'Pedidos registrados', value: counts.orders, icon: ClipboardList, color: 'bg-mint-100 text-mint-600' },
  ]

  return (
    <div>
      <h1 className="font-display font-bold text-2xl mb-6">Dashboard</h1>
      <div className="grid sm:grid-cols-3 gap-5">
        {cards.map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="card p-6 flex items-center gap-4">
            <span className={`h-12 w-12 rounded-2xl flex items-center justify-center ${color}`}>
              <Icon size={22} />
            </span>
            <div>
              <p className="text-sm text-ink/50">{label}</p>
              <p className="font-display font-bold text-2xl">{loading ? '—' : value}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
