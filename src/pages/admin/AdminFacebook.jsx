import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Facebook, RefreshCw, Unplug, CheckCircle2, XCircle, AlertTriangle, ShieldCheck, Info, Loader2 } from 'lucide-react'
import Spinner from '../../components/UI/Spinner.jsx'
import ConfirmDialog from '../../components/UI/ConfirmDialog.jsx'
import { getMetaStatus, startMetaConnect, disconnectMeta, metaResultMessage, connectionView, SCOPE_LABELS } from '../../lib/metaApi.js'

// V7-M1 — Panel → «Facebook»: conectar la página de la tienda con Meta (OAuth oficial), ver el estado
// y desconectar. El navegador nunca recibe tokens: todo pasa por las funciones de Netlify.
// La consulta de publicaciones e importación llegan en las entregas M2–M5.

const fmt = (iso) =>
  iso ? new Intl.DateTimeFormat('es-BO', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/La_Paz' }).format(new Date(iso)) : '—'

const BADGES = {
  connected: { text: 'Conectada', cls: 'bg-mint-100 text-[#2B7A5C]', Icon: CheckCircle2 },
  partial: { text: 'Conectada · faltan permisos', cls: 'bg-sun-100 text-ink', Icon: AlertTriangle },
  reconnect: { text: 'Hay que volver a conectar', cls: 'bg-coral-100 text-coral-700', Icon: AlertTriangle },
  disconnected: { text: 'No conectada', cls: 'bg-ink/5 text-ink/70', Icon: XCircle },
  not_configured: { text: 'Configuración pendiente', cls: 'bg-ink/5 text-ink/70', Icon: Info },
}

const CALL_ERRORS = {
  functions_unavailable: 'Las funciones del servidor no están disponibles aquí. Funcionan en Netlify (o en local con «netlify dev»).',
  not_allowed: 'Tu cuenta no está autorizada para el módulo de Facebook (lista ADMIN_EMAILS en Netlify).',
  no_session: 'Tu sesión caducó: vuelve a iniciar sesión.',
  network: 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.',
}

export default function AdminFacebook() {
  const [params, setParams] = useSearchParams()
  const [status, setStatus] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [busy, setBusy] = useState(null) // 'connect' | 'check' | 'disconnect'
  const [confirmOff, setConfirmOff] = useState(false)
  const shownResult = useRef(false)

  const load = useCallback(async (check = false) => {
    setLoadError(null)
    try {
      setStatus(await getMetaStatus(check))
      return true
    } catch (e) {
      setLoadError(e)
      return false
    }
  }, [])

  useEffect(() => {
    load(false)
  }, [load])

  // Resultado al volver de Facebook (?meta=…): se muestra una vez y se limpia la URL
  useEffect(() => {
    const code = params.get('meta')
    if (!code || shownResult.current) return
    shownResult.current = true
    const msg = metaResultMessage(code)
    if (msg) (msg.type === 'success' ? toast.success : msg.type === 'warning' ? toast : toast.error)(msg.text, { duration: 7000, icon: msg.type === 'warning' ? '⚠️' : undefined })
    const next = new URLSearchParams(params)
    next.delete('meta')
    setParams(next, { replace: true })
  }, [params, setParams])

  const connect = async () => {
    setBusy('connect')
    try {
      const { url } = await startMetaConnect()
      window.location.assign(url) // diálogo oficial de Facebook; vuelve a /admin/facebook?meta=…
    } catch (e) {
      setBusy(null)
      toast.error(CALL_ERRORS[e.code] || e.message || 'No se pudo iniciar la conexión')
    }
  }

  const check = async () => {
    setBusy('check')
    const ok = await load(true)
    setBusy(null)
    if (ok) toast.success('Conexión verificada con Facebook')
  }

  const doDisconnect = async () => {
    setConfirmOff(false)
    setBusy('disconnect')
    try {
      const r = await disconnectMeta()
      toast.success(r.revoked ? 'Desconectada: se retiró el permiso en Facebook y se borraron los tokens.' : 'Desconectada: se borraron los tokens guardados.')
      await load(false)
    } catch (e) {
      toast.error(CALL_ERRORS[e.code] || e.message || 'No se pudo desconectar')
    } finally {
      setBusy(null)
    }
  }

  const view = connectionView(status)
  const c = status?.connection
  const badge = BADGES[view.key]
  const scopes = status ? [...(status.requiredScopes || []), ...(status.optionalScopes || [])] : []
  const granted = new Set(c?.grantedScopes || [])
  const connected = view.key === 'connected' || view.key === 'partial'

  return (
    <div className="max-w-3xl" data-testid="admin-facebook">
      <h1 className="mb-1 flex items-center gap-2 font-display text-2xl font-bold">
        <Facebook size={24} className="text-[#1877F2]" aria-hidden="true" /> Importar desde Facebook
      </h1>
      <p className="mb-6 text-sm text-ink/60">
        Conecta la página de Facebook de la tienda para traer tus publicaciones como productos en borrador. En esta etapa solo se conecta la
        página; la consulta de publicaciones llega en la próxima entrega.
      </p>

      {!status && !loadError && <Spinner label="Consultando la conexión…" />}

      {loadError && (
        <div role="alert" className="card space-y-3 p-6" data-testid="facebook-load-error">
          <p className="font-semibold">No se pudo consultar la conexión.</p>
          <p className="text-sm text-ink/60">{CALL_ERRORS[loadError.code] || loadError.message}</p>
          <button type="button" onClick={() => load(false)} className="btn-secondary">
            <RefreshCw size={16} aria-hidden="true" /> Reintentar
          </button>
        </div>
      )}

      {status && !loadError && (
        <div className="space-y-6">
          <section className="card space-y-5 p-5 sm:p-6" aria-labelledby="fb-conn-title">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="fb-conn-title" className="font-display text-lg font-semibold">
                Conexión
              </h2>
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${badge.cls}`} data-testid="facebook-status">
                <badge.Icon size={14} aria-hidden="true" /> {badge.text}
              </span>
            </div>

            {view.key === 'not_configured' && (
              <div className="rounded-2xl bg-ink/5 p-4 text-sm" data-testid="facebook-missing">
                <p className="font-semibold">Faltan variables de servidor en Netlify:</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {status.missing.map((m) => (
                    <li key={m}>
                      <code className="rounded bg-white px-2 py-0.5 text-xs">{m}</code>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-ink/60">
                  Cárgalas en Netlify → Site configuration → Environment variables (pasos en <code>ENTREGA_V7-M1.md</code>) y vuelve a
                  desplegar el sitio.
                </p>
              </div>
            )}

            {c && view.key !== 'disconnected' && (
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-ink/50">Página</dt>
                  <dd className="font-semibold" data-testid="facebook-page">
                    {c.pageName || 'Sin nombre'} <span className="font-normal text-ink/50">· ID {c.pageId}</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-ink/50">Conectada por</dt>
                  <dd className="break-all font-semibold">{c.connectedEmail || '—'}</dd>
                </div>
                <div>
                  <dt className="text-ink/50">Fecha de conexión</dt>
                  <dd>{fmt(c.connectedAt)}</dd>
                </div>
                <div>
                  <dt className="text-ink/50">Última verificación</dt>
                  <dd>{fmt(c.lastCheckedAt)}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-ink/50">Acceso al catálogo hasta</dt>
                  <dd>
                    {fmt(c.userTokenExpiresAt)}{' '}
                    <span className="text-ink/50">(el acceso a publicaciones y fotos no caduca; el del catálogo se renueva al volver a conectar)</span>
                  </dd>
                </div>
              </dl>
            )}

            {view.key === 'disconnected' && status.configured && (
              <p className="text-sm text-ink/70">
                {c?.disconnectedAt ? `Desconectada el ${fmt(c.disconnectedAt)}. ` : ''}
                Pulsa «Conectar con Facebook», inicia sesión con la cuenta que administra la página y marca «Tesoros infantiles Abby».
              </p>
            )}

            {c?.lastError && view.key !== 'disconnected' && (
              <p role="alert" className="flex gap-2 rounded-2xl bg-coral-100/60 p-3 text-sm text-coral-700">
                <AlertTriangle size={18} className="shrink-0" aria-hidden="true" /> {c.lastError}
              </p>
            )}

            {connected && (
              <div>
                <h3 className="mb-2 text-sm font-semibold">Permisos concedidos</h3>
                <ul className="grid gap-1.5 text-sm sm:grid-cols-2" data-testid="facebook-scopes">
                  {scopes.map((s) => {
                    const ok = granted.has(s)
                    const optional = status.optionalScopes?.includes(s)
                    return (
                      <li key={s} className={`flex items-center gap-2 ${ok ? '' : optional ? 'text-ink/45' : 'font-semibold text-coral-700'}`}>
                        {ok ? <CheckCircle2 size={16} className="shrink-0 text-[#2B7A5C]" aria-label="Concedido" /> : <XCircle size={16} className="shrink-0" aria-label="No concedido" />}
                        {SCOPE_LABELS[s] || s}
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}

            {status.configured && (
              <div className="flex flex-wrap gap-3 border-t border-ink/10 pt-5">
                {!connected && (
                  <button type="button" onClick={connect} disabled={!!busy} className="btn-primary" data-testid="facebook-connect">
                    {busy === 'connect' ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Facebook size={16} aria-hidden="true" />}
                    {view.key === 'reconnect' ? 'Volver a conectar' : 'Conectar con Facebook'}
                  </button>
                )}
                {connected && (
                  <>
                    <button type="button" onClick={check} disabled={!!busy} className="btn-secondary" data-testid="facebook-check">
                      <RefreshCw size={16} className={busy === 'check' ? 'animate-spin' : ''} aria-hidden="true" /> Verificar conexión
                    </button>
                    <button type="button" onClick={connect} disabled={!!busy} className="btn-secondary">
                      <Facebook size={16} aria-hidden="true" /> Volver a conectar
                    </button>
                  </>
                )}
                {(connected || view.key === 'reconnect') && (
                  <button type="button" onClick={() => setConfirmOff(true)} disabled={!!busy} className="btn-secondary text-coral-700" data-testid="facebook-disconnect">
                    <Unplug size={16} aria-hidden="true" /> Desconectar
                  </button>
                )}
              </div>
            )}
          </section>

          <section className="card space-y-2 p-5 text-sm text-ink/70 sm:p-6" aria-labelledby="fb-safe-title">
            <h2 id="fb-safe-title" className="flex items-center gap-2 font-display text-base font-semibold text-ink">
              <ShieldCheck size={18} className="text-[#2B7A5C]" aria-hidden="true" /> Qué hace esta conexión
            </h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Solo <strong>lee</strong> la página de la tienda con la API oficial de Meta: no publica, no comenta y no cambia nada en Facebook.</li>
              <li>Tu contraseña de Facebook nunca pasa por la tienda: inicias sesión en la ventana oficial de Facebook.</li>
              <li>El acceso que entrega Facebook se guarda <strong>cifrado en el servidor</strong> y nunca llega a este navegador.</li>
              <li>Desconectar retira el permiso en Facebook y borra el acceso guardado. Tus productos no se tocan.</li>
            </ul>
          </section>
        </div>
      )}

      {confirmOff && (
        <ConfirmDialog title="¿Desconectar Facebook?" confirmLabel="Desconectar" onConfirm={doDisconnect} onClose={() => setConfirmOff(false)}>
          <p>Se retirará el permiso de la app en Facebook y se borrará el acceso guardado.</p>
          <p className="mt-2">
            <strong>No se borran productos, categorías ni pedidos.</strong> Podrás volver a conectar cuando quieras.
          </p>
        </ConfirmDialog>
      )}
    </div>
  )
}
