// V7-M5 — Importación: descarga segura, solo las imágenes elegidas, sin duplicar, fotos del catálogo, selección y Marketplace.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { loadConfig } from '../netlify/lib/meta/config.mjs'
import { encryptSecret, parseTokenKey } from '../netlify/lib/meta/crypto.mjs'
import { isAllowedImageUrl, sniffImage, imageSize, downloadImage, probeImage } from '../netlify/lib/meta/images.mjs'
import { importCandidates, refreshCatalogPhotos, setSelection, selectByQuery, normalizeMarketplaceUrl, setMarketplaceUrl } from '../netlify/lib/meta/importer.mjs'
import { catalogMediaId } from '../netlify/lib/meta/normalize.mjs'

const KEY = randomBytes(32).toString('base64')
const cfg = loadConfig({ META_APP_ID: '1', META_APP_SECRET: 's', META_CONFIG_ID: '2', META_TOKEN_KEY: KEY, META_PAGE_ID: 'P', SUPABASE_SERVICE_ROLE_KEY: 'x', VITE_SUPABASE_URL: 'https://x', ADMIN_EMAILS: 'a@b.c' })
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const USER = { email: 'a@b.c' }

// Imágenes mínimas reales (cabeceras válidas)
const png = (w, h, salt = 0) => { const b = Buffer.alloc(40 + salt); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b }
const jpeg = (w, h) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 0, 0, 0, 0, 0, 0])
const webp = () => { const b = Buffer.alloc(30); b.write('RIFF', 0, 'ascii'); b.write('WEBP', 8, 'ascii'); b.write('VP8X', 12, 'ascii'); b.writeUIntLE(799, 24, 3); b.writeUIntLE(599, 27, 3); return b }

// Servidor simulado: url → { status, body, headers }
function fakeFetch(map, log = []) {
  return async (url, init) => {
    log.push([String(url), init?.headers?.Range || ''])
    const r = map[String(url)]
    if (!r) return new Response('no', { status: 404 })
    if (typeof r === 'function') return r(init)
    return new Response(r.body ?? null, { status: r.status || 200, headers: r.headers || { 'content-type': 'image/jpeg' } })
  }
}

test('Descarga segura: solo https de servidores de Meta, tipo por los primeros bytes, tope de 5 MB', async () => {
  assert.equal(isAllowedImageUrl('https://scontent.fcbb1-1.fna.fbcdn.net/v/t39/a.jpg?oh=1'), true)
  assert.equal(isAllowedImageUrl('https://lookaside.fbsbx.com/x'), true)
  for (const bad of ['http://scontent.fbcdn.net/a.jpg', 'https://evil.com/a.jpg', 'https://fbcdn.net.evil.com/a.jpg', 'https://u:p@scontent.fbcdn.net/a', 'https://169.254.169.254/', 'ftp://fbcdn.net/x', 'nada'])
    assert.equal(isAllowedImageUrl(bad), false, bad)
  assert.deepEqual([sniffImage(jpeg(10, 10))?.mime, sniffImage(png(1, 1))?.mime, sniffImage(webp())?.mime, sniffImage(Buffer.from('<html>hola</html>'))], ['image/jpeg', 'image/png', 'image/webp', null])
  assert.deepEqual(imageSize(png(1242, 1411), 'image/png'), { width: 1242, height: 1411 })
  assert.deepEqual(imageSize(jpeg(800, 600), 'image/jpeg'), { width: 800, height: 600 })
  assert.deepEqual(imageSize(webp(), 'image/webp'), { width: 800, height: 600 })
  const U = 'https://scontent.fbcdn.net/a.png'
  const ok = await downloadImage(U, { fetchImpl: fakeFetch({ [U]: { body: png(10, 20) } }) })
  assert.deepEqual([ok.mime, ok.ext, ok.width, ok.height, ok.sha256.length], ['image/png', 'png', 10, 20, 64])
  await assert.rejects(downloadImage(U, { fetchImpl: fakeFetch({ [U]: { body: Buffer.from('<html>login</html>') } }) }), (e) => e.code === 'not_image')
  await assert.rejects(downloadImage(U, { fetchImpl: fakeFetch({ [U]: { status: 403 } }) }), (e) => e.code === 'expired')
  await assert.rejects(downloadImage(U, { fetchImpl: fakeFetch({ [U]: { body: Buffer.alloc(6 * 1024 * 1024, 1) } }) }), (e) => e.code === 'too_big')
  // Una redirección a otro servidor se corta antes de pedirlo
  const log = []
  const redir = fakeFetch({ [U]: { status: 302, headers: { location: 'https://evil.com/x.png' } } }, log)
  await assert.rejects(downloadImage(U, { fetchImpl: redir }), (e) => e.code === 'host_not_allowed')
  assert.ok(!log.some(([u]) => u.includes('evil.com')))
  assert.equal(await probeImage('https://evil.com/a.jpg', { fetchImpl: redir }), 'external')
  assert.equal(await probeImage(U, { fetchImpl: fakeFetch({ [U]: { status: 206, body: png(1, 1) } }) }), 'ok')
  assert.equal(await probeImage(U, { fetchImpl: fakeFetch({ [U]: { status: 200, body: Buffer.from('<!doctype html>') } }) }), 'broken')
})

