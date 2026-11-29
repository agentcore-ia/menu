import test from 'node:test'
import assert from 'node:assert/strict'
import { DIAS_SIN_INVITAR, iconoDePremio, premiosDeLaRueda, puedeInvitar } from './invitarRegistro.js'

const DIA = 24 * 3600 * 1000

test('sin haberlo cerrado nunca, se invita', () => {
  assert.equal(puedeInvitar(null), true)
  assert.equal(puedeInvitar('basura'), true)
})

test('despues de "Ahora no" espera unos dias', () => {
  const ahora = Date.parse('2026-11-28T20:00:00Z')
  assert.equal(puedeInvitar(ahora - DIA, ahora), false)
  assert.equal(puedeInvitar(ahora - (DIAS_SIN_INVITAR * DIA - 1), ahora), false)
  assert.equal(puedeInvitar(ahora - DIAS_SIN_INVITAR * DIA, ahora), true)
})

test('una fecha en el futuro (reloj adelantado) no lo bloquea', () => {
  const ahora = Date.parse('2026-11-28T20:00:00Z')
  assert.equal(puedeInvitar(ahora + 30 * DIA, ahora), true)
})

test('iconos de los premios', () => {
  assert.equal(iconoDePremio('Envío gratis'), 'local_shipping')
  assert.equal(iconoDePremio('15% OFF'), 'percent')
  assert.equal(iconoDePremio('500 puntos'), 'stars')
  assert.equal(iconoDePremio('Helado gratis'), 'redeem')
})

test('las fichas: solo premios, sin repetir', () => {
  const gajos = [
    { etiqueta: '10% OFF', premio: true },
    { etiqueta: 'Seguí participando', premio: false },
    { etiqueta: '10% off', premio: true },
    { etiqueta: 'Envío gratis', premio: true },
  ]
  assert.deepEqual(premiosDeLaRueda(gajos).map((p) => p.etiqueta), ['10% OFF', 'Envío gratis'])
  assert.deepEqual(premiosDeLaRueda(null), [])
})
