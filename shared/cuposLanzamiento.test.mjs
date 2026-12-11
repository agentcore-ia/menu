import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizarSliders, limitesDeLanzamiento, validarMaximoDeLanzamiento, aplicarCuposAlMenu } from './slidersCapta.js'
import { SupabaseMenuRepository } from '../server/repositories/supabaseMenuRepository.js'
import { SupabaseOrderRepository } from '../server/repositories/supabaseOrderRepository.js'
const id = '11111111-1111-4111-8111-111111111111'
const sliders = [{ id: 'lanzamiento', titulo: 'Lanzamiento', activo: true, productos: [{ productoId: id, precio: 7000, limiteClientes: 100, limiteDiario: 10, maxPorPedido: 2, campaniaId: id }] }]
test('el cupo mantiene la campaña y suma variantes del mismo producto por pedido', () => {
  assert.equal(normalizarSliders(sliders)[0].productos[0].campaniaId, id)
  assert.equal(limitesDeLanzamiento(sliders).get(id).limiteDiario, 10)
  assert.throws(() => validarMaximoDeLanzamiento([{ productId: id, quantity: 1 }, { productId: id, quantity: 2 }], sliders), (e) => e.code === 'CAPTA_PROMO_MAXIMO')
  assert.doesNotThrow(() => validarMaximoDeLanzamiento([{ productId: id, quantity: 2 }], sliders))
  assert.equal(limitesDeLanzamiento([{ ...sliders[0], activo: false }]).size, 0)
})
test('AGOTADO conserva el producto visible, bloquea agregar y respeta el stock menor al límite', () => {
  const menu = { categories: [{ items: [{ id, maxQuantity: 1, availableForOrder: true }] }] }
  const activo = aplicarCuposAlMenu(menu, [{ producto_id: id, agotado: false, max_por_pedido: 2 }])
  assert.equal(activo.categories[0].items[0].maxQuantity, 1)
  const agotado = aplicarCuposAlMenu(menu, [{ producto_id: id, agotado: true, max_por_pedido: 2 }])
  assert.equal(agotado.categories[0].items[0].promoAgotada, true)
  assert.equal(agotado.categories[0].items[0].availableForOrder, false)
  assert.equal(agotado.categories[0].items[0].maxQuantity, 0)
  assert.equal(menu.categories[0].items[0].availableForOrder, true)
})
test('solo consulta disponibilidad con promociones limitadas y falla si no puede comprobarla', async () => {
  const repo = new SupabaseMenuRepository({})
  repo.rpc = async (nombre, payload) => { assert.equal(nombre, 'capta_cupos_lanzamiento'); assert.deepEqual(payload.p_productos, [id]); return [{ producto_id: id, agotado: true }] }
  assert.deepEqual(await repo.cargarCuposLanzamiento([]), [])
  assert.equal((await repo.cargarCuposLanzamiento(sliders))[0].agotado, true)
  repo.rpc = async () => { throw new Error('Sin conexión') }
  await assert.rejects(repo.cargarCuposLanzamiento(sliders), /Sin conexión/)
})
test('el agotamiento atómico de la base se entrega como aviso de compra, no como error interno', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ message: 'CAPTA_PROMO_AGOTADA: AGOTADO. Se terminó el cupo disponible.' }), { status: 400 }))
  const repo = new SupabaseOrderRepository({ supabaseUrl: 'https://prueba.invalid', supabaseWriteApiKey: 'prueba' })
  await assert.rejects(repo.request('/pedidos', { method: 'POST', body: '[]' }), (e) => e.statusCode === 409 && e.code === 'CAPTA_PROMO_AGOTADA' && e.message.startsWith('AGOTADO'))
})
