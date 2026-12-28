// V7-M5f — Eliminar un producto con sus fotos / liberar las fotos quitadas en «Editar producto».
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { productImagePath, removedImages, removeProductFiles, releaseProductImages, deleteProduct, sharedImageOwners, isMissingFunction } from '../src/lib/productImages.js'

const BASE = 'https://zppi.supabase.co/storage/v1/object/public/product-images/'
const U = (p) => BASE + p

test('productImagePath: solo fotos propias de «products/»', () => {
  assert.equal(productImagePath(U('products/1-Fabulas.png')), 'products/1-Fabulas.png')
  assert.equal(productImagePath(U('products/meta/Cami%20el%20Camaleon%20Colorido01.jpg')), 'products/meta/Cami el Camaleon Colorido01.jpg')
  assert.equal(productImagePath(U('products/a.png?width=200')), 'products/a.png')
  for (const bad of [U('banners/a.png'), U('categories/a.png'), U('site/logo/a.png'), 'https://otro.com/products/a.png', U('products/../site/x.png'), U('products/'), U('products/%E0%A4%A.png'), null, 5])
    assert.equal(productImagePath(bad), null, String(bad))
})

test('removedImages: las de antes y las subidas ahora que ya no están', () => {
  assert.deepEqual(removedImages(['a', 'b', 'c', 'b'], ['b']), ['a', 'c'])
  assert.deepEqual(removedImages([], ['a']), [])
})

// Cliente simulado: rpc y storage.remove registran lo pedido
function fakeClient({ rpc = {}, removeOk = true, removed = null, shared = [] } = {}) {
  const log = { rpc: [], removed: [], deleted: [] }
  return {
    log,
    rpc: async (name, args) => {
      log.rpc.push([name, args])
      const r = rpc[name]
      return typeof r === 'function' ? r(args) : r || { data: [], error: null }
    },
    storage: {
      from: () => ({
        remove: async (paths) => {
          log.removed.push(...paths)
          if (!removeOk) return { data: null, error: { message: 'x' } }
          return { data: (removed ?? paths).map((name) => ({ name })), error: null }
        },
      }),
    },
    from: () => {
      const q = {
        delete: () => q,
        eq: async (_c, id) => {
          log.deleted.push(id)
          return { error: null }
        },
        select: () => q,
        overlaps: () => q,
        neq: async () => ({ data: shared, error: null }),
      }
      return q
    },
  }
}

test('deleteProduct: solo el producto → no toca el Storage', async () => {
  const c = fakeClient()
  const r = await deleteProduct({ id: 'p1', images: [U('products/a.png')] }, false, c)
  assert.deepEqual([r.ok, c.log.deleted, c.log.rpc.length, c.log.removed], [true, ['p1'], 0, []])
})

test('deleteProduct: con fotos → la base decide cuáles; se borran solo esas', async () => {
  const imgs = [U('products/a.png'), U('products/meta/b.png'), U('products/c.png'), 'https://otro.com/x.jpg']
  // c.png la usa otro producto: la base no la devuelve
  const c = fakeClient({ rpc: { product_delete: { data: [imgs[0], imgs[1]], error: null } } })
  const r = await deleteProduct({ id: 'p1', images: imgs }, true, c)
  assert.deepEqual(c.log.rpc, [['product_delete', { p_id: 'p1', p_with_images: true }]])
  assert.deepEqual(c.log.removed, ['products/a.png', 'products/meta/b.png'])
  assert.deepEqual([r.ok, r.removed, r.failed, r.kept], [true, 2, 0, 1])
})

test('deleteProduct: sin la migración 029 → mensaje claro y nada borrado', async () => {
  const c = fakeClient({ rpc: { product_delete: { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } } } })
  const r = await deleteProduct({ id: 'p1', images: [U('products/a.png')] }, true, c)
  assert.deepEqual([r.ok, r.missing, /029/.test(r.message), c.log.removed.length], [false, true, true, 0])
  assert.equal(isMissingFunction({ code: '42883' }), true)
  assert.equal(isMissingFunction({ code: '23503' }), false)
})

test('removeProductFiles: informa las que no se pudieron borrar', async () => {
  assert.deepEqual(await removeProductFiles([U('products/a.png'), U('products/b.png')], fakeClient({ removed: ['products/a.png'] })), { removed: 1, failed: 1 })
  assert.deepEqual(await removeProductFiles([U('products/a.png')], fakeClient({ removeOk: false })), { removed: 0, failed: 1 })
  assert.deepEqual(await removeProductFiles(['https://otro.com/a.png'], fakeClient()), { removed: 0, failed: 0 })
})

test('releaseProductImages: solo pide a la base las fotos propias y borra lo que devuelve', async () => {
  const c = fakeClient({ rpc: { product_release_images: ({ p_urls }) => ({ data: p_urls.slice(0, 1), error: null }) } })
  const r = await releaseProductImages([U('products/a.png'), U('products/b.png'), 'https://otro.com/x.png'], c)
  assert.deepEqual(c.log.rpc[0][1].p_urls, [U('products/a.png'), U('products/b.png')])
  assert.deepEqual([c.log.removed, r.removed, r.kept], [['products/a.png'], 1, 1])
  const none = fakeClient()
  assert.deepEqual(await releaseProductImages(['https://otro.com/x.png'], none), { removed: 0, failed: 0, kept: 0, missing: false })
  assert.equal(none.log.rpc.length, 0)
  const missing = await releaseProductImages([U('products/a.png')], fakeClient({ rpc: { product_release_images: { data: null, error: { code: 'PGRST202' } } } }))
  assert.deepEqual([missing.missing, missing.removed], [true, 0])
})

test('sharedImageOwners: qué otros productos usan cada foto', async () => {
  const a = U('products/a.png')
  const c = fakeClient({ shared: [{ id: 'p2', name: 'Otro', images: [a, U('products/z.png')] }] })
  assert.deepEqual(await sharedImageOwners({ id: 'p1', images: [a, U('products/b.png')] }, c), { [a]: ['Otro'] })
  assert.deepEqual(await sharedImageOwners({ id: 'p1', images: [] }, c), {})
})