// ---- Importador con base, Storage y Meta simulados ---------------------------------------------
function world() {
  const key = parseTokenKey(KEY)
  const db = { items: new Map(), cands: new Map(), images: new Map(), links: new Map(), storage: new Map(), products: [], uploads: 0 }
  const repo = {
    db,
    getConnection: async () => ({ id: 'c1', page_id: 'P', status: 'connected' }),
    getSecrets: async () => ({ page_token: encryptSecret('EAAPAGE', key, 'page-token:P'), user_token: encryptSecret('EAAUSER', key, 'user-token:P') }),
    getCandidate: async (id) => (db.cands.has(id) ? { ...db.cands.get(id) } : null),
    getSourceItem: async (id) => db.items.get(id) || null,
    getGalleryItems: async (ids) => ids.map((i) => db.items.get(i)).filter((x) => x?.source === 'photo'),
    getMediaImage: async (itemId, mediaId) => { const sha = db.links.get(`${itemId}|${mediaId}`); return sha ? db.images.get(sha) : null },
    getImage: async (sha) => db.images.get(sha) || null,
    uploadImage: async (path, buf) => { if (db.storage.has(path)) return false; db.uploads++; db.storage.set(path, buf); return true },
    storageHas: async (path) => db.storage.has(path),
    reuploadImage: async (path, buf) => { db.reuploads = (db.reuploads || 0) + 1; db.storage.set(path, buf) },
    publicUrl: (path) => `https://x.supabase.co/storage/v1/object/public/product-images/${path}`,
    insertImage: async (row) => { if (!db.images.has(row.sha256)) db.images.set(row.sha256, row); return db.images.get(row.sha256) },
    linkMediaImage: async (itemId, mediaId, sha) => db.links.set(`${itemId}|${mediaId}`, sha),
    importCandidate: async (id, images, _email, plain) => {
      const c = db.cands.get(id)
      db.plain = plain
      if (c.status === 'imported' && c.product_id) return { product_id: c.product_id, already: true }
      if (c.status !== 'ready') throw new Error('candidate_not_ready')
      const pid = uuid(9000 + db.products.length)
      db.products.push({ id: pid, name: c.name, images, is_active: false, stock: c.stock, description: c.description_emojis === false ? plain : c.description })
      Object.assign(c, { status: 'imported', product_id: pid, selected: false })
      return { product_id: pid, already: false }
    },
    updateCandidate: async (id, patch) => Object.assign(db.cands.get(id), patch),
  }
  return repo
}
const photoUrl = (id) => `https://scontent.fbcdn.net/${id}.jpg?oh=1`
const graphFake = (calls = []) => ({
  photoImages: async (id) => { calls.push(['photo', id]); return { src: `https://scontent.fbcdn.net/${id}-fresh.jpg`, width: 1242, height: 1411 } },
  product: async (id, token, fields) => { calls.push(['product', id, token]); return { id, image_url: 'https://scontent.fbcdn.net/c1.jpg', images: ['https://scontent.fbcdn.net/c2.jpg', 'https://scontent.fbcdn.net/rota.jpg'], additional_image_urls: ['https://otra-tienda.com/c3.jpg'] } },
})

