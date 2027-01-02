// V7 · F8 — AVIF → WebP al subir y redes sociales de la cabecera.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { needsConversion, convertedName, toCompatibleImage } from '../src/lib/imageCompat.js'

test('AVIF se detecta por tipo o por extensión; los demás formatos no se tocan', async () => {
  assert.equal(needsConversion({ type: 'image/avif', name: 'x.bin' }), true)
  assert.equal(needsConversion({ type: '', name: '1788503874184-aprendizaje.AVIF' }), true)
  for (const f of [{ type: 'image/jpeg', name: 'juguetes.jpg' }, { type: 'image/png', name: 'a.png' }, { type: 'image/webp', name: 'a.webp' }, { type: 'image/gif', name: 'a.gif' }]) {
    assert.equal(needsConversion(f), false, f.name)
  }
  const jpg = { type: 'image/jpeg', name: 'juguetes.jpg' }
  assert.equal(await toCompatibleImage(jpg), jpg, 'un JPG se sube tal cual')
})

test('nombre del archivo convertido', () => {
  assert.equal(convertedName('libros.avif', 'webp'), 'libros.webp')
  assert.equal(convertedName('Fábulas de Granja.AVIF', 'jpg'), 'Fábulas de Granja.jpg')
  assert.equal(convertedName('sin-extension', 'webp'), 'sin-extension.webp')
  assert.equal(convertedName('', 'webp'), 'imagen.webp')
})

test('redes de la cabecera: solo las configuradas, en orden Facebook, TikTok, YouTube, Instagram', async () => {
  const { configuredSocialKeys, HEADER_SOCIAL_ORDER, SOCIAL_KEYS } = await import('../src/lib/socialLinks.js')
  const all = { social_facebook_url: 'https://facebook.com/t', social_instagram_url: 'https://instagram.com/t', social_tiktok_url: 'https://tiktok.com/@t', social_youtube_url: 'https://youtube.com/@t' }
  assert.deepEqual(configuredSocialKeys(all, HEADER_SOCIAL_ORDER), ['social_facebook_url', 'social_tiktok_url', 'social_youtube_url', 'social_instagram_url'])
  assert.deepEqual(configuredSocialKeys(all), SOCIAL_KEYS, 'el pie conserva su orden')
  assert.deepEqual(configuredSocialKeys({ social_tiktok_url: 'https://tiktok.com/@t', social_facebook_url: '  ', social_youtube_url: null }, HEADER_SOCIAL_ORDER), ['social_tiktok_url'])
  assert.deepEqual(configuredSocialKeys({}, HEADER_SOCIAL_ORDER), [])
})
