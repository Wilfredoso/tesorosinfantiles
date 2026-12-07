import React, { useLayoutEffect, useRef, useState } from 'react'
import { bucketLabel } from '../../../lib/dashboardStats.js'

// V6-5 — Gráficos del Dashboard en SVG propio (sin librerías: no se agrega peso al paquete).
// Accesibles: el SVG es una imagen con resumen (aria-label) y debajo hay una tabla con los datos para lectores de pantalla.

const UNITS_COLOR = '#EA580C' // naranja (orange-600)
const ORDERS_COLOR = '#1F3A5F' // azul marino (navy-500)

// Escala «bonita» del eje Y (0, 2, 4…)
function niceMax(v) {
  if (v <= 5) return Math.max(5, Math.ceil(v))
  const pow = 10 ** Math.floor(Math.log10(v))
  const n = v / pow
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10
  return step * pow
}

// Barras agrupadas: unidades vendidas y pedidos aceptados por tramo (día, semana o mes)
export function SalesBarChart({ series = [], bucket = 'day' }) {
  const [hover, setHover] = useState(null)
  // El ancho del dibujo es el del contenedor (texto siempre a tamaño real); con muchos tramos, desplazamiento horizontal
  const boxRef = useRef(null)
  const [boxW, setBoxW] = useState(560)
  useLayoutEffect(() => {
    const el = boxRef.current
    if (!el) return undefined
    const update = () => el.clientWidth && setBoxW(el.clientWidth)
    update()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const n = series.length
  const max = niceMax(Math.max(1, ...series.map((s) => Math.max(Number(s.units) || 0, Number(s.orders) || 0))))
  const W = Math.max(boxW, n * 20)
  const H = 240
  const pad = { l: 34, r: 8, t: 22, b: 40 }
  const plotW = W - pad.l - pad.r
  const plotH = H - pad.t - pad.b
  const slot = plotW / Math.max(1, n)
  const barW = Math.min(22, Math.max(4, slot * 0.34))
  const y = (v) => pad.t + plotH - (v / max) * plotH
  const tickStep = max % 5 === 0 ? max / 5 : max % 4 === 0 ? max / 4 : max
  const ticks = Array.from({ length: Math.round(max / tickStep) + 1 }, (_, i) => i * tickStep)
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(W / 52))))
  const showValues = n <= 14
  const totalUnits = series.reduce((a, s) => a + (Number(s.units) || 0), 0)
  const totalOrders = series.reduce((a, s) => a + (Number(s.orders) || 0), 0)

  return (
    <div className="min-w-0">
      <div className="mb-2 flex flex-wrap gap-4 text-xs font-semibold text-ink/70" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: UNITS_COLOR }} /> Unidades vendidas</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: ORDERS_COLOR }} /> Pedidos aceptados</span>
      </div>
      <div ref={boxRef} className="overflow-x-auto">
        <svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="block"
          role="img"
          aria-label={`Gráfico de barras: ${totalUnits} unidades vendidas y ${totalOrders} pedidos aceptados en ${n} tramos.`}
          data-testid="sales-chart"
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#E7E1D8" strokeDasharray={t ? '3 4' : undefined} />
              <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#6B645C">{t}</text>
            </g>
          ))}
          {series.map((s, i) => {
            const cx = pad.l + slot * i + slot / 2
            const u = Number(s.units) || 0
            const o = Number(s.orders) || 0
            const lab = bucketLabel(s.bucket, bucket)
            const active = hover === i
            return (
              <g key={s.bucket} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <rect x={cx - slot / 2} y={pad.t} width={slot} height={plotH} fill={active ? '#FFF3EC' : 'transparent'} />
                <rect x={cx - barW - 1} y={y(u)} width={barW} height={Math.max(0, pad.t + plotH - y(u))} rx="3" fill={UNITS_COLOR} data-units={u} />
                <rect x={cx + 1} y={y(o)} width={barW} height={Math.max(0, pad.t + plotH - y(o))} rx="3" fill={ORDERS_COLOR} data-orders={o} />
                {(showValues || active) && u > 0 && <text x={cx - barW / 2 - 1} y={y(u) - 5} textAnchor="middle" fontSize="11" fontWeight="700" fill="#2E2A26">{u}</text>}
                {(showValues || active) && o > 0 && <text x={cx + barW / 2 + 1} y={y(o) - 5} textAnchor="middle" fontSize="11" fontWeight="700" fill={ORDERS_COLOR}>{o}</text>}
                {i % labelEvery === 0 && (
                  <>
                    <text x={cx} y={H - pad.b + 16} textAnchor="middle" fontSize="11" fontWeight="600" fill="#2E2A26">{lab.top}</text>
                    <text x={cx} y={H - pad.b + 30} textAnchor="middle" fontSize="10" fill="#6B645C">{lab.bottom}</text>
                  </>
                )}
                <title>{`${lab.full}: ${u} unidades, ${o} pedidos`}</title>
              </g>
            )
          })}
        </svg>
      </div>
      <div className="sr-only">
      <table>
        <caption>Unidades vendidas y pedidos aceptados por tramo</caption>
        <thead><tr><th scope="col">Tramo</th><th scope="col">Unidades</th><th scope="col">Pedidos</th></tr></thead>
        <tbody>
          {series.map((s) => (
            <tr key={s.bucket}><th scope="row">{bucketLabel(s.bucket, bucket).full}</th><td>{s.units}</td><td>{s.orders}</td></tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  )
}

// Dona de productos por condición
export function ConditionDonut({ slices = [], total = 0 }) {
  const R = 70
  const C = 2 * Math.PI * R
  let offset = 0
  const visible = slices.filter((s) => s.count > 0)
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <svg viewBox="0 0 200 200" className="h-44 w-44 shrink-0" role="img" aria-label={`Gráfico de dona: ${total} productos activos por condición.`} data-testid="condition-donut">
        <circle cx="100" cy="100" r={R} fill="none" stroke="#F1ECE4" strokeWidth="34" />
        {visible.map((s) => {
          const len = (s.count / total) * C
          const el = (
            <circle
              key={s.key}
              cx="100"
              cy="100"
              r={R}
              fill="none"
              stroke={s.color}
              strokeWidth="34"
              strokeDasharray={`${len} ${C - len}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 100 100)"
            >
              <title>{`${s.label}: ${s.count} (${s.percent}%)`}</title>
            </circle>
          )
          offset += len
          return el
        })}
        <text x="100" y="98" textAnchor="middle" fontSize="30" fontWeight="700" fill="#1F3A5F">{total}</text>
        <text x="100" y="120" textAnchor="middle" fontSize="13" fill="#6B645C">Productos</text>
      </svg>
      <ul className="w-full space-y-1.5" data-testid="condition-legend">
        {slices.map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-3 rounded-xl border border-ink/10 px-3 py-2 text-sm">
            <span className="flex items-center gap-2 font-semibold text-ink/80">
              <span className="h-3 w-3 rounded-full" style={{ background: s.color }} aria-hidden="true" />
              {s.label}
            </span>
            <span className="tabular-nums">
              <strong className="text-navy-500">{s.count}</strong>
              <span className="ml-2 text-xs text-ink/60"><span className="sr-only">, </span>{s.percent.toLocaleString('es-BO')}%</span>
            </span>
          </li>
        ))}
        <li className="px-3 pt-1 text-xs font-semibold text-ink/60">Total representado: {total} productos activos</li>
      </ul>
    </div>
  )
}
