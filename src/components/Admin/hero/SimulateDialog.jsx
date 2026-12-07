import React, { useEffect, useId, useMemo, useState } from 'react'
import { X } from 'lucide-react'
import Modal from '../../UI/Modal.jsx'
import PreviewFrame from './PreviewFrame.jsx'
import { supabase } from '../../../lib/supabase.js'
import { simulateAt, toStartAtIso, partsOf } from '../../../lib/heroSchedule.js'
import { DISPLAY_STATUS_LABEL, displayStatus, pageLabel, visibility } from '../../../lib/heroPages.js'

// Simulación: qué vería el público en una fecha y hora (hora de Bolivia), SIN publicar ni cambiar nada.
//  - Sin `candidate`: usa la función del servidor (con su propia regla de fechas y relevos) y la compara.
//  - Con `candidate` (algo aún no guardado o una versión): lo calcula el navegador con la misma regla,
//    verificada contra el servidor con miles de casos al azar.
export default function SimulateDialog({ slides, categories = [], kind, pageKey, candidate = null, title = 'Simular publicación', onClose }) {
  const titleId = useId()
  const now = useMemo(() => partsOf(new Date(Math.ceil(Date.now() / 60000) * 60000).toISOString()), [])
  const [date, setDate] = useState(now.date)
  const [time, setTime] = useState(now.time)
  const [device, setDevice] = useState('desktop')
  const [pick, setPick] = useState(0)
  const [server, setServer] = useState({ state: 'idle', ids: null })

  const atIso = toStartAtIso(date, time)
  const at = atIso ? new Date(atIso).getTime() : null

  // Registros de la página + el candidato (reemplaza al que tenga su mismo id)
  const rows = useMemo(() => {
    const base = slides.filter((s) => s.kind === kind && s.page_key === pageKey && (!candidate || s.id !== candidate.id))
    return candidate ? [...base, candidate] : base
  }, [slides, kind, pageKey, candidate])

  const result = useMemo(() => (at == null ? null : simulateAt(rows, at, categories)), [rows, at, categories])

  // Verificación con el servidor (solo cuando no hay un candidato hipotético)
  useEffect(() => {
    if (candidate || at == null) return undefined
    let alive = true
    setServer({ state: 'loading', ids: null })
    supabase
      .rpc('simulate_hero_slides', { p_kind: kind, p_page: pageKey, p_at: atIso })
      .then(({ data, error }) => {
        if (!alive) return
        setServer(error ? { state: 'error', ids: null } : { state: 'ok', ids: (data || []).map((r) => r.id) })
      })
    return () => {
      alive = false
    }
  }, [candidate, at, atIso, kind, pageKey])

  const visible = result?.visible || []
  const serverIds = server.state === 'ok' ? server.ids : null
  const shown = serverIds ? serverIds.map((id) => result.rows.find((r) => r.id === id) || rows.find((r) => r.id === id)).filter(Boolean) : visible
  const active = shown[Math.min(pick, Math.max(shown.length - 1, 0))]
  const agree = serverIds ? JSON.stringify(serverIds) === JSON.stringify(visible.map((r) => r.id)) : null

  return (
    <Modal onClose={onClose} labelledBy={titleId} size="max-w-4xl">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 id={titleId} className="font-display text-xl font-bold">
            {title}
          </h2>
          <p className="text-sm text-ink/60">
            {pageLabel(pageKey, categories)} · no se publica ni se cambia nada. Hora de Bolivia (La Paz).
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-full p-2 hover:bg-ink/5">
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
        <div>
          <label htmlFor="sim-date" className="mb-1 block text-xs font-semibold">
            Fecha
          </label>
          <input id="sim-date" type="date" value={date} onChange={(e) => { setDate(e.target.value); setPick(0) }} className="input-field" />
        </div>
        <div>
          <label htmlFor="sim-time" className="mb-1 block text-xs font-semibold">
            Hora
          </label>
          <input id="sim-time" type="time" value={time} onChange={(e) => { setTime(e.target.value); setPick(0) }} className="input-field" />
        </div>
      </div>

      {at == null ? (
        <p role="alert" className="mt-4 text-sm font-semibold text-coral-700">
          Elige una fecha y hora válidas.
        </p>
      ) : (
        <div className="mt-4 space-y-4" aria-live="polite">
          <p className="text-sm font-semibold" data-testid="sim-summary">
            {shown.length === 0
              ? 'Sin Hero visible: la página mostraría su respaldo de siempre.'
              : `${shown.length} ${shown.length === 1 ? 'elemento visible' : 'elementos visibles'} en ese momento: ${shown.map((r) => r.name || r.title || 'Sin nombre').join(' → ')}`}
          </p>
          {!candidate && (
            <p className="text-xs text-ink/60" data-testid="sim-source">
              {server.state === 'loading' && 'Consultando al servidor…'}
              {server.state === 'ok' && (agree ? 'Verificado por el servidor: coincide con el cálculo del navegador.' : 'Resultado del servidor (difiere del cálculo del navegador: se muestra el del servidor).')}
              {server.state === 'error' && 'El servidor no respondió: se muestra el cálculo del navegador.'}
            </p>
          )}
          {candidate && <p className="text-xs text-ink/60">Cálculo del navegador con las mismas reglas del servidor, como si este elemento estuviera publicado con la programación indicada.</p>}

          {shown.length > 1 && (
            <div role="radiogroup" aria-label="Elemento a previsualizar" className="flex flex-wrap gap-2">
              {shown.map((r, i) => (
                <button key={r.id} type="button" role="radio" aria-checked={i === pick} onClick={() => setPick(i)} className={`rounded-full border-2 px-3 py-1 text-xs font-semibold ${i === pick ? 'border-coral-500 bg-coral-50' : 'border-ink/10'}`}>
                  {r.name || r.title || 'Sin nombre'}
                </button>
              ))}
            </div>
          )}
          {active && <PreviewFrame slide={active} device={device} onDeviceChange={setDevice} />}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Estado de cada elemento de la página en la fecha simulada</caption>
              <thead>
                <tr className="text-ink/60">
                  <th className="py-1 pr-3">Elemento</th>
                  <th className="py-1 pr-3">Ahora</th>
                  <th className="py-1 pr-3">En esa fecha</th>
                  <th className="py-1">¿Se ve?</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const after = result.rows.find((x) => x.id === r.id)
                  const seen = (serverIds ? serverIds.includes(r.id) : visible.some((v) => v.id === r.id))
                  return (
                    <tr key={r.id} className="border-t border-ink/5">
                      <td className="py-1 pr-3 font-semibold">{r.name || r.title || 'Sin nombre'}{candidate?.id === r.id ? ' (esta simulación)' : ''}</td>
                      <td className="py-1 pr-3">{DISPLAY_STATUS_LABEL[displayStatus(r)]}</td>
                      <td className="py-1 pr-3">{DISPLAY_STATUS_LABEL[after.status]}</td>
                      <td className="py-1">{seen ? 'Sí' : `No: ${visibility(after, categories, at).reason || 'sin motivo'}`}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="mt-5 flex justify-end">
        <button type="button" onClick={onClose} className="btn-secondary">
          Cerrar
        </button>
      </div>
    </Modal>
  )
}
