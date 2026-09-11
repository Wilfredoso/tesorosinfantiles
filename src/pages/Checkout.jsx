import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Send } from 'lucide-react'
import { useCart } from '../context/CartContext.jsx'
import { supabase } from '../lib/supabase.js'
import { formatBs, orderMessage, buildWhatsappLink } from '../lib/whatsapp.js'
import { DELIVERY_METHODS, ADDRESS_TYPES } from '../lib/checkoutOptions.js'
import EmptyState from '../components/UI/EmptyState.jsx'
import ConditionBadge from '../components/UI/ConditionBadge.jsx'
import DeliveryMethodSelector from '../components/Checkout/DeliveryMethodSelector.jsx'
import AddressTypeSelector from '../components/Checkout/AddressTypeSelector.jsx'
import DeliveryMediumSelector from '../components/Checkout/DeliveryMediumSelector.jsx'
import PickupLocationSelect from '../components/Checkout/PickupLocationSelect.jsx'

// "Retiro en Tienda / Lugar Específico" es la opción por defecto
const initialForm = {
  deliveryMethod: DELIVERY_METHODS.PICKUP,
  name: '',
  phone: '',
  // rama "Envío a Domicilio / Departamento"
  addressType: null,
  deliveryMedium: null,
  deliveryAddress: '',
  carrierCompany: '',
  province: '',
  // rama "Retiro en Tienda / Lugar Específico"
  pickupLocation: '',
  pickupAddressToConfirm: '',
  notes: '',
}