test('Importar: crea el borrador con SOLO las imágenes elegidas, en su orden; la misma foto se sube una sola vez', async () => {
  const repo = world()
  const post = { id: uuid(1), connection_id: 'c1', source: 'post', external_id: 'P_1', media: ['f1', 'f2', 'f3', 'f4'].map((id) => ({ id, type: 'photo', src: photoUrl(id) })) }
  repo.db.items.set(post.id, post)
  repo.db.cands.set(uuid(11), { id: uuid(11), source_item_id: post.id, status: 'ready', name: 'Te Amo, Mamá', stock: 2, photo_ids: ['f3', 'f1'], description: '💖Para mamá\n\n✨Tapa dura', description_emojis: true })
  repo.db.cands.set(uuid(12), { id: uuid(12), source_item_id: post.id, status: 'ready', name: 'Te Amo, Papá', stock: 0, photo_ids: ['f1'], description: '💙Para papá\n\n✨Tapa dura', description_emojis: false })
  const log = []
  const fetchImpl = fakeFetch({ [photoUrl('f1')]: { body: png(10, 10, 1) }, [photoUrl('f3')]: { body: png(10, 10, 3) } }, log)
  const r = await importCandidates({ cfg, repo, graph: graphFake(), user: USER, ids: [uuid(11), uuid(12)], fetchImpl })
  assert.deepEqual(r.results.map((x) => [x.ok, x.images]), [[true, 2], [true, 1]])
  assert.deepEqual(r.remaining, [])
  assert.equal(repo.db.uploads, 2, 'f3 y f1: la f1 del segundo producto se reutiliza')
  // V7-M5b (punto 3): el archivo lleva el nombre del producto y su número de foto (sin tildes)
  assert.deepEqual([...repo.db.storage.keys()].sort(), ['products/meta/Te Amo Mama01.png', 'products/meta/Te Amo Mama02.png'])
  assert.ok(!log.some(([u]) => /f2|f4/.test(u)), 'las fotos no elegidas ni se descargan')
  const [p1, p2] = repo.db.products
  assert.deepEqual([p1.is_active, p1.stock, p1.images.length], [false, 2, 2])
  assert.match(p1.images[0], /products\/meta\/Te Amo Mama01\.png$/, 'la primera elegida (f3) es la principal')
  assert.equal(p2.images[0], p1.images[1], 'misma foto, mismo archivo')
  // V7-M5d (punto 4): con emojis tal cual; «Sin emojis» → sin emojis y con los mismos saltos de línea
  assert.deepEqual([p1.description, p2.description], ['💖Para mamá\n\n✨Tapa dura', 'Para papá\n\nTapa dura'])
  // Repetir no duplica
  const again = await importCandidates({ cfg, repo, graph: graphFake(), user: USER, ids: [uuid(11)], fetchImpl })
  assert.deepEqual([again.results[0].already, repo.db.products.length, repo.db.uploads], [true, 2, 2])
})

