import test from 'node:test'
import assert from 'node:assert/strict'
import { contadorVisible, limpiarVisita } from './traficoCapta.js'
import { registrarTrafico } from '../server/trafico.js'

const id = '11111111-1111-4111-8111-111111111111'
const visita = { id, sesion: id, visitante: id, pantalla: 'checkout', negocio: 'totta', dispositivo: 'celular', segundos: 20, activo: true }
function entorno(t) {
  for (const [clave, valor] of Object.entries({ CAPTA_SUPABASE_URL: 'https://base.invalid', CAPTA_SUPABASE_WRITE_API_KEY: 'clave-de-prueba' })) {
    const anterior = process.env[clave]
    process.env[clave] = valor
    t.after(() => { if (anterior === undefined) delete process.env[clave]; else process.env[clave] = anterior })
  }
}
test('solo transmite datos anónimos y descarta cualquier campo de formulario', () => {
  const limpio = limpiarVisita({ ...visita, telefono: 'privado', email: 'privado', busqueda: 'privada', direccion: 'privada' })
  assert.deepEqual(Object.keys(limpio), ['p_id','p_sesion','p_visitante','p_pantalla','p_negocio','p_dispositivo','p_segundos','p_activo'])
  assert.equal(limpio.p_pantalla, 'checkout')
})
test('rechaza pantallas desconocidas, identificadores rotos y tiempos inválidos', () => {
  for (const cambio of [{ id: 'falso' }, { pantalla: 'dato-privado' }, { segundos: -1 }, { segundos: Infinity }, { segundos: 999999 }, { negocio: 'totta?telefono=privado' }, { activo: 'si' }]) {
    assert.equal(limpiarVisita({ ...visita, ...cambio }), null)
  }
})
test('el tiempo visible no cuenta los minutos en segundo plano ni duplica arranques', () => {
  let reloj = 0
  const c = contadorVisible(() => reloj)
  c.iniciar(); reloj = 10000; c.iniciar(); c.pausar()
  reloj = 200000; assert.equal(c.segundos(), 10)
  c.iniciar(); reloj += 5000; c.pausar(); c.pausar()
  assert.equal(c.segundos(), 15)
})
test('el evento válido se registra por la función privada y no puede leer estadísticas', async (t) => {
  entorno(t)
  t.mock.method(globalThis, 'fetch', async (url, opciones) => {
    assert.equal(url, 'https://base.invalid/rest/v1/rpc/capta_registrar_trafico')
    assert.deepEqual(JSON.parse(opciones.body), limpiarVisita(visita))
    return new Response(null, { status: 204 })
  })
  const res = { setHeader() {}, status(n) { this.codigo = n; return this }, end() {}, json() {} }
  await registrarTrafico({ method: 'POST', body: visita, headers: {} }, res)
  assert.equal(res.codigo, 204)
  await registrarTrafico({ method: 'GET', headers: {} }, res)
  assert.equal(res.codigo, 405)
})
test('una caída de medición no se propaga al proceso del pedido', async (t) => {
  entorno(t)
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('sin conexión') })
  const res = { setHeader() {}, status(n) { this.codigo = n; return this }, end() {}, json() {} }
  await registrarTrafico({ method: 'POST', body: visita, headers: {} }, res)
  assert.equal(res.codigo, 503)
})
