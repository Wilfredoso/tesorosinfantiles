import React, { useId, useMemo } from 'react'
import ConditionBadge from '../UI/ConditionBadge.jsx'
import PriceDisplay from '../UI/PriceDisplay.jsx'
import {
  CONDITIONS,
  CONDITION_SALE,
  CONDITION_PROMO,
} from '../../lib/conditions.js'
import { USED_DETAILS, DEFAULT_USED_DETAIL, conditionAllowsDetail } from '../../lib/productDetails.js'
import {
  SALE_TYPES,
  PROMO_TYPES,
  DURATIONS,
  BUSINESS_TZ_LABEL,
  buildConditionFields,
  getPricing,
  fromEndAtIso,
} from '../../lib/pricing.js'

function Choice({ checked, onClick, children, name }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onClick}
      data-choice={name}
      className={`rounded-2xl border-2 px-3 py-2 text-left text-sm transition ${
        checked ? 'border-navy-500 bg-navy-500/5 font-semibold' : 'border-ink/10 hover:border-navy-500'
      }`}
    >
      {children}
    </button>
  )
}

function FieldError({ id, message }) {
  if (!message) return null
  return (
    <p id={id} role="alert" className="mt-1 text-xs font-semibold text-coral-700">
      {message}
    </p>
  )
}

