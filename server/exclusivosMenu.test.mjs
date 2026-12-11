import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMenuRepository } from './repositories/menuRepository.js'

test('el mismo negocio entrega catálogo habitual sin exclusivo y catálogo Capta con su oferta', async (t) => {
  const id = '12345678-1234-1234-1234-123456789abc'
  const normal = '22345678-1234-1234-1234-123456789abc'
  const restaurant = { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', slug: 'exclusivo-prueba', name: 'Negocio de prueba', city: 'Chivilcoy', horarios: { _settings: { deliveryCapta: true } } }
  const productos = [
    { id: normal, name: 'Habitual', restaurant_id: restaurant.id, category: 'Comida', price: 10000, available: true },
    { id, name: 'Combo lanzamiento', restaurant_id: restaurant.id, category: 'Ofertas de lanzamiento', price: 15000, available: false, capta_launch_exclusive: true },
  ]
  const sliders = [{ id: 'lanzamiento', titulo: 'Lanzamiento', activo: true, productos: [{ productoId: id, precio: 18000 }] }]
  t.mock.method(globalThis, 'fetch', async (input, opciones = {}) => {
    const url = new URL(String(input))
    assert.equal(url.hostname, 'catalogo.example.test')
    assert.ok(!opciones.method || opciones.method === 'GET' || url.pathname.includes('/rpc/'), 'ninguna escritura real')
    let datos = []
    if (url.pathname.endsWith('/restaurants')) datos = [restaurant]
    if (url.pathname.endsWith('/products')) datos = productos
    if (url.pathname.endsWith('/capta_vitrina_config')) datos = [{ config: { sliders } }]
    if (url.pathname.includes('get_restaurant_daily_menu_context')) datos = null
    return Response.json(datos)
  })
  const repo = createMenuRepository({ dataProvider: 'supabase', supabaseUrl: 'https://catalogo.example.test', supabaseApiKey: 'test' })
  const items = (m) => m.categories.flatMap((c) => c.items)
  const habitual = await repo.getMenuByAccountId('exclusivo-prueba')
  assert.equal(items(habitual).some((p) => p.id === id), false)
  assert.equal(items(habitual).find((p) => p.id === normal).unitPrice, 10000)
  const app = await repo.getMenuByAccountId('exclusivo-prueba', { app: true })
  const exclusivo = items(app).find((p) => p.id === id)
  assert.ok(exclusivo)
  assert.equal(exclusivo.captaExclusivo, true)
  assert.equal(exclusivo.unitPrice, 18000)
  assert.equal(exclusivo.ofertaCapta.lanzamiento, true)
  assert.equal(exclusivo.ofertaCapta.habitual, undefined)
  const catalogoParaValidar = await repo.getMenuByAccountId('exclusivo-prueba', { app: true, preciosHabituales: true })
  assert.equal(items(catalogoParaValidar).find((p) => p.id === id).unitPrice, 15000)
})
