import React, { useEffect, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { supabase } from '../../lib/supabase.js'
import { formatBs } from '../../lib/whatsapp.js'
import Spinner from '../../components/UI/Spinner.jsx'

export default function AdminOrders() {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [openId, setOpenId] = useState(null)

  useEffect(() => {
    supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (!error) setOrders(data || [])
        setLoading(false)
      })
  }, [])

  if (loading) return <Spinner />

  return (
    <div>
      <h1 className="font-display font-bold text-2xl mb-2">Pedidos</h1>
      <p className="text-ink/50 text-sm mb-6">
        Respaldo automático de los pedidos enviados por WhatsApp. Solo lectura.
      </p>

      {!orders.length ? (
        <div className="card p-10 text-center text-ink/40">Aún no hay pedidos registrados.</div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const open = openId === order.id
            return (
              <div key={order.id} className="card overflow-hidden">
                <button
                  onClick={() => setOpenId(open ? null : order.id)}
                  className="w-full flex items-center justify-between p-4 text-left"
                >
                  <div>
                    <p className="font-display font-semibold">{order.customer_name}</p>
                    <p className="text-xs text-ink/50">
                      {new Date(order.created_at).toLocaleString('es-BO')} · {order.city}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-display font-bold text-coral-600">{formatBs(order.total)}</span>
                    {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </div>
                </button>

                {open && (
                  <div className="border-t border-ink/5 p-4 grid sm:grid-cols-2 gap-6 text-sm">
                    <div className="space-y-1">
                      <p><span className="text-ink/50">Teléfono:</span> {order.phone}</p>
                      <p><span className="text-ink/50">Dirección:</span> {order.address}</p>
                      <p><span className="text-ink/50">Ciudad:</span> {order.city}</p>
                      <p><span className="text-ink/50">Entrega:</span> {order.delivery_method}</p>
                      {order.notes && <p><span className="text-ink/50">Notas:</span> {order.notes}</p>}
                    </div>
                    <div>
                      <p className="text-ink/50 mb-2">Productos</p>
                      <ul className="space-y-1">
                        {(order.items || []).map((item, idx) => (
                          <li key={idx} className="flex justify-between">
                            <span>{item.name}{item.variant ? ` (${item.variant})` : ''} x{item.quantity}</span>
                            <span className="font-semibold">{formatBs(item.subtotal)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
