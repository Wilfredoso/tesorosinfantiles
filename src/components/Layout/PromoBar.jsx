import React from 'react'
import { Truck } from 'lucide-react'

export default function PromoBar() {
  return (
    <div className="bg-mint-500 text-white text-center text-xs font-semibold py-2 flex items-center justify-center gap-2">
      <Truck size={13} /> Envío gratis en pedidos desde Bs 350
    </div>
  )
}
