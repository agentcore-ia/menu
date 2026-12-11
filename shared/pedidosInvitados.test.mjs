import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guardarSeguimientoPedido, consultarPedidosGuardados, resumenesDePedidosGuardados, unirPedidosDeCuentaYDispositivo } from '../src/pedidoActivo.js'
import { guardarSesion, leerSesion, refrescarSesionGuardada, borrarSesion } from '../src/sesionCapta.js'
import { cuentaPuedeUsarBeneficios } from './beneficiosCuenta.js'
import { pedidoActivo } from '../server/pedidoActivo.js'

const uno = '11111111-1111-4111-8111-111111111111'
const dos = '22222222-2222-4222-8222-222222222222'
const resumen = (token, estado = 'Pedido recibido') => ({ numero: token === uno ? 1 : 2, local: 'Totta', fecha: new Date().toISOString(), total: 7000, estado, terminado: false, seguimiento: `https://seguimiento.capta.ar/seguimiento/${token}` })
function navegador(t) {
  const datos = new Map()
  const anterior = globalThis.window
  t.after(() => { if (anterior === undefined) delete globalThis.window; else globalThis.window = anterior })
  globalThis.window = { localStorage: { getItem: (k) => datos.get(k) || null, setItem: (k, v) => datos.set(k, v), removeItem: (k) => datos.delete(k) }, dispatchEvent() {} }
  return datos
}

test('sin cuenta conserva el pedido al volver y actualiza el estado por su enlace', async (t) => {
  navegador(t)
  guardarSeguimientoPedido(uno, resumen(uno))
  assert.equal(leerSesion(), null)
  assert.equal(resumenesDePedidosGuardados()[0].numero, 1)
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, `/api/delivery/pedido-activo?token=${uno}`)
    return Response.json(resumen(uno, 'En preparación'))
  })
  assert.equal((await consultarPedidosGuardados())[0].estado, 'En preparación')
  assert.equal(resumenesDePedidosGuardados()[0].estado, 'En preparación')
})

test('consulta todos los pedidos y solo elimina los terminados; una caída conserva el seguimiento', async (t) => {
  navegador(t)
  guardarSeguimientoPedido(uno, resumen(uno))
  guardarSeguimientoPedido(dos, resumen(dos))
  t.mock.method(globalThis, 'fetch', async (url) => url.includes(uno) ? Response.json({ terminado: true }) : new Response('', { status: 502 }))
  assert.deepEqual((await consultarPedidosGuardados()).map((p) => p.numero), [2])
  assert.deepEqual(resumenesDePedidosGuardados().map((p) => p.numero), [2])
})

test('los enlaces guardados antes del cambio también se recuperan, sin cuenta ni datos del teléfono', async (t) => {
  const datos = navegador(t)
  datos.set('capta-pedidos-seguimiento', JSON.stringify([{ token: uno, at: Date.now() }]))
  t.mock.method(globalThis, 'fetch', async () => Response.json(resumen(uno)))
  assert.equal((await consultarPedidosGuardados())[0].numero, 1)
  assert.equal(resumenesDePedidosGuardados()[0].numero, 1)
})

test('una cuenta sin historial sigue viendo sus pedidos del dispositivo sin duplicar los que ya tiene', () => {
  assert.equal(unirPedidosDeCuentaYDispositivo([], [resumen(uno)]).length, 1)
  assert.equal(unirPedidosDeCuentaYDispositivo([resumen(uno)], [resumen(uno), resumen(dos)]).length, 2)
})

test('actualiza permisos antiguos y permite beneficios sin marcar el celular como verificado', async (t) => {
  navegador(t)
  const token = 'a'.repeat(64)
  guardarSesion({ token, cliente: { telefonoVerificado: false, beneficiosHabilitados: false } })
  t.mock.method(globalThis, 'fetch', async (_url, opciones) => {
    assert.equal(opciones.method, 'GET')
    assert.equal(opciones.headers.Authorization, `Bearer ${token}`)
    return Response.json({ cliente: { telefonoVerificado: false, beneficiosHabilitados: true } })
  })
  const sesion = await refrescarSesionGuardada(token)
  assert.equal(cuentaPuedeUsarBeneficios(sesion.cliente), true)
  assert.equal(leerSesion().cliente.telefonoVerificado, false)
  assert.equal(leerSesion().cliente.beneficiosHabilitados, true)
})

test('una respuesta tardía no restaura la sesión después de salir de la cuenta', async (t) => {
  navegador(t)
  const token = 'a'.repeat(64)
  guardarSesion({ token, cliente: {} })
  t.mock.method(globalThis, 'fetch', async () => { borrarSesion(); return Response.json({ cliente: { beneficiosHabilitados: true } }) })
  assert.equal(await refrescarSesionGuardada(token), null)
  assert.equal(leerSesion(), null)
})

test('una sesión rechazada no recibe permisos nuevos', async (t) => {
  navegador(t)
  const token = 'a'.repeat(64)
  guardarSesion({ token, cliente: { telefonoVerificado: false } })
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 401 }))
  await assert.rejects(refrescarSesionGuardada(token), { status: 401 })
  assert.equal(cuentaPuedeUsarBeneficios(leerSesion().cliente), false)
})

test('el resumen público muestra verificando pago sin requerir cuenta ni exponer datos personales', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ order: { id: uno, order_number: 1, total: 7000, status: 'pendiente_pago', created_at: new Date().toISOString(), restaurants: { name: 'Totta', slug: 'totta' }, customer_phone: 'privado' }, transferencia: { manual: true, avisadaAt: new Date().toISOString() } }))
  const res = { setHeader() {}, status(n) { this.codigo = n; return this }, json(datos) { this.datos = datos; return this } }
  await pedidoActivo({ method: 'GET', query: { token: uno } }, res)
  assert.equal(res.datos.estado, 'Verificando pago')
  assert.equal(res.datos.total, 7000)
  assert.equal(res.datos.customer_phone, undefined)
})