// Condición del producto + campos de oferta/promoción (V4). La validación vive en pricing.js
// (buildConditionFields) y se repite en la base de datos (migración 009).
// V5-6: usedDetail / onUsedDetailChange = estado detallado de un producto «Usado» (una sola opción).
export default function ConditionFields({ condition, onConditionChange, offer, setOffer, errors, price, legacyCondition, usedDetail = DEFAULT_USED_DETAIL, onUsedDetailChange }) {
  const uid = useId()
  const set = (patch) => setOffer((o) => ({ ...o, ...patch }))
  const todayBolivia = fromEndAtIso(new Date().toISOString()).date

  // Vista previa de lo que verá el cliente (solo si los datos ya son válidos)
  const preview = useMemo(() => {
    if (condition !== CONDITION_SALE && condition !== CONDITION_PROMO) return null
    const { errors: e, fields } = buildConditionFields({ condition, price, offer })
    if (Object.keys(e).length) return null
    return getPricing({ price: Number(price), condition, ...fields })
  }, [condition, price, offer])

  const errId = (k) => `${uid}-${k}`
  const invalid = (k) => (errors[k] ? { 'aria-invalid': true, 'aria-describedby': errId(k) } : {})

  const durationBlock = (prefix, value, onPick) => (
    <fieldset>
      <legend className="text-sm font-semibold mb-2">Tiempo</legend>
      <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
        <Choice name={`${prefix}-limited`} checked={value === DURATIONS.LIMITED} onClick={() => onPick(DURATIONS.LIMITED)}>
          Por tiempo limitado
        </Choice>
        <Choice name={`${prefix}-indef`} checked={value === DURATIONS.INDEFINITE} onClick={() => onPick(DURATIONS.INDEFINITE)}>
          Por tiempo indefinido
        </Choice>
      </div>
      <FieldError id={errId(`${prefix}Duration`)} message={errors[`${prefix}Duration`]} />
      {value === DURATIONS.LIMITED && (
        <div className="mt-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${uid}-date`} className="text-xs font-semibold mb-1 block">Termina el *</label>
              <input
                id={`${uid}-date`}
                type="date"
                min={todayBolivia}
                value={offer.endDate}
                onChange={(e) => set({ endDate: e.target.value })}
                className="input-field"
                {...invalid(`${prefix}EndDate`)}
              />
            </div>
            <div>
              <label htmlFor={`${uid}-time`} className="text-xs font-semibold mb-1 block">A las</label>
              <input
                id={`${uid}-time`}
                type="time"
                value={offer.endTime}
                onChange={(e) => set({ endTime: e.target.value })}
                className="input-field"
              />
            </div>
          </div>
          <p className="mt-1 text-xs text-ink/50">
            {BUSINESS_TZ_LABEL}. Vigente hasta el final de ese minuto; después vuelve al precio habitual.
          </p>
          <FieldError id={errId(`${prefix}EndDate`)} message={errors[`${prefix}EndDate`]} />
        </div>
      )}
    </fieldset>
  )

  return (
    <div className="space-y-4">
      <div>
        <span id={`${uid}-cond`} className="text-sm font-semibold mb-2 block">Condición *</span>
        {legacyCondition && !condition && (
          <p role="alert" className="mb-2 rounded-xl bg-sun-50 p-3 text-xs text-ink/70">
            Este producto tiene la condición antigua <strong>«{legacyCondition}»</strong>, que ya no se usa. Elige una
            de las cuatro condiciones nuevas para guardarlo. Su precio no se modificó.
          </p>
        )}
        <div role="radiogroup" aria-labelledby={`${uid}-cond`} className="flex flex-wrap gap-2">
          {CONDITIONS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={condition === c}
              onClick={() => onConditionChange(c)}
              className={`transition rounded-full ${condition === c ? 'ring-2 ring-navy-500' : 'opacity-60 hover:opacity-100'}`}
            >
              <ConditionBadge condition={c} />
            </button>
          ))}
        </div>
        <FieldError id={errId('condition')} message={errors.condition} />
      </div>

      {conditionAllowsDetail(condition) && onUsedDetailChange && (
        <fieldset className="rounded-2xl border-2 border-ink/10 p-4">
          <legend className="px-1 text-sm font-semibold">Estado del producto usado</legend>
          <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
            {USED_DETAILS.map((d) => (
              <Choice key={d.value} name={`used-${d.value}`} checked={usedDetail === d.value} onClick={() => onUsedDetailChange(d.value)}>
                {d.label}
              </Choice>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink/50">Se muestra al cliente junto a la condición. Los filtros de la tienda siguen usando «Usado».</p>
        </fieldset>
      )}

      {condition === CONDITION_SALE && (
        <div className="space-y-4 rounded-2xl border-2 border-red-100 bg-red-50/40 p-4">
          <fieldset>
            <legend className="text-sm font-semibold mb-2">Tipo de oferta *</legend>
            <div role="radiogroup" className="grid gap-2">
              <Choice name="sale-only" checked={offer.saleType === SALE_TYPES.ONLY_PRICE} onClick={() => set({ saleType: SALE_TYPES.ONLY_PRICE })}>
                Mostrar solo el precio de oferta
              </Choice>
              <Choice name="sale-strike" checked={offer.saleType === SALE_TYPES.STRIKETHROUGH} onClick={() => set({ saleType: SALE_TYPES.STRIKETHROUGH })}>
                Mostrar el precio actual tachado más el precio de oferta
              </Choice>
            </div>
            <FieldError id={errId('saleType')} message={errors.saleType} />
          </fieldset>

          <div>
            <label htmlFor={`${uid}-sp`} className="text-sm font-semibold mb-1 block">Precio de oferta (Bs) *</label>
            <input
              id={`${uid}-sp`}
              type="number"
              step="0.01"
              min="0.01"
              inputMode="decimal"
              value={offer.salePrice}
              onChange={(e) => set({ salePrice: e.target.value })}
              className="input-field"
              {...invalid('salePrice')}
            />
            <p className="mt-1 text-xs text-ink/50">Debe ser menor que el precio base{Number(price) > 0 ? ` (Bs ${Number(price).toFixed(2)})` : ''}.</p>
            <FieldError id={errId('salePrice')} message={errors.salePrice} />
          </div>

          {durationBlock('sale', offer.saleDuration, (v) => set({ saleDuration: v }))}
        </div>
      )}

      {condition === CONDITION_PROMO && (
        <div className="space-y-4 rounded-2xl border-2 border-purple-100 bg-purple-50/40 p-4">
          <fieldset>
            <legend className="text-sm font-semibold mb-2">Tipo de promoción *</legend>
            <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
              <Choice name="promo-direct" checked={offer.promoType === PROMO_TYPES.DIRECT} onClick={() => set({ promoType: PROMO_TYPES.DIRECT })}>
                Descuento directo
              </Choice>
              <Choice name="promo-special" checked={offer.promoType === PROMO_TYPES.SPECIAL} onClick={() => set({ promoType: PROMO_TYPES.SPECIAL })}>
                Dinámica especial
              </Choice>
            </div>
            <FieldError id={errId('promoType')} message={errors.promoType} />
          </fieldset>

          {offer.promoType === PROMO_TYPES.DIRECT && (
            <div>
              <label htmlFor={`${uid}-pp`} className="text-sm font-semibold mb-1 block">Porcentaje de descuento (%) *</label>
              <input
                id={`${uid}-pp`}
                type="number"
                step="0.01"
                min="0.01"
                max="100"
                inputMode="decimal"
                value={offer.promoPercent}
                onChange={(e) => set({ promoPercent: e.target.value })}
                className="input-field"
                {...invalid('promoPercent')}
              />
              <p className="mt-1 text-xs text-ink/50">Mayor que 0 y hasta 100. El precio base no se modifica: el descuento se calcula al mostrarlo.</p>
              <FieldError id={errId('promoPercent')} message={errors.promoPercent} />
            </div>
          )}

          {offer.promoType === PROMO_TYPES.SPECIAL && (
            <div>
              <label htmlFor={`${uid}-pd`} className="text-sm font-semibold mb-1 block">Descripción de la promoción *</label>
              <textarea
                id={`${uid}-pd`}
                value={offer.promoDescription}
                maxLength={300}
                onChange={(e) => set({ promoDescription: e.target.value })}
                placeholder="Ej: 2x1 en Material Escolar: lleva dos cuadernos y paga solo uno"
                className="input-field min-h-20"
                {...invalid('promoDescription')}
              />
              <p className="mt-1 text-xs text-ink/50">{offer.promoDescription.length}/300. No se calcula ningún descuento: el precio sigue siendo el habitual.</p>
              <FieldError id={errId('promoDescription')} message={errors.promoDescription} />
            </div>
          )}

          {durationBlock('promo', offer.promoDuration, (v) => set({ promoDuration: v }))}
        </div>
      )}

      {preview && (
        <div className="rounded-2xl bg-sun-50 p-3" aria-live="polite">
          <p className="text-xs font-semibold text-ink/50 mb-1">Así lo verán los clientes</p>
          <PriceDisplay pricing={preview} size="card" />
        </div>
      )}
    </div>
  )
}
