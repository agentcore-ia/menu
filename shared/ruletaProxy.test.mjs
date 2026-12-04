import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cuenta, celularDeLaSesion } from '../server/cuenta.js'
import { SupabaseOrderRepository } from '../server/repositories/supabaseOrderRepository.js'

function respuesta() {
  return { statusCode: 0, datos: null, setHeader() {}, status(s) { this.statusCode = s; return this }, json(d) { this.datos = d; return this } }
}

test('registrar el celular social reenvía el vínculo, sin pedir ni verificar un código', async (t) => {
  const peticiones = []
  t.mock.method(globalThis, 'fetch', async (_url, opciones) => {
    peticiones.push(JSON.parse(opciones.body))
    return Response.json({ token: 'c'.repeat(64), cliente: { telefono: '5492346000000', telefonoVerificado: false } })
  })
  const res = respuesta()
  await cuenta({ method: 'POST', headers: {}, body: { accion: 'oauth_registrar_celular', telefono: '2346000000', vinculo: 'v'.repeat(32) } }, res)
  assert.equal(res.statusCode, 200)
  assert.deepEqual(peticiones, [{ accion: 'oauth_registrar_celular', telefono: '2346000000', vinculo: 'v'.repeat(32) }])
  assert.equal(res.datos.cliente.telefonoVerificado, false)
})

test('una sesión pendiente no habilita puntos ni beneficios, aunque incluya un celular válido', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ cliente: { telefono: '5492346000000', telefonoVerificado: false } }))
  assert.equal(await celularDeLaSesion('c'.repeat(64)), null)
})

test('durante la contingencia acepta el celular declarado de una sesión habilitada por el servidor', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ cliente: { telefono: '5492346000000', telefonoVerificado: false, beneficiosHabilitados: true } }))
  assert.equal(await celularDeLaSesion('c'.repeat(64)), '5492346000000')
})

test('el registro sin código envía celular y nombre, sin fabricar una verificación', async (t) => {
  let enviado
  t.mock.method(globalThis, 'fetch', async (_url, opciones) => {
    enviado = JSON.parse(opciones.body)
    return Response.json({ token: 'c'.repeat(64), cliente: { telefonoVerificado: false, beneficiosHabilitados: true } })
  })
  const res = respuesta()
  await cuenta({ method: 'POST', headers: {}, body: { accion: 'registrar_sin_codigo', telefono: '2346000000', nombre: 'Ana', telefonoVerificado: true } }, res)
  assert.equal(res.statusCode, 200)
  assert.deepEqual(enviado, { accion: 'registrar_sin_codigo', telefono: '2346000000', nombre: 'Ana' })
})

test('las sesiones verificadas anteriores conservan acceso a beneficios', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ cliente: { telefono: '5492346000000' } }))
  assert.equal(await celularDeLaSesion('b'.repeat(64)), '5492346000000')
})

test('no se puede aplicar ni un cupón público con el celular declarado sin verificar', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ cliente: { telefono: '5492346000000', telefonoVerificado: false } }))
  const repo = Object.create(SupabaseOrderRepository.prototype)
  repo.cuponDeCapta = async () => ({ id: 'publico', exclusivo: false, activo: true })
  repo.request = async () => { throw new Error('No debe consultar saldo ni consumos antes de verificar') }
  const r = await repo.evaluarCuponDeCapta({ codigo: 'PUBLICO', telefono: '2346000000', sesionCapta: 'c'.repeat(64), desdeVitrina: true })
  assert.equal(r.ok, false)
  assert.match(r.motivo, /Verificá tu celular/)
})

test('se puede girar con registro pendiente, sin sesión verificada, y con la IP de la conexión', async (t) => {
  let enviado
  t.mock.method(globalThis, 'fetch', async (_url, opciones) => {
    enviado = opciones
    return new Response(JSON.stringify({ ok: true, vale: 'a'.repeat(48) }), { status: 200 })
  })
  const res = respuesta()
  await cuenta({ method: 'POST', headers: { 'x-forwarded-for': '192.0.2.1, 192.0.2.2', 'x-capta-ip': 'no-confiar' }, body: { accion: 'girar_anonimo', telefono: '2346000000', nombre: 'Prueba', premio: 'inventado' } }, res)
  assert.equal(res.statusCode, 200)
  assert.equal(enviado.headers['x-capta-ip'], '192.0.2.1')
  assert.equal(enviado.headers.Authorization, undefined)
  assert.equal(JSON.parse(enviado.body).premio, undefined)
  assert.equal(JSON.parse(enviado.body).accion, 'girar_anonimo')
})

test('sin nombre y celular no se inicia el giro', async () => {
  const res = respuesta()
  await cuenta({ method: 'POST', headers: {}, body: { accion: 'girar_anonimo' } }, res)
  assert.equal(res.statusCode, 400)
})

test('para guardar el premio se envían el vale y la sesión verificada, nunca un cupón elegido por el navegador', async (t) => {
  let enviado
  t.mock.method(globalThis, 'fetch', async (_url, opciones) => {
    enviado = opciones
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  })
  const token = 'b'.repeat(64)
  const valeRuleta = 'a'.repeat(48)
  const res = respuesta()
  await cuenta({ method: 'POST', headers: { authorization: `Bearer ${token}` }, body: { accion: 'canjear_vale', valeRuleta, cupon_id: 'otro' } }, res)
  assert.equal(enviado.headers.Authorization, `Bearer ${token}`)
  assert.deepEqual(JSON.parse(enviado.body), { accion: 'canjear_vale', valeRuleta })
  assert.equal(res.statusCode, 200)
})
