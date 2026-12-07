import React from 'react'
import { partsOf } from '../../../lib/heroSchedule.js'

const Err = ({ id, message }) =>
  message ? (
    <p id={id} role="alert" className="mt-1 text-xs font-semibold text-coral-700">
      {message}
    </p>
  ) : null

// Programación de una publicación: inicio (ahora o fecha), fin opcional y qué se publica al terminar.
// Todas las horas son de Bolivia (La Paz). Lo decide el servidor con su propio reloj.
export default function ScheduleFields({ state, onChange, errors = {}, successors = [], idPrefix = 'sch' }) {
  const set = (patch) => onChange({ ...state, ...patch })
  const today = partsOf(new Date().toISOString()).date

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Inicio de la publicación</legend>
        <div role="radiogroup" aria-label="Inicio de la publicación" className="grid gap-2 sm:grid-cols-2">
          {[
            ['now', 'Publicar ahora', 'Se muestra de inmediato.'],
            ['scheduled', 'Programar inicio', 'Se publica solo en la fecha y hora elegidas.'],
            ...(state.startMode === 'keep' ? [['keep', 'Mantener su fecha de inicio', 'Ya empezó: no cambia.']] : []),
          ].map(([value, label, help]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={state.startMode === value}
              onClick={() => set({ startMode: value })}
              className={`rounded-2xl border-2 p-3 text-left transition ${state.startMode === value ? 'border-coral-500 bg-coral-50' : 'border-ink/10 hover:border-coral-400'}`}
            >
              <span className="block text-sm font-bold">{label}</span>
              <span className="block text-xs text-ink/60">{help}</span>
            </button>
          ))}
        </div>
        {state.startMode === 'scheduled' && (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${idPrefix}-start-date`} className="mb-1 block text-xs font-semibold">
                Fecha de inicio
              </label>
              <input id={`${idPrefix}-start-date`} type="date" min={today} value={state.startDate} onChange={(e) => set({ startDate: e.target.value })} aria-invalid={errors.startDate ? true : undefined} className="input-field" />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-start-time`} className="mb-1 block text-xs font-semibold">
                Hora de inicio
              </label>
              <input id={`${idPrefix}-start-time`} type="time" value={state.startTime} onChange={(e) => set({ startTime: e.target.value })} className="input-field" />
            </div>
          </div>
        )}
        <Err message={errors.startDate} />
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="sr-only">Fin de la publicación</legend>
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={state.endEnabled} onChange={(e) => set({ endEnabled: e.target.checked, ...(e.target.checked ? {} : { thenId: '' }) })} className="h-4 w-4 accent-coral-500" />
          Programar fecha de fin
        </label>
        {state.endEnabled && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={`${idPrefix}-end-date`} className="mb-1 block text-xs font-semibold">
                  Fecha de fin
                </label>
                <input id={`${idPrefix}-end-date`} type="date" min={today} value={state.endDate} onChange={(e) => set({ endDate: e.target.value })} aria-invalid={errors.endDate ? true : undefined} className="input-field" />
              </div>
              <div>
                <label htmlFor={`${idPrefix}-end-time`} className="mb-1 block text-xs font-semibold">
                  Hora de fin
                </label>
                <input id={`${idPrefix}-end-time`} type="time" value={state.endTime} onChange={(e) => set({ endTime: e.target.value })} className="input-field" />
              </div>
            </div>
            <Err message={errors.endDate} />
            <p className="text-xs text-ink/50">
              Hora de Bolivia (La Paz). Se muestra hasta el final de ese minuto; después deja de verse y pasa de Publicado a <strong>Preparado</strong>. Si hay otro Hero o slide programado, continúa con el siguiente.
            </p>
            <div>
              <label htmlFor={`${idPrefix}-then`} className="mb-1 block text-sm font-semibold">
                Al terminar, publicar
              </label>
              <select id={`${idPrefix}-then`} value={state.thenId} onChange={(e) => set({ thenId: e.target.value })} className="input-field">
                <option value="">Ninguno (queda Preparado)</option>
                {successors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {(s.name || s.title || 'Sin nombre') + (s.status === 'ready' ? ' (Preparado)' : ' (Borrador)')}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-ink/50">
                Solo se ofrecen elementos de la misma página que no estén publicados y tengan imagen, GIF, vídeo o color de fondo. Se publica en el momento exacto en que este termina.
              </p>
            </div>
          </>
        )}
      </fieldset>
    </div>
  )
}
