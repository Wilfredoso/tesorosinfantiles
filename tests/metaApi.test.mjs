// V7-M1 — Cliente del navegador para las funciones de Meta: solo manda el JWT y nunca recibe tokens.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { callMetaFunction, parseFunctionResponse, metaResultMessage, connectionView, MetaApiError } from '../src/lib/metaApi.js'

const client = (jwt) => ({ auth: { getSession: async () => ({ data: { session: jwt ? { access_token: jwt } : null } }) } })

test('Envía el JWT de la sesión como Bearer a /.netlify/functions/<nombre>', async () => {
  let seen = null
  const fetchImpl = async (url, init) => { seen = { url, init }; return new Response(JSON.stringify({ configured: true }), { status: 200 }) }
  const r = await callMetaFunction('meta-connection', { query: 'check=1' }, { client: client('JWT1'), fetchImpl })
  assert.deepEqual(r, { configured: true })
  assert.equal(seen.url, '/.netlify/functions/meta-connection?check=1')
  assert.equal(seen.init.headers.Authorization, 'Bearer JWT1')
  assert.equal(seen.init.method, 'GET')
})

test('Sin sesión, sin funciones (index.html) o con error del servidor → MetaApiError con código', async () => {
  await assert.rejects(callMetaFunction('x', {}, { client: client(null), fetchImpl: async () => null }), (e) => e.code === 'no_session')
  await assert.rejects(parseFunctionResponse(new Response('<!doctype html>', { status: 200 })), (e) => e instanceof MetaApiError && e.code === 'functions_unavailable')
  await assert.rejects(parseFunctionResponse(new Response(JSON.stringify({ error: 'not_allowed', message: 'No' }), { status: 403 })), (e) => e.code === 'not_allowed' && e.status === 403)
  await assert.rejects(callMetaFunction('x', {}, { client: client('J'), fetchImpl: async () => { throw new TypeError('fail') } }), (e) => e.code === 'network')
})

test('Mensajes al volver de Facebook y estado de la vista', () => {
  assert.equal(metaResultMessage('connected').type, 'success')
  assert.equal(metaResultMessage('denied').type, 'warning')
  assert.match(metaResultMessage('state_expired').text, /10 minutos/)
  assert.equal(metaResultMessage('raro').type, 'error')
  assert.equal(metaResultMessage(null), null)
  assert.equal(connectionView({ configured: false }).key, 'not_configured')
  assert.equal(connectionView({ configured: true, connection: null }).key, 'disconnected')
  assert.equal(connectionView({ configured: true, connection: { status: 'connected', missingScopes: [] } }).key, 'connected')
  assert.equal(connectionView({ configured: true, connection: { status: 'connected', missingScopes: ['pages_read_user_content'] } }).key, 'partial')
  assert.equal(connectionView({ configured: true, connection: { status: 'reconnect' } }).key, 'reconnect')
})