export default function Checkout() {
  const { items, totalPrice, clearCart } = useCart()
  const [form, setForm] = useState(initialForm)
  const [submitting, setSubmitting] = useState(false)
  const navigate = useNavigate()

  if (!items.length) {
    return (
      <div className="container-page py-16">
        <EmptyState
          title="No hay productos en tu pedido"
          description="Agrega productos al carrito antes de continuar."
          action={
            <Link to="/tienda" className="btn-primary mt-2">
              Ir a la tienda
            </Link>
          }
        />
      </div>
    )
  }

  const setField = (name, value) => setForm((f) => ({ ...f, [name]: value }))
  const handleChange = (e) => setField(e.target.name, e.target.value)

  const validate = () => {
    if (!form.name || !form.phone) {
      toast.error('Completa nombre y teléfono')
      return false
    }
    if (form.deliveryMethod === DELIVERY_METHODS.DELIVERY) {
      if (!form.addressType) {
        toast.error('Selecciona el tipo de dirección de envío')
        return false
      }
      if (form.addressType === ADDRESS_TYPES.CERCADO) {
        if (!form.deliveryMedium || !form.deliveryAddress) {
          toast.error('Completa el medio de envío y la dirección de entrega')
          return false
        }
      }
      if (form.addressType === ADDRESS_TYPES.PROVINCIA) {
        if (!form.carrierCompany || !form.province) {
          toast.error('Completa la empresa de transporte y la provincia/departamento')
          return false
        }
      }
    } else {
      if (!form.pickupLocation) {
        toast.error('Selecciona el lugar de retiro')
        return false
      }
      if (form.pickupLocation === 'otro' && !form.pickupAddressToConfirm) {
        toast.error('Indica la dirección de entrega a confirmar')
        return false
      }
    }
    return true
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validate()) return

    setSubmitting(true)
    const orderItems = items.map((i) => ({
      name: i.name,
      variant: i.variant,
      condition: i.condition,
      quantity: i.quantity,
      price: i.price,
      subtotal: i.price * i.quantity,
    }))

    const isDelivery = form.deliveryMethod === DELIVERY_METHODS.DELIVERY

    // Dirección legible para mostrar en el panel admin (columna `address`),
    // manteniendo además los campos granulares nuevos para más detalle.
    const addressSummary = isDelivery
      ? form.addressType === ADDRESS_TYPES.CERCADO
        ? form.deliveryAddress
        : `${form.carrierCompany} — ${form.province}`
      : form.pickupLocation === 'otro'
        ? form.pickupAddressToConfirm
        : form.pickupLocation

    const { error } = await supabase.from('orders').insert({
      customer_name: form.name,
      phone: form.phone,
      address: addressSummary,
      city: isDelivery && form.addressType === ADDRESS_TYPES.PROVINCIA ? form.province : null,
      delivery_method: isDelivery ? 'Envío a domicilio' : 'Retiro en tienda',
      address_type: isDelivery ? form.addressType : null,
      delivery_medium: isDelivery && form.addressType === ADDRESS_TYPES.CERCADO ? form.deliveryMedium : null,
      carrier_company: isDelivery && form.addressType === ADDRESS_TYPES.PROVINCIA ? form.carrierCompany : null,
      pickup_location: !isDelivery ? form.pickupLocation : null,
      pickup_address_to_confirm:
        !isDelivery && form.pickupLocation === 'otro' ? form.pickupAddressToConfirm : null,
      notes: form.notes,
      items: orderItems,
      total: totalPrice,
    })

    setSubmitting(false)

    if (error) {
      console.error(error)
      toast.error('No se pudo guardar el pedido, pero puedes enviarlo por WhatsApp igualmente')
    }

    const link = buildWhatsappLink(orderMessage(form, items, totalPrice))
    window.open(link, '_blank', 'noopener,noreferrer')
    clearCart()
    navigate('/')
    toast.success('¡Pedido enviado! Te contactaremos por WhatsApp.')
  }

  return (
    <div className="container-page py-10">
      <h1 className="font-display font-bold text-3xl mb-8">Finalizar pedido</h1>

      <div className="grid md:grid-cols-[1fr_320px] gap-8">
        <form onSubmit={handleSubmit} className="card p-6 space-y-6">
          {/* Primer campo: Método de entrega, con "Retiro en Tienda" por defecto */}
          <DeliveryMethodSelector
            value={form.deliveryMethod}
            onChange={(v) => setField('deliveryMethod', v)}
          />

          <div className="h-px bg-ink/5" />

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-bold mb-1.5 block">Nombre Completo *</label>
              <input name="name" value={form.name} onChange={handleChange} className="input-field" required />
            </div>
            <div>
              <label className="text-sm font-bold mb-1.5 block">Teléfono *</label>
              <input name="phone" value={form.phone} onChange={handleChange} className="input-field" required />
            </div>
          </div>

          {/* ---------------- Envío a Domicilio / Departamento ---------------- */}
          {form.deliveryMethod === DELIVERY_METHODS.DELIVERY && (
            <div className="space-y-5">
              <AddressTypeSelector
                value={form.addressType}
                onChange={(v) => setField('addressType', v)}
              />

              {form.addressType === ADDRESS_TYPES.CERCADO && (
                <div className="space-y-5 pl-4 border-l-2 border-coral-100">
                  <DeliveryMediumSelector
                    value={form.deliveryMedium}
                    onChange={(v) => setField('deliveryMedium', v)}
                  />
                  <div>
                    <label className="text-sm font-bold mb-1.5 block">Dirección de entrega *</label>
                    <input
                      name="deliveryAddress"
                      value={form.deliveryAddress}
                      onChange={handleChange}
                      placeholder="Calle, número, zona…"
                      className="input-field"
                      required
                    />
                  </div>
                </div>
              )}

              {form.addressType === ADDRESS_TYPES.PROVINCIA && (
                <div className="grid sm:grid-cols-2 gap-4 pl-4 border-l-2 border-coral-100">
                  <div>
                    <label className="text-sm font-bold mb-1.5 block">Empresa o Línea de Transporte *</label>
                    <input
                      name="carrierCompany"
                      value={form.carrierCompany}
                      onChange={handleChange}
                      className="input-field"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-sm font-bold mb-1.5 block">Provincia / Departamento *</label>
                    <input
                      name="province"
                      value={form.province}
                      onChange={handleChange}
                      className="input-field"
                      required
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ---------------- Retiro en Tienda / Lugar Específico ---------------- */}
          {form.deliveryMethod === DELIVERY_METHODS.PICKUP && (
            <div className="space-y-5">
              <PickupLocationSelect
                value={form.pickupLocation}
                onChange={(v) => setField('pickupLocation', v)}
              />

              {form.pickupLocation === 'otro' && (
                <div className="pl-4 border-l-2 border-coral-100">
                  <label className="text-sm font-bold mb-1.5 block">Dirección de entrega a confirmar *</label>
                  <input
                    name="pickupAddressToConfirm"
                    value={form.pickupAddressToConfirm}
                    onChange={handleChange}
                    className="input-field"
                    required
                  />
                </div>
              )}
            </div>
          )}

          {/* "Referencia de ubicación" fue eliminado */}

          <div>
            <label className="text-sm font-bold mb-1.5 block">Notas adicionales</label>
            <textarea
              name="notes"
              value={form.notes}
              onChange={handleChange}
              className="input-field min-h-24"
              placeholder="Horario preferido, instrucciones especiales…"
            />
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full">
            <Send size={16} /> {submitting ? 'Enviando…' : 'Enviar pedido por WhatsApp'}
          </button>
        </form>

        <aside className="card p-6 h-fit space-y-4">
          <h2 className="font-display font-semibold text-lg">Resumen del pedido</h2>
          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
            {items.map((item) => (
              <div key={`${item.id}-${item.variant}`} className="flex justify-between items-start gap-3 text-sm">
                <div className="min-w-0">
                  <p className="text-ink/70 truncate">
                    {item.name}
                    {item.variant ? ` (${item.variant})` : ''} x{item.quantity}
                  </p>
                  {item.condition && <ConditionBadge condition={item.condition} className="mt-1" />}
                </div>
                <span className="font-semibold shrink-0">{formatBs(item.price * item.quantity)}</span>
              </div>
            ))}
          </div>
          <div className="flex justify-between font-display font-bold text-lg pt-3 border-t border-ink/10">
            <span>Total</span>
            <span className="text-coral-600">{formatBs(totalPrice)}</span>
          </div>
        </aside>
      </div>
    </div>
  )
}
