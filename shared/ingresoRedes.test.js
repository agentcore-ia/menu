import test from 'node:test'
import assert from 'node:assert/strict'
import { leerVueltaDeRed, mensajeDeErrorDeRed, urlParaEntrarCon } from './ingresoRedes.js'

test('la ida vuelve a la misma pagina, sin el #', () => {
  const u = new URL(urlParaEntrarCon('google', 'https://capta.ar/?vista=perfil#algo'), 'https://capta.ar')
  assert.equal(u.pathname, '/api/delivery/cuenta')
  assert.equal(u.searchParams.get('oauth'), 'google')
  assert.equal(u.searchParams.get('volver'), 'https://capta.ar/?vista=perfil')
})

test('la vuelta', () => {
  const vale = 'a'.repeat(43)
  assert.deepEqual(leerVueltaDeRed(`#capta_oauth=${vale}`), { vale })
  assert.deepEqual(leerVueltaDeRed('#capta_oauth_error=cancelado'), { error: 'cancelado' })
  assert.deepEqual(leerVueltaDeRed('#capta_oauth_error=<script>'), { error: 'fallo' })
  assert.equal(leerVueltaDeRed('#capta_oauth=corto'), null)
  assert.equal(leerVueltaDeRed('#otra-cosa'), null)
  assert.equal(leerVueltaDeRed(''), null)
})

test('mensajes', () => {
  assert.match(mensajeDeErrorDeRed('cancelado'), /No se completó/)
  assert.match(mensajeDeErrorDeRed('raro'), /No pudimos/)
})
