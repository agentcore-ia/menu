import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMenuRepository } from './repositories/menuRepository.js'

test('el mismo catálogo entrega precio habitual al negocio y precio promocional a Capta', async () => {
  const originalFetch = globalThis.fetch
  const id = '12345678-1234-1234-1234-123456789abc'
  const restaurant = { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', slug: 'prueba-ofertas', name: 'Negocio de prueba', city: 'Chivilcoy', horarios: { _settings: { deliveryCapta: true } } }
  const producto = { id, restaurant_id: restaurant.id, name: 'Producto de prueba', price: 10000, category: 'Comida', available: true }
  const config = { sliders: [{ id: 'lanzamiento', titulo: 'OFERTAS DE LANZAMIENTO', activo: true, productos: [{ productoId: id, precio: 8000 }] }] }
  const consultas = []
  globalThis.fetch = async (input) => {
    const url = new URL(String(input))
    assert.equal(url.hostname, 'catalogo.example.test', 'la prueba nunca sale a servicios reales')
    consultas.push(url.pathname)
    let datos = []
    if (url.pathname.endsWith('/restaurants')) datos = [restaurant]
    if (url.pathname.endsWith('/products')) datos = [producto]
    if (url.pathname.endsWith('/capta_vitrina_config')) datos = [{ config }]
    if (url.pathname.includes('get_restaurant_daily_menu_context')) datos = null
    return new Response(JSON.stringify(datos), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  try {
    const repo = createMenuRepository({ dataProvider: 'supabase', supabaseUrl: 'https://catalogo.example.test', supabaseApiKey: 'test' })
    const habitual = await repo.getMenuByAccountId('prueba-ofertas')
    const app = await repo.getMenuByAccountId('prueba-ofertas', { app: true })
    const precio = (m) => m.categories.flatMap((c) => c.items).find((p) => p.id === id)
    assert.equal(precio(habitual).unitPrice, 10000)
    assert.equal(precio(habitual).ofertaCapta, undefined)
    assert.equal(precio(app).unitPrice, 8000)
    assert.equal(precio(app).price, '$8.000')
    assert.equal(precio(app).ofertaCapta.habitual, 10000)
    assert.ok(consultas.includes('/rest/v1/capta_vitrina_config'))
  } finally { globalThis.fetch = originalFetch }
})
