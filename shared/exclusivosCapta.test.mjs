import { test } from 'node:test'
import assert from 'node:assert/strict'
import { productoVisibleEnCanal, precioConOferta, aplicarOfertasAlMenu, validarLineasDeOferta, puntosDeOfertas, comisionDeOfertas, validarBeneficiosDeLanzamiento } from './slidersCapta.js'
import { SupabaseMenuRepository } from '../server/repositories/supabaseMenuRepository.js'
import { SupabaseOrderRepository } from '../server/repositories/supabaseOrderRepository.js'

const id = '12345678-1234-1234-1234-123456789abc'
const otro = '22345678-1234-1234-1234-123456789abc'
const producto = { id, restaurant_id: 'local', name: 'Combo lanzamiento', price: 15000, available: false, capta_launch_exclusive: true }
const sliders = [{ id: 'lanzamiento', titulo: 'OFERTAS DE LANZAMIENTO', activo: true, productos: [{ productoId: id, precio: 15000, sinComision: true }] }]

test('solo aparece en Capta con lanzamiento activo, nunca en menú propio, QR ni WhatsApp', async () => {
  assert.equal(productoVisibleEnCanal(producto), false)
  assert.equal(productoVisibleEnCanal({ ...producto, available: true }), false, 'la marca prevalece sobre available')
  assert.equal(productoVisibleEnCanal(producto, { app: true, sliders }), true)
  for (const config of [[], [{ ...sliders[0], activo: false }], [{ ...sliders[0], productos: [] }], [{ ...sliders[0], id: 'otro-slider' }]]) {
    assert.equal(productoVisibleEnCanal(producto, { app: true, sliders: config }), false)
  }
  const repo = new SupabaseMenuRepository({})
  repo.requestAll = async () => [producto, { id: otro, available: true }]
  assert.deepEqual((await repo.fetchProducts('local')).map((p) => p.id), [otro])
  assert.deepEqual((await repo.fetchProducts('local', { app: true, sliders })).map((p) => p.id), [id, otro])
  assert.deepEqual((await repo.fetchProducts('local', { app: true, sliders: [] })).map((p) => p.id), [otro])
})

test('precio propio sin precio habitual ficticio; valida cantidades y precio contra catálogo', () => {
  const item = { id, name: producto.name, unitPrice: 15000, captaExclusivo: true, availableForOrder: true, optionGroups: [] }
  const menu = { categories: [{ items: [item] }] }
  const linea = { productId: id, unitPrice: 15000, quantity: 2, ofertaCapta: { lanzamiento: true } }
  const mostrado = aplicarOfertasAlMenu(menu, sliders).categories[0].items[0]
  assert.equal(mostrado.ofertaCapta.lanzamiento, true)
  assert.equal(mostrado.ofertaCapta.habitual, undefined)
  assert.equal(validarLineasDeOferta([linea], menu, sliders)[0].unitPrice, 15000)
  assert.throws(() => validarLineasDeOferta([{ ...linea, unitPrice: 1 }], menu, sliders), (e) => e.code === 'CAPTA_OFFER_CHANGED')
  assert.throws(() => validarLineasDeOferta([{ ...linea, quantity: 0 }], menu, sliders))
  assert.equal(precioConOferta(15000, 18000, true), 18000)
  assert.equal(precioConOferta(15000, 18000), 15000)
  assert.equal(puntosDeOfertas([linea], sliders).subtotalSinPuntos, 30000)
  assert.equal(comisionDeOfertas([linea], sliders, 30000).baseExenta, 30000)
  assert.throws(() => validarBeneficiosDeLanzamiento({ items: [linea], cuponCapta: 'PREMIO' }, sliders), (e) => e.code === 'BENEFICIO_NO_ACUMULABLE')
})

test('el servidor rechaza exclusivos desde un canal incorrecto, otro negocio o un carrito viejo', async () => {
  const repo = new SupabaseOrderRepository({})
  repo.request = async (ruta, opciones) => {
    assert.equal(opciones, undefined, 'solo lectura: nunca pedidos ni impresión')
    assert.match(ruta, /capta_launch_exclusive=eq.true/)
    return [producto]
  }
  const items = [{ productId: id, unitPrice: 15000, quantity: 1 }]
  await assert.doesNotReject(repo.validarExclusivosDelPedido('local', items, true, sliders))
  for (const [local, app, config] of [['local', false, sliders], ['otro', true, sliders], ['local', true, []], ['local', true, [{ ...sliders[0], activo: false }]]]) {
    await assert.rejects(repo.validarExclusivosDelPedido(local, items, app, config), (e) => e.code === 'CAPTA_EXCLUSIVE_PRODUCT')
  }
})
