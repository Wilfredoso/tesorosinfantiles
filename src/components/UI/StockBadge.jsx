import React from 'react'
import { PackageCheck, PackageX } from 'lucide-react'

export default function StockBadge({ stock }) {
  if (stock <= 0) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold rounded-full px-2 py-1 bg-ink/5 text-ink/45">
        <PackageX size={12} /> Sin stock
      </span>
    )
  }

  const low = stock <= 5

  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-bold rounded-full px-2 py-1 ${
        low ? 'bg-coral-100 text-coral-700' : 'bg-mint-100 text-mint-600'
      }`}
    >
      <PackageCheck size={12} /> {low ? `¡Últimas ${stock}!` : `Stock: ${stock}`}
    </span>
  )
}
