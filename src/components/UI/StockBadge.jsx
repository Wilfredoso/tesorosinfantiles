import React from 'react'
import { PackageCheck, PackageX } from 'lucide-react'
import { useStoreSettings } from '../../context/StoreSettingsContext.jsx'
import { isLowStock } from '../../lib/stock.js'

export default function StockBadge({ stock }) {
  // V7-1: «¡Últimas N!» usa el mismo umbral que el Dashboard (store_settings.low_stock_max, 1 a N)
  const { settings } = useStoreSettings()

  if (stock <= 0) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold rounded-full px-2 py-1 bg-ink/5 text-ink/45">
        <PackageX size={12} /> Sin stock
      </span>
    )
  }

  const low = isLowStock(stock, settings.low_stock_max)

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