test('M5e: producto eliminado en Productos → se vuelve a importar reutilizando las mismas fotos (sin duplicarlas)', async () => {
  const repo = world()
  const post = { id: uuid(1), connection_id: 'c1', source: 'post', external_id: 'P_1', media: ['f1', 'f3'].map((id) => ({ id, type: 'photo', src: photoUrl(id) })) }
  repo.db.items.set(post.id, post)
  repo.db.cands.set(uuid(11), { id: uuid(11), source_item_id: post.id, status: 'ready', name: 'Cami el Camaleón Colorido', stock: 2, photo_ids: ['f3', 'f1'], description: 'd' })
  const fetchImpl = fakeFetch({ [photoUrl('f1')]: { body: png(10, 10, 1) }, [photoUrl('f3')]: { body: png(10, 10, 3) } }, [])
  await importCandidates({ cfg, repo, graph: graphFake(), user: USER, ids: [uuid(11)], fetchImpl })
  const files = [...repo.db.storage.keys()].sort()
  // se elimina el producto: la base de datos devuelve la ficha a «Listos para importar» (migración 028)
  Object.assign(repo.db.cands.get(uuid(11)), { status: 'ready', product_id: null, imported_at: '2026-12-17T10:00:00Z', description: 'Texto corregido' })
  repo.db.products.length = 0
  const r = await importCandidates({ cfg, repo, graph: graphFake(), user: USER, ids: [uuid(11)], fetchImpl })
  assert.deepEqual([r.results[0].ok, repo.db.uploads, [...repo.db.storage.keys()].sort()], [true, 2, files], 'ni una foto nueva')
  assert.equal(repo.db.products[0].images[0], repo.publicUrl(files.find((f) => /01\.png$/.test(f))))
  // si alguien borró a mano un archivo del Storage, se vuelve a subir con el MISMO nombre
  repo.db.storage.delete(files[0])
  Object.assign(repo.db.cands.get(uuid(11)), { status: 'ready', product_id: null })
  repo.db.products.length = 0
  const r2 = await importCandidates({ cfg, repo, graph: graphFake(), user: USER, ids: [uuid(11)], fetchImpl })
  assert.deepEqual([r2.results[0].ok, repo.db.uploads, repo.db.reuploads, [...repo.db.storage.keys()].sort()], [true, 2, 1, files])
})

test('M5f: foto ya copiada pero borrada del Storage (producto eliminado «con sus fotos») → otra ficha nueva la vuelve a subir con el mismo nombre', async () => {
  const repo = world()
  const post = { id: uuid(1), connection_id: 'c1', source: 'post', external_id: 'P_1', media: [{ id: 'f1', type: 'photo', src: photoUrl('f1') }] }
  repo.db.items.set(post.id, post)
  repo.db.cands.set(uuid(11), { id: uuid(11), source_item_id: post.id, status: 'ready', name: 'Tren de madera', stock: 1, photo_ids: ['f1'] })
  repo.db.cands.set(uuid(12), { id: uuid(12), source_item_id: post.id, status: 'ready', name: 'Tren de juguete', stock: 1, photo_ids: ['f1'] })
  const fetchImpl = fakeFetch({ [photoUrl('f1')]: { body: png(10, 10, 1) } }, [])
  await importCandidates({ cfg, repo, graph: graphFake(), user: USER, ids: [uuid(11)], fetchImpl })
  const [file] = [...repo.db.storage.keys()]
  repo.db.storage.delete(file) // se borró del Storage, pero sigue el registro de la foto copiada
  const r = await importCandidates({ cfg, repo, graph: graphFake(), user: USER, ids: [uuid(12)], fetchImpl })
  assert.equal(r.results[0].ok, true)
  assert.deepEqual([...repo.db.storage.keys()], [file], 'el mismo nombre: no queda una dirección rota')
  assert.equal(repo.db.products[1].images[0], repo.publicUrl(file))
})

