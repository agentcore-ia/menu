import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cuentaMenuCompartido, enlaceMenuCapta, menuPublicadoEnCapta } from './menuCompartido.js'
import { appHabilitada, APERTURA_PEDIDOS_CAPTA } from './appCapta.js'

test('los enlaces de cada negocio abren una carta en el dominio de Capta', () => {
  for (const slug of ['pronto', 'la-cabana', 'lo-de-totto']) {
    const url = new URL(enlaceMenuCapta(slug))
    assert.equal(cuentaMenuCompartido(url.hostname, url.pathname), slug)
  }
  assert.equal(cuentaMenuCompartido('www.capta.ar', '/pronto/'), 'pronto')
})

test('no confunde las cartas con el inicio, el menu anterior, otras rutas o dominios', () => {
  for (const path of ['/', '/pedi', '/menu', '/admin', '/demo', '/privacidad', '/menu/pronto/otra', '/%2Fadmin', '/%ZZ', '/../']) {
    assert.equal(cuentaMenuCompartido('capta.ar', path), null)
  }
  assert.equal(cuentaMenuCompartido('pronto.menu.net.ar', '/pronto'), null)
  assert.equal(enlaceMenuCapta('https://otro.com'), '')
})

test('solo permite cartas de comercios publicados en la app y con productos', () => {
  const menu = { businessHours: { _settings: { deliveryCapta: true } }, categories: [{ items: [{ id: '1' }] }] }
  assert.equal(menuPublicadoEnCapta(menu), true)
  assert.equal(menuPublicadoEnCapta({ ...menu, businessHours: {}, captaSoloApp: true }), true)
  assert.equal(menuPublicadoEnCapta({ ...menu, businessHours: {} }), false)
  assert.equal(menuPublicadoEnCapta({ ...menu, businessHours: { _settings: { deliveryCapta: true, captaVitrina: false } } }), false)
  assert.equal(menuPublicadoEnCapta({ ...menu, categories: [] }), false)
  assert.equal(menuPublicadoEnCapta({ ...menu, presentation: { isDeleted: true } }), false)
})

test('poder abrir la carta antes del lanzamiento no habilita pedidos', () => {
  assert.equal(cuentaMenuCompartido('capta.ar', '/pronto'), 'pronto')
  assert.equal(appHabilitada({ habilitado: true }, APERTURA_PEDIDOS_CAPTA - 1), false)
  assert.equal(appHabilitada({ habilitado: false }, APERTURA_PEDIDOS_CAPTA), false)
})
