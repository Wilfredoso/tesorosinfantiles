import React, { useEffect, useRef, useState } from 'react'
import { AlertCircle, ImageOff, Trash2 } from 'lucide-react'
import Modal from '../UI/Modal.jsx'
import { deleteProduct, isOwnProductImage, sharedImageOwners } from '../../lib/productImages.js'

// V7-M5f: «Eliminar producto» con la opción de borrar también sus fotos del Storage.
// Las fotos que otro producto usa, o que no están en el Storage de la tienda, se conservan siempre.
export default function DeleteProductDialog({ product, onClose, onDeleted }) {
  const images = (product.images || []).filter(Boolean)
  const [shared, setShared] = useState(null) // null = comprobando
  const [busy, setBusy] = useState(null) // 'all' | 'only'
  const [error, setError] = useState(null)
  const busyRef = useRef(false)

  useEffect(() => {
    let alive = true
    sharedImageOwners(product).then((s) => alive && setShared(s))
    return () => {
      alive = false
    }
  }, [product])

  const own = images.filter(isOwnProductImage)
  const deletable = own.filter((u) => !shared?.[u])
  const hasPhotos = images.length > 0

  const run = async (withImages) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(withImages ? 'all' : 'only')
    setError(null)
    const res = await deleteProduct(product, withImages)
    busyRef.current = false
    setBusy(null)
    if (!res.ok) return setError(res.message)
    onDeleted(res, withImages)
  }

  return (
    <Modal onClose={onClose} labelledBy="del-title" size="max-w-lg" dismissible={!busy}>
      <div data-testid="delete-product-dialog">
        <h2 id="del-title" className="mb-2 font-display text-xl font-bold">
          ¿Eliminar «{product.name}»?
        </h2>
        <p className="text-sm text-ink/75">El producto se elimina de la tienda. Esta acción no se puede deshacer.</p>

        {hasPhotos ? (
          <div className="mt-4">
            <p className="mb-2 text-sm font-semibold">
              Fotos del producto ({images.length})
            </p>
            <ul className="grid grid-cols-4 gap-2 sm:grid-cols-7" data-testid="delete-product-photos">
              {images.map((u, i) => {
                const owners = shared?.[u]
                const external = !isOwnProductImage(u)
                return (
                  <li key={u + i} className="relative">
                    <img src={u} alt={`Foto ${i + 1}`} loading="lazy" className={`aspect-square w-full rounded-xl object-cover ring-1 ring-ink/10 ${owners || external ? 'opacity-60' : ''}`} />
                    {(owners || external) && (
                      <span className="absolute inset-x-1 bottom-1 whitespace-nowrap rounded-full bg-white/90 px-1 text-center text-[9px] font-semibold text-ink/70" aria-hidden="true">
                        Se conserva
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
            <ul className="mt-2 space-y-1 text-xs text-ink/65">
              {shared === null && <li>Comprobando si otro producto usa estas fotos…</li>}
              {images.map((u, i) =>
                shared?.[u] ? (
                  <li key={`s${i}`} data-testid="delete-product-shared">
                    Foto {i + 1}: se conservará porque la usa «{shared[u].slice(0, 2).join('», «')}»{shared[u].length > 2 ? ` y ${shared[u].length - 2} más` : ''}.
                  </li>
                ) : !isOwnProductImage(u) ? (
                  <li key={`e${i}`}>Foto {i + 1}: no está en el Storage de la tienda; no se borra.</li>
                ) : null
              )}
            </ul>
          </div>
        ) : (
          <p className="mt-3 flex items-center gap-2 text-sm text-ink/60">
            <ImageOff size={16} aria-hidden="true" /> Este producto no tiene fotos.
          </p>
        )}

        {error && (
          <div role="alert" className="mt-4 flex gap-2 rounded-2xl border-2 border-coral-300 bg-coral-50 p-3 text-sm">
            <AlertCircle size={18} className="mt-0.5 shrink-0 text-coral-700" aria-hidden="true" />
            <p>{error}</p>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2">
          {hasPhotos && deletable.length > 0 && (
            <button type="button" onClick={() => run(true)} disabled={!!busy || shared === null} className="btn-primary w-full !bg-coral-600 hover:!bg-coral-700" data-testid="delete-product-with-images">
              <Trash2 size={16} aria-hidden="true" />
              {busy === 'all' ? 'Eliminando…' : deletable.length === images.length ? 'Eliminar producto y sus fotos' : `Eliminar producto y ${deletable.length} ${deletable.length === 1 ? 'foto' : 'fotos'}`}
            </button>
          )}
          <button type="button" onClick={() => run(false)} disabled={!!busy} className={`${hasPhotos && deletable.length > 0 ? 'btn-secondary' : 'btn-primary !bg-coral-600 hover:!bg-coral-700'} w-full`} data-testid="delete-product-only">
            {busy === 'only' ? 'Eliminando…' : hasPhotos && deletable.length > 0 ? 'Eliminar solo el producto' : 'Eliminar producto'}
          </button>
          <button type="button" onClick={onClose} disabled={!!busy} data-autofocus className="btn-secondary w-full" data-testid="delete-product-cancel">
            Cancelar
          </button>
        </div>
        {hasPhotos && deletable.length > 0 && (
          <p className="mt-3 text-xs text-ink/55">«Eliminar solo el producto» conserva las fotos en el Storage.</p>
        )}
      </div>
    </Modal>
  )
}
