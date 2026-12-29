import React, { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { FileDown } from 'lucide-react'
import Modal from '../UI/Modal.jsx'
import Spinner from '../UI/Spinner.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { useStoreSettings } from '../../context/StoreSettingsContext.jsx'
import { hasActiveFilters } from '../../lib/catalogFilters.js'
import {
  CATALOG_OPTIONS,
  CATALOG_OPTION_LABEL,
  CATALOG_OPTION_ORDER,
  brandingFromSettings,
  buildCatalogPdf,
  catalogFileName,
  fetchAllCatalogProducts,
  selectCatalogProducts,
} from '../../lib/catalogPdf.js'

// V5-7 — Generar el catálogo PDF. SOLO administradores autenticados: sin sesión no se dibuja nada
// (además, quien lo abre lo hace desde un botón que solo ven los administradores).
//   filters: filtros actuales de la Tienda, o null cuando se abre desde Administración (sin filtros).
//   filtersSummary: descripción legible de esos filtros (se imprime en el PDF).
const DESCRIPTIONS = {
  all: 'Todos los productos activos de la tienda, sin importar la página que estés viendo.',
  'in-stock': 'Todos los productos activos excepto los que tienen stock 0.',
  filters: 'Todos los productos que cumplen los filtros activos de la Tienda, aunque no estén en la página actual.',
  // V6-2
  'out-of-stock': 'Solo los productos activos con stock 0 (agotados).',
  used: 'Solo los productos activos con condición «Usado», con su estado: Usado, En buen estado, Como nuevo, En estado regular o Con detalles. Excluye las demás condiciones.',
}

export default function CatalogPdfDialog({ filters = null, filtersSummary = '', onClose }) {
  const { user } = useAuth()
  // V7-4: nombre, lema, textos del pie (Configuración → Catálogo PDF) y «Logo del encabezado»
  const { settings } = useStoreSettings()
  const filtersAvailable = Boolean(filters)
  const [option, setOption] = useState(filtersAvailable && hasActiveFilters(filters) ? CATALOG_OPTIONS.FILTERS : CATALOG_OPTIONS.ALL)
  const [all, setAll] = useState(null) // productos activos recién consultados (nunca lo visible en pantalla)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')

  useEffect(() => {
    if (!user) return
    let alive = true
    fetchAllCatalogProducts()
      .then((list) => alive && setAll(list))
      .catch((e) => {
        console.error(e)
        if (alive) setError('No se pudieron cargar los productos. Revisa tu conexión e inténtalo nuevamente.')
      })
    return () => {
      alive = false
    }
  }, [user])

  const now = useMemo(() => Date.now(), [all])
  const counts = useMemo(() => {
    if (!all) return null
    return Object.fromEntries(Object.values(CATALOG_OPTIONS).map((o) => [o, selectCatalogProducts(all, o, filters, now).length]))
  }, [all, filters, now])

  if (!user) return null

  // V6-2: 5 opciones; «con filtros actuales» solo cuando se abre desde la Tienda (como en V5)
  const options = CATALOG_OPTION_ORDER.filter((o) => o !== CATALOG_OPTIONS.FILTERS || filtersAvailable)
  const selectedCount = counts?.[option] ?? 0

  const generate = async () => {
    if (!all || busy) return
    const list = selectCatalogProducts(all, option, filters, Date.now())
    if (!list.length) return toast.error('No hay productos para esta opción')
    setBusy(true)
    setProgress('Preparando…')
    try {
      const doc = await buildCatalogPdf(list, {
        title: CATALOG_OPTION_LABEL[option],
        subtitle: option === CATALOG_OPTIONS.FILTERS ? filtersSummary : '',
        branding: brandingFromSettings(settings),
        onProgress: (p) => {
          if (p.step === 'images') setProgress(`Preparando imágenes ${p.done} de ${p.total}…`)
          if (p.step === 'logo-failed') toast('No se pudo cargar el logo: el PDF usa las iniciales del nombre', { icon: 'ℹ️' })
        },
      })
      doc.save(catalogFileName())
      toast.success(`Catálogo PDF generado (${list.length} producto${list.length === 1 ? '' : 's'})`)
      onClose()
    } catch (e) {
      console.error(e)
      toast.error('No se pudo generar el PDF. Inténtalo nuevamente.')
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  return (
    <Modal onClose={onClose} labelledBy="catalog-pdf-title" dismissible={!busy}>
      <h2 id="catalog-pdf-title" className="font-display text-xl font-bold">
        Catálogo PDF
      </h2>
      <p className="mt-1 text-sm text-ink/60">Productos de la A a la Z con nombre (enlace a su página), imagen principal, condición, precio vigente, oferta o promoción, «Desc. Catálogo PDF», edad, variante y dimensiones.</p>

      {error ? (
        <p role="alert" className="mt-4 rounded-xl bg-coral-50 p-3 text-sm font-semibold text-coral-700">
          {error}
        </p>
      ) : !counts ? (
        <div className="py-6">
          <Spinner label="Consultando productos…" />
        </div>
      ) : (
        <div role="radiogroup" aria-label="Tipo de catálogo" className="mt-4 space-y-2">
          {options.map((o) => (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={option === o}
              onClick={() => setOption(o)}
              disabled={busy}
              className={`w-full rounded-2xl border-2 p-3 text-left transition focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-coral-500 ${
                option === o ? 'border-coral-500 bg-coral-50' : 'border-ink/10 hover:border-coral-400'
              }`}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold">{CATALOG_OPTION_LABEL[o]}</span>
                <span className="shrink-0 text-xs font-semibold text-ink/60" data-testid={`count-${o}`}>
                  {counts[o]} producto{counts[o] === 1 ? '' : 's'}
                </span>
              </span>
              <span className="mt-0.5 block text-xs text-ink/60">{DESCRIPTIONS[o]}</span>
              {o === CATALOG_OPTIONS.FILTERS && (
                <span className="mt-1 block text-xs font-semibold text-ink/70">{filtersSummary || 'Sin filtros activos (equivale al catálogo completo)'}</span>
              )}
            </button>
          ))}
          {!filtersAvailable && <p className="text-xs text-ink/50">Para un catálogo con filtros, ábrelo desde la Tienda con los filtros aplicados.</p>}
        </div>
      )}

      {counts && selectedCount === 0 && (
        <p role="status" className="mt-3 rounded-xl bg-sun-100 p-3 text-sm">
          No hay productos para esta opción. Cambia la opción o los filtros.
        </p>
      )}
      {busy && (
        <p role="status" aria-live="polite" className="mt-3 text-sm text-ink/60">
          {progress}
        </p>
      )}

      <div className="mt-5 flex gap-3">
        <button type="button" onClick={onClose} disabled={busy} className="btn-secondary flex-1">
          Cancelar
        </button>
        <button type="button" onClick={generate} disabled={busy || !counts || selectedCount === 0} className="btn-primary flex-1">
          <FileDown size={17} aria-hidden="true" /> {busy ? 'Generando…' : 'Generar PDF'}
        </button>
      </div>
    </Modal>
  )
}
