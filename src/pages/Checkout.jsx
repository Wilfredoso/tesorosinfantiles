import React, { useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { AlertCircle, Send, X } from 'lucide-react'
import { useCart } from '../context/CartContext.jsx'
import { useStoreSettings } from '../context/StoreSettingsContext.jsx'
import { formatBs, buildOrderWhatsAppMessage, buildWhatsappLink } from '../lib/whatsapp.js'
import { DELIVERY_METHODS, ADDRESS_TYPES } from '../lib/checkoutOptions.js'
import {
  normalizeCheckoutForm,
  sanitizePhone,
  toUpperInput,
  validateCheckout,
  NAME_MAX,
  NOTES_MAX,
  TEXT_MAX,
} from '../lib/validators.js'
import { buildMapUrl } from '../lib/storeSettings.js'
import { buildOrderRecord, createOrder, newOrderId } from '../lib/orders.js'
import { useCartRevalidation } from '../hooks/useCartRevalidation.js'
import CartNotice from '../components/Cart/CartNotice.jsx'
import PriceLine from '../components/Cart/PriceLine.jsx'
import EmptyState from '../components/UI/EmptyState.jsx'
import ConditionBadge from '../components/UI/ConditionBadge.jsx'
import FormField from '../components/Admin/FormField.jsx'
import DeliveryMethodSelector from '../components/Checkout/DeliveryMethodSelector.jsx'
import AddressTypeSelector from '../components/Checkout/AddressTypeSelector.jsx'
import DeliveryMediumSelector from '../components/Checkout/DeliveryMediumSelector.jsx'
import PickupLocationSelect from '../components/Checkout/PickupLocationSelect.jsx'
import StorePickupInfo from '../components/Checkout/StorePickupInfo.jsx'
import OrderThankYou from '../components/Checkout/OrderThankYou.jsx'

// "Retiro en Tienda / Lugar Específico" es la opción por defecto
const initialForm = {
  deliveryMethod: DELIVERY_METHODS.PICKUP,
  firstName: '',
  lastName: '',
  phone: '',
  addressType: null,
  deliveryMedium: null,
  deliveryAddress: '',
  carrierCompany: '',
  province: '',
  pickupLocation: '',
  pickupAddressToConfirm: '',
  notes: '',
}

// Se abre YA, dentro del clic del usuario, para que Safari/iOS y los bloqueadores no la
// descarten. Solo se redirige a WhatsApp cuando el pedido ya quedó guardado.
function openPlaceholderWindow() {
  try {
    const w = window.open('', '_blank')
    if (w) {
      try {
        w.opener = null
        w.document.title = 'WhatsApp'
        w.document.body.textContent = 'Abriendo WhatsApp…'
      } catch {
        /* ventana ya en otro origen: no pasa nada */
      }
    }
    return w
  } catch {
    return null
  }
}

export default function Checkout() {
  const { items, totalPrice, clearCart } = useCart()
  const { settings } = useStoreSettings()
  // Revalida precios de oferta/promoción y stock al abrir /pedido y otra vez justo antes de enviar
  const reval = useCartRevalidation({ auto: true })
  const [form, setForm] = useState(initialForm)
  const [touched, setTouched] = useState({})
  const [attempted, setAttempted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [completed, setCompleted] = useState(null)
  const submittingRef = useRef(false) // bloqueo inmediato (el estado de React es asíncrono)
  const navigate = useNavigate()
  const attemptIdRef = useRef(null) // un UUID por intento de pedido
  const errorRef = useRef(null)
  const formRef = useRef(null)

  const errors = useMemo(() => validateCheckout(form), [form])

  // La pantalla de agradecimiento va ANTES de la guarda de carrito vacío:
  // al guardar con éxito el carrito se vacía.
  if (completed) {
    return <OrderThankYou whatsappLink={completed.link} whatsappOpened={completed.opened} />
  }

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
  const onName = (name) => (e) => setField(name, toUpperInput(e.target.value))
  const onPhone = (e) => setField('phone', sanitizePhone(e.target.value))
  const onText = (e) => setField(e.target.name, e.target.value)
  const touch = (name) => () => setTouched((t) => ({ ...t, [name]: true }))
  const err = (name) => (attempted || touched[name] ? errors[name] : undefined)

  const focusFirstError = () => {
    requestAnimationFrame(() => {
      const el = formRef.current?.querySelector('[aria-invalid="true"], [role="alert"]')
      if (!el) return
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      if (typeof el.focus === 'function' && el.getAttribute('aria-invalid')) el.focus({ preventScroll: true })
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submittingRef.current) return // impide doble clic / doble Enter
    setAttempted(true)
    if (Object.keys(errors).length) {
      toast.error('Revisa los campos marcados')
      focusFirstError()
      return
    }

    if (reval.blocked.length) {
      toast.error('Quita del pedido los productos no disponibles')
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    setSubmitError(null)
    const popup = openPlaceholderWindow()

    // Última revalidación antes de guardar: si cambió un precio, un stock o la disponibilidad,
    // no se envía; el cliente revisa el nuevo total y confirma otra vez.
    const check = await reval.revalidate()
    if (check.ok && (check.changes.length || check.blocked.length)) {
      try {
        popup?.close()
      } catch {
        /* noop */
      }
      submittingRef.current = false
      setSubmitting(false)
      toast('Actualizamos tu pedido. Revisa el nuevo total y confirma de nuevo.', { icon: '⚠️' })
      requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
      return
    }

    const clean = normalizeCheckoutForm(form)
    const orderId = attemptIdRef.current || (attemptIdRef.current = newOrderId())
    const result = await createOrder(
      buildOrderRecord({ id: orderId, form: clean, items, total: totalPrice, store: settings })
    )

    if (!result.ok) {
      // No se guardó: no hay éxito, no hay agradecimiento, no se abre WhatsApp
      try {
        popup?.close()
      } catch {
        /* noop */
      }
      if (result.definitive) attemptIdRef.current = null // intento fallido de verdad: id nuevo
      // El servidor detectó un precio/total distinto al vigente: se refresca el carrito y se avisa
      if (result.cartChanged) await reval.revalidate()
      setSubmitError(result)
      submittingRef.current = false
      setSubmitting(false)
      requestAnimationFrame(() => errorRef.current?.focus())
      return
    }

    // Guardado confirmado -> preparar y abrir WhatsApp -> agradecimiento
    const store = {
      address: settings.store_address?.trim() || '',
      mapUrl:
        settings.store_map_url?.trim() ||
        buildMapUrl(settings.store_latitude, settings.store_longitude),
    }
    const link = buildWhatsappLink(
      buildOrderWhatsAppMessage(clean, items, totalPrice, store),
      settings.whatsapp_number
    )
    let opened = false
    try {
      if (popup && !popup.closed) {
        popup.location.href = link
        opened = true
      } else {
        opened = Boolean(window.open(link, '_blank', 'noopener,noreferrer'))
      }
    } catch {
      opened = false
    }
    attemptIdRef.current = null
    clearCart()
    setCompleted({ link, opened })
  }

  const isDelivery = form.deliveryMethod === DELIVERY_METHODS.DELIVERY

  return (
    <div className="container-page py-6 sm:py-10">
      <h1 className="font-display font-bold text-2xl sm:text-3xl mb-6 sm:mb-8">Finalizar pedido</h1>

      <CartNotice
        changes={reval.changes}
        blocked={reval.blocked}
        verifyFailed={reval.verifyFailed}
        onDismiss={reval.dismiss}
      />

      {/* V7 · F6: columnas que nunca superan el ancho de la pantalla (antes un nombre largo del resumen ensanchaba
          la página en el celular y el encabezado y el pie quedaban cortados). Una columna en celular y tablet;
          formulario + resumen fijo desde 1024 px. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
        <form ref={formRef} onSubmit={handleSubmit} noValidate className="card min-w-0 p-4 sm:p-6 space-y-6" aria-busy={submitting}>
          {/* Primer campo: Método de entrega, con "Retiro en Tienda" por defecto */}
          <DeliveryMethodSelector value={form.deliveryMethod} onChange={(v) => setField('deliveryMethod', v)} />

          <div className="h-px bg-ink/5" />

          <div className="grid sm:grid-cols-2 gap-4">
            <FormField id="co-firstName" label="Nombre" error={err('firstName')} required>
              {(a11y) => (
                <input
                  {...a11y}
                  name="firstName"
                  value={form.firstName}
                  onChange={onName('firstName')}
                  onBlur={touch('firstName')}
                  autoComplete="given-name"
                  autoCapitalize="characters"
                  maxLength={NAME_MAX + 10}
                  placeholder="JUAN"
                  className="input-field uppercase"
                />
              )}
            </FormField>
            <FormField id="co-lastName" label="Apellidos" error={err('lastName')} required>
              {(a11y) => (
                <input
                  {...a11y}
                  name="lastName"
                  value={form.lastName}
                  onChange={onName('lastName')}
                  onBlur={touch('lastName')}
                  autoComplete="family-name"
                  autoCapitalize="characters"
                  maxLength={NAME_MAX + 10}
                  placeholder="PÉREZ GÓMEZ"
                  className="input-field uppercase"
                />
              )}
            </FormField>
          </div>

          <FormField
            id="co-phone"
            label="Celular"
            hint="8 dígitos, solo números (ej. 69413321)."
            error={err('phone')}
            required
          >
            {(a11y) => (
              <input
                {...a11y}
                name="phone"
                type="tel"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="tel-national"
                value={form.phone}
                onChange={onPhone}
                onBlur={touch('phone')}
                placeholder="69413321"
                className="input-field sm:max-w-xs"
              />
            )}
          </FormField>

          {/* ---------------- Envío a Domicilio / Departamento ---------------- */}
          {isDelivery && (
            <div className="space-y-5">
              <AddressTypeSelector
                value={form.addressType}
                onChange={(v) => setField('addressType', v)}
                error={attempted ? errors.addressType : undefined}
              />

              {form.addressType === ADDRESS_TYPES.CERCADO && (
                <div className="space-y-5 pl-3 sm:pl-4 border-l-2 border-coral-100">
                  <DeliveryMediumSelector
                    value={form.deliveryMedium}
                    onChange={(v) => setField('deliveryMedium', v)}
                    error={attempted ? errors.deliveryMedium : undefined}
                  />
                  <FormField id="co-deliveryAddress" label="Dirección de entrega" error={err('deliveryAddress')} required>
                    {(a11y) => (
                      <input
                        {...a11y}
                        name="deliveryAddress"
                        value={form.deliveryAddress}
                        onChange={onText}
                        onBlur={touch('deliveryAddress')}
                        maxLength={TEXT_MAX + 20}
                        autoComplete="street-address"
                        placeholder="Calle, número, zona…"
                        className="input-field"
                      />
                    )}
                  </FormField>
                </div>
              )}

              {form.addressType === ADDRESS_TYPES.PROVINCIA && (
                <div className="grid sm:grid-cols-2 gap-4 pl-3 sm:pl-4 border-l-2 border-coral-100">
                  <FormField id="co-carrierCompany" label="Empresa o Línea de Transporte" error={err('carrierCompany')} required>
                    {(a11y) => (
                      <input
                        {...a11y}
                        name="carrierCompany"
                        value={form.carrierCompany}
                        onChange={onText}
                        onBlur={touch('carrierCompany')}
                        maxLength={TEXT_MAX + 20}
                        className="input-field"
                      />
                    )}
                  </FormField>
                  <FormField id="co-province" label="Provincia / Departamento" error={err('province')} required>
                    {(a11y) => (
                      <input
                        {...a11y}
                        name="province"
                        value={form.province}
                        onChange={onText}
                        onBlur={touch('province')}
                        maxLength={TEXT_MAX + 20}
                        className="input-field"
                      />
                    )}
                  </FormField>
                </div>
              )}
            </div>
          )}

          {/* ---------------- Retiro en Tienda / Lugar Específico ---------------- */}
          {!isDelivery && (
            <div className="space-y-5">
              <PickupLocationSelect
                value={form.pickupLocation}
                onChange={(v) => setField('pickupLocation', v)}
                onBlur={touch('pickupLocation')}
                error={err('pickupLocation')}
              />

              {form.pickupLocation === 'en-tienda' && <StorePickupInfo />}

              {form.pickupLocation === 'otro' && (
                <div className="pl-3 sm:pl-4 border-l-2 border-coral-100">
                  <FormField
                    id="co-pickupAddressToConfirm"
                    label="Dirección de entrega a confirmar"
                    error={err('pickupAddressToConfirm')}
                    required
                  >
                    {(a11y) => (
                      <input
                        {...a11y}
                        name="pickupAddressToConfirm"
                        value={form.pickupAddressToConfirm}
                        onChange={onText}
                        onBlur={touch('pickupAddressToConfirm')}
                        maxLength={TEXT_MAX + 20}
                        className="input-field"
                      />
                    )}
                  </FormField>
                </div>
              )}
            </div>
          )}

          <FormField id="co-notes" label="Notas adicionales" error={err('notes')}>
            {(a11y) => (
              <textarea
                {...a11y}
                name="notes"
                value={form.notes}
                onChange={onText}
                maxLength={NOTES_MAX + 50}
                className="input-field min-h-24"
                placeholder="Horario preferido, instrucciones especiales…"
              />
            )}
          </FormField>

          {submitError && (
            <div
              ref={errorRef}
              tabIndex={-1}
              role="alert"
              className="flex gap-2 rounded-2xl border-2 border-coral-300 bg-coral-50 p-4 text-sm outline-none"
            >
              <AlertCircle size={18} className="mt-0.5 shrink-0 text-coral-700" aria-hidden="true" />
              <div>
                <p className="font-bold text-coral-700">No se pudo registrar tu pedido</p>
                <p>{submitError.message}</p>
                <p className="mt-1 text-ink/60">Tu carrito sigue intacto. Puedes intentarlo de nuevo.</p>
                {import.meta.env.DEV && <p className="mt-1 font-mono text-xs text-ink/50">{submitError.technical}</p>}
              </div>
            </div>
          )}

          {/* V7-2: «Cancelar» vuelve al carrito. Es type="button": nunca envía el formulario, no crea el pedido,
              no abre WhatsApp y no toca el carrito. Deshabilitado durante el envío; tras confirmar el pedido
              este formulario ya no existe (se muestra OrderThankYou), así que no se puede cancelar lo confirmado. */}
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="submit" disabled={submitting || reval.blocked.length > 0} className="btn-primary w-full sm:flex-1">
              <Send size={16} aria-hidden="true" />
              {submitting ? 'Procesando…' : submitError ? 'Reintentar envío del pedido' : 'Enviar pedido por WhatsApp'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (submittingRef.current) return
                navigate('/carrito')
              }}
              disabled={submitting}
              className="btn-secondary w-full sm:w-auto disabled:pointer-events-none disabled:opacity-50"
              data-testid="checkout-cancel"
            >
              <X size={16} aria-hidden="true" /> Cancelar
            </button>
          </div>
        </form>

        <aside className="card min-w-0 p-4 sm:p-6 h-fit space-y-4 lg:sticky lg:top-24">
          <h2 className="font-display font-semibold text-lg">Resumen del pedido</h2>
          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
            {items.map((item) => (
              <div key={`${item.id}-${item.variant}`} className="flex justify-between items-start gap-3 text-sm">
                <div className="min-w-0">
                  <p className="text-ink/70 line-clamp-2 break-words">
                    {item.name}
                    {item.variant ? ` (${item.variant})` : ''} x{item.quantity}
                  </p>
                  {item.condition && <ConditionBadge condition={item.condition} className="mt-1" />}
                  <PriceLine item={item} className="mt-1 text-xs" />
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