test('Importar: dirección vencida → se pide la vigente a Meta; foto que falla → importa igual y avisa; ficha no lista → no', async () => {
  const repo = world()
  const post = { id: uuid(1), connection_id: 'c1', source: 'post', external_id: 'P_1', media: [{ id: 'f1', type: 'photo', src: photoUrl('f1') }, { id: 'f2', type: 'photo', src: photoUrl('f2') }] }
  repo.db.items.set(post.id, post)
  repo.db.cands.set(uuid(11), { id: uuid(11), source_item_id: post.id, status: 'ready', name: 'A', photo_ids: ['f1', 'f2', 'f9'] })
  repo.db.cands.set(uuid(12), { id: uuid(12), source_item_id: post.id, status: 'incomplete', name: 'B', photo_ids: [] })
  const calls = []
  const fetchImpl = fakeFetch({ [photoUrl('f1')]: { status: 403 }, 'https://scontent.fbcdn.net/f1-fresh.jpg': { body: jpeg(800, 600) }, [photoUrl('f2')]: { body: Buffer.from('<html>') }, 'https://scontent.fbcdn.net/f2-fresh.jpg': { body: Buffer.from('<html>') } })
  const r = await importCandidates({ cfg, repo, graph: graphFake(calls), user: USER, ids: [uuid(11), uuid(12)], fetchImpl })
  assert.deepEqual(calls.filter((c) => c[0] === 'photo').map((c) => c[1]), ['f1', 'f2'])
  assert.equal(r.results[0].images, 1)
  assert.equal(r.results[0].warnings.length, 2, 'f2 no es imagen y f9 ya no está en la publicación')
  assert.match(repo.db.cands.get(uuid(11)).import_error, /Imagen 2/)
  assert.deepEqual([r.results[1].ok, repo.db.products.length], [false, 1])
})

test('Importar: fotos de la galería de la página («g:») y del catálogo', async () => {
  const repo = world()
  const gal = { id: uuid(50), source: 'photo', external_id: '7001', media: [{ id: '7001', type: 'photo', src: photoUrl('g7001') }] }
  const cat = { id: uuid(2), connection_id: 'c1', source: 'catalog', external_id: '900', media: [{ id: catalogMediaId('900', 'https://scontent.fbcdn.net/c1.jpg'), type: 'photo', src: 'https://scontent.fbcdn.net/c1.jpg?viejo' }] }
  repo.db.items.set(gal.id, gal)
  repo.db.items.set(cat.id, cat)
  repo.db.cands.set(uuid(21), { id: uuid(21), source_item_id: cat.id, status: 'ready', name: 'Libro catálogo', photo_ids: [cat.media[0].id, `g:${gal.id}`] })
  const fetchImpl = fakeFetch({ 'https://scontent.fbcdn.net/c1.jpg?viejo': { status: 404 }, 'https://scontent.fbcdn.net/c1.jpg': { body: webp() }, [photoUrl('g7001')]: { body: png(5, 5) } })
  const calls = []
  const r = await importCandidates({ cfg, repo, graph: graphFake(calls), user: USER, ids: [uuid(21)], fetchImpl })
  assert.equal(r.results[0].images, 2)
  assert.deepEqual(calls[0].slice(0, 3), ['product', '900', 'EAAUSER'], 'el catálogo usa el token de usuario')
  assert.equal(repo.db.links.get(`${gal.id}|7001`).length, 64, 'la foto de la galería queda registrada para reutilizarse')
})

test('Importar: corta a los ~4,5 s y devuelve las que faltan', async () => {
  const repo = world()
  const post = { id: uuid(1), connection_id: 'c1', source: 'post', external_id: 'P_1', media: [] }
  repo.db.items.set(post.id, post)
  const ids = [1, 2, 3, 4].map((n) => { repo.db.cands.set(uuid(n + 100), { id: uuid(n + 100), source_item_id: post.id, status: 'ready', name: `P${n}`, photo_ids: [] }); return uuid(n + 100) })
  let t = 0
  const r = await importCandidates({ cfg, repo, graph: graphFake(), user: USER, ids, clock: () => (t += 2000), fetchImpl: fakeFetch({}) })
  // el reloj avanza 2 s por consulta: arranca en 2 s y procesa mientras pasen menos de 4,5 s (2 → 4 → 6 → corta)
  assert.equal(r.results.length, 3)
  assert.deepEqual(r.remaining, ids.slice(3))
})

