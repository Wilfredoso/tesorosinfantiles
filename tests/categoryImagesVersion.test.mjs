// V7 · F9 — Quitar/borrar fotos de categorías, detección de AVIF por contenido y versión del panel.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { categoryImagePath, isOwnCategoryImage, categoryImagesToRelease, releaseCategoryImages } from '../src/lib/categoryImages.js'
import { isAvifHeader, isAvifFile, toCompatibleImage } from '../src/lib/imageCompat.js'
import { versionLabel, APP_VERSION } from '../src/lib/appVersion.js'

const BASE = 'https://abc.supabase.co/storage/v1/object/public/product-images/'
const CAT = (n) => `${BASE}categories/${n}`

test('solo se reconocen fotos propias de «categories/»', () => {
  assert.equal(categoryImagePath(CAT('1788503874184-aprendizaje.avif')), 'categories/1788503874184-aprendizaje.avif')
  assert.equal(categoryImagePath(CAT('a%20b.webp?v=1')), 'categories/a b.webp')
  for (const u of [`${BASE}products/x.jpg`, `${BASE}banners/h.jpg`, `${BASE}site/logo.png`, 'https://otro.sitio/categories/x.jpg', `${BASE}categories/../products/x.jpg`, `${BASE}categories/`, '', null]) {
    assert.equal(isOwnCategoryImage(u), false, String(u))
  }
})

test('qué fotos se liberan al guardar o cancelar', () => {
  const old = CAT('old.avif'); const a = CAT('a.webp'); const b = CAT('b.webp')
  assert.deepEqual(categoryImagesToRelease({ before: old, after: '', uploads: [] }), [old], 'quitar la foto')
  assert.deepEqual(categoryImagesToRelease({ before: old, after: b, uploads: [a, b] }), [old, a], 'reemplazar: la anterior y la descartada')
  assert.deepEqual(categoryImagesToRelease({ before: old, after: old, uploads: [] }), [], 'sin cambios')
  assert.deepEqual(categoryImagesToRelease({ before: '', after: old, uploads: [a] }), [a], 'cancelar: solo lo subido en la ventana')
  assert.deepEqual(categoryImagesToRelease({ before: `${BASE}products/p.jpg`, after: '' }), [], 'nunca fotos de productos')
})

function fakeClient({ usedBy = [], removeError = null } = {}) {
  const calls = { removed: null, filters: [] }
  const q = {
    select() { return q },
    in(col, vals) { calls.filters.push(['in', col, vals]); return q },
    neq(col, v) { calls.filters.push(['neq', col, v]); return q },
    then(res) { return Promise.resolve({ data: usedBy.map((u) => ({ id: 'otra', image_url: u })), error: null }).then(res) },
  }
  return {
    calls,
    from: () => q,
    storage: { from: () => ({ remove: async (paths) => { calls.removed = paths; return removeError ? { data: null, error: removeError } : { data: paths.map((p) => ({ name: p })), error: null } } }) },
  }
}

test('borra del Storage solo las que ninguna otra categoría usa', async () => {
  const a = CAT('a.avif'); const b = CAT('b.webp')
  const c1 = fakeClient({ usedBy: [b] })
  const r1 = await releaseCategoryImages([a, b, `${BASE}products/x.jpg`], { exceptId: 'c1', client: c1 })
  assert.deepEqual(c1.calls.removed, ['categories/a.avif'])
  assert.deepEqual(r1, { removed: 1, failed: 0, kept: 1 })
  assert.ok(c1.calls.filters.some((f) => f[0] === 'neq' && f[2] === 'c1'), 'excluye la propia categoría')
  const c2 = fakeClient({ removeError: { message: 'x' } })
  assert.deepEqual(await releaseCategoryImages([a], { client: c2 }), { removed: 0, failed: 1, kept: 0 }, 'si falla, lo informa sin lanzar')
  assert.deepEqual(await releaseCategoryImages([], { client: c2 }), { removed: 0, failed: 0, kept: 0 })
})

test('AVIF se reconoce por su contenido aunque tenga otra extensión', async () => {
  const head = (brand) => [0, 0, 0, 0x20, ...Buffer.from('ftyp' + brand)]
  assert.equal(isAvifHeader(head('avif')), true)
  assert.equal(isAvifHeader(head('avis')), true)
  assert.equal(isAvifHeader(head('heic')), false)
  assert.equal(isAvifHeader([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]), false, 'JPG')
  const fakeJpgAvif = new Blob([Uint8Array.from([...head('avif'), 1, 2, 3])], { type: 'image/jpeg' })
  fakeJpgAvif.name = 'foto.jpg'
  assert.equal(await isAvifFile(fakeJpgAvif), true)
  const realJpg = new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1])], { type: 'image/jpeg' })
  realJpg.name = 'juguetes.jpg'
  assert.equal(await isAvifFile(realJpg), false)
  assert.equal(await toCompatibleImage(realJpg), realJpg, 'un JPG real se sube tal cual')
})

test('versión visible en el panel', () => {
  assert.equal(versionLabel(null), APP_VERSION)
  assert.equal(versionLabel('no-es-fecha'), APP_VERSION)
  assert.equal(versionLabel('2027-01-02T05:45:00Z', 'America/La_Paz'), 'V7 · F9 · publicada el 02/01/2027 01:45')
})
