import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cuenta } from '../server/cuenta.js'

function respuesta() {
  return { statusCode: 0, datos: null, setHeader() {}, status(s) { this.statusCode = s; return this }, json(d) { this.datos = d; return this } }
}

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
