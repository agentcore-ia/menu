import { test } from 'node:test'
import assert from 'node:assert/strict'
import { puntosDeOfertas } from './slidersCapta.js'

const id = '12345678-1234-1234-1234-123456789abc'
const otro = '22345678-1234-1234-1234-123456789abc'
const slider = { id: 'lanzamiento', titulo: 'OFERTAS DE LANZAMIENTO', activo: true, productos: [{ productoId: id, precio: 8000 }] }
const promo = { productId: id, unitPrice: 8000, quantity: 2 }

test('congela el importe sin puntos incluyendo cantidades y extras validados', () => {
  const items = [promo, { productId: otro, unitPrice: 4000, quantity: 1 }]
  const regla = puntosDeOfertas(items, [slider])
  assert.deepEqual(regla, { version: 1, subtotalSinPuntos: 16000, subtotal: 20000 })
  slider.productos[0].precio = 7000
  assert.equal(regla.subtotalSinPuntos, 16000)
  assert.equal(puntosDeOfertas([{ ...promo, unitPrice: 9000 }], [slider]).subtotalSinPuntos, 18000)
})

test('no confía en etiquetas del cliente ni excluye otros sliders, productos o promociones apagadas', () => {
  assert.equal(puntosDeOfertas([{ productId: otro, unitPrice: 4000, quantity: 1, ofertaCapta: { lanzamiento: true } }], [slider]), null)
  assert.equal(puntosDeOfertas([promo], [{ ...slider, activo: false }]), null)
  assert.equal(puntosDeOfertas([promo], [{ ...slider, id: 'otra-promo' }]), null)
  assert.equal(puntosDeOfertas([promo], []), null)
  assert.equal(puntosDeOfertas([promo], [{ ...slider, productos: [{ productoId: id, precio: null }] }]), null)
  assert.equal(puntosDeOfertas([promo], [{ ...slider, productos: [{ productoId: id, precio: null, porcentaje: 20 }] }]).subtotalSinPuntos, 16000)
})
