import assert from 'node:assert/strict'
import { captaSoloApp, horariosDelPedido, menuParaLaApp } from './captaSoloApp.js'

const zona = { id: 'z1', name: 'Centro', fee: 1800, active: true, polygon: [{ lat: 0, lng: 0 }, { lat: 0, lng: 1 }, { lat: 1, lng: 1 }] }
const propia = { id: 'p1', name: 'Mia', fee: 1000, active: true, polygon: zona.polygon }
const pampa = { lunes: [], _settings: { captaSoloApp: true, deliveryZones: [propia], deliveryZonesEnabled: true, deliveryZonesApp: [zona] } }

// Pedido de su menu o cargado por ellos: igual que siempre.
assert.equal(horariosDelPedido(pampa, false), pampa)
// Pedido de capta.ar: zonas y reglas de Capta.
const app = horariosDelPedido(pampa, true)
assert.equal(app._settings.deliveryCapta, true)
assert.deepEqual(app._settings.deliveryZones, [zona])
assert.equal(app._settings.aceptaProgramados, false)
assert.deepEqual(pampa._settings.deliveryZones, [propia], 'no toca el original')
// Un local de Capta Delivery comun no cambia.
const capta = { _settings: { deliveryCapta: true, captaSoloApp: true, deliveryZones: [zona] } }
assert.equal(captaSoloApp(capta._settings), false)
assert.equal(horariosDelPedido(capta, true), capta)
// Menu del navegador.
const menu = { captaSoloApp: true, deliveryZonesApp: [zona], deliveryZones: [propia], deliveryZonesEnabled: true, envioGratis: true }
assert.deepEqual(menuParaLaApp(menu, true).deliveryZones, [zona])
assert.equal(menuParaLaApp(menu, true).envioGratis, false)
assert.equal(menuParaLaApp(menu, false), menu)
console.log('captaSoloApp ok')