test('Actualizar fotos del catálogo (solo relacionados): junta todas, quita las rotas y cuenta de qué campo vino cada una', async () => {
  const repo = world()
  const items = [{ id: uuid(2), external_id: '900', media: [{ id: 'viejo' }], extra: {} }]
  const updates = []
  Object.assign(repo, {
    relevantCatalogItems: async (cid, after) => (after ? [] : items),
    updateItemPhotos: async (id, patch, changed) => updates.push({ id, patch, changed }),
  })
  const fetchImpl = fakeFetch({ 'https://scontent.fbcdn.net/c1.jpg': { status: 206, body: jpeg(1, 1) }, 'https://scontent.fbcdn.net/c2.jpg': { status: 206, body: png(1, 1) }, 'https://scontent.fbcdn.net/rota.jpg': { status: 200, body: Buffer.from('<html>') } })
  const r = await refreshCatalogPhotos({ cfg, repo, graph: graphFake(), fetchImpl })
  assert.deepEqual([r.processed, r.photos, r.broken, r.external, r.done], [1, 3, 1, 1, true])
  assert.deepEqual(r.fields, { image_url: 1, images: 1, additional_image_urls: 1 })
  const media = updates[0].patch.media
  assert.deepEqual(media.map((m) => m.src.split('/').pop()), ['c1.jpg', 'c2.jpg', 'c3.jpg'])
  assert.equal(media[2].external, true, 'otro servidor: se muestra pero no se podrá importar')
  assert.equal(updates[0].changed, true)
})

test('Selección para importar y enlace de Marketplace', async () => {
  const repo = world()
  const sel = []
  Object.assign(repo, {
    setSelected: async (ids, v) => { sel.push([ids.length, v]); return ids.length },
    findReadyCandidateIds: async () => [uuid(1), uuid(2)],
    setMarketplaceUrl: async (id, url) => (repo.db.mk = url),
  })
  assert.equal((await setSelection({ cfg, repo, ids: [uuid(1), 'malo'], selected: true })).changed, 1)
  assert.equal((await selectByQuery({ cfg, repo, source: 'post', reviewed: 'all', q: '' })).changed, 2)
  await assert.rejects(selectByQuery({ cfg, repo, source: 'raro' }), (e) => e.code === 'bad_request')
  assert.equal(normalizeMarketplaceUrl('https://web.facebook.com/marketplace/item/1234567890123/?ref=x'), 'https://www.facebook.com/marketplace/item/1234567890123/')
  assert.equal(normalizeMarketplaceUrl(''), null)
  for (const bad of ['https://evil.com/marketplace/item/123456', 'https://www.facebook.com/gardenia', 'http://www.facebook.com/marketplace/item/123456/']) assert.equal(normalizeMarketplaceUrl(bad), undefined, bad)
  repo.db.items.set(uuid(3), { id: uuid(3), connection_id: 'c1', source: 'catalog' })
  await setMarketplaceUrl({ cfg, repo, itemId: uuid(3), url: 'https://m.facebook.com/marketplace/item/555555/' })
  assert.equal(repo.db.mk, 'https://www.facebook.com/marketplace/item/555555/')
  await assert.rejects(setMarketplaceUrl({ cfg, repo, itemId: uuid(3), url: 'https://facebook.com/' }), (e) => e.status === 422)
})

test('Nombre de archivo de las fotos: nombre del producto + número, sin tildes; si ya existe, (2)', async () => {
  const { productFileName } = await import('../netlify/lib/meta/importer.mjs')
  assert.equal(productFileName('El Viejo Mc Donald Tiene una Granja', 1, 'jpg'), 'El Viejo Mc Donald Tiene una Granja01.jpg')
  assert.equal(productFileName('Fábulas: Muñecos & Niños 🧸', 3, 'png'), 'Fabulas Munecos Ninos03.png')
  assert.equal(productFileName('', 12, 'webp', 2), 'Producto12 (2).webp')
  assert.ok(productFileName('x'.repeat(300), 1, 'jpg').length <= 80 + 7)
})
