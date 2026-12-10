import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMenuRepository } from './repositories/menuRepository.js'
import { SupabaseMenuRepository } from './repositories/supabaseMenuRepository.js'

test('un slider vacío u oculto no carga el catálogo de todos los negocios', async () => {
  const repo = new SupabaseMenuRepository({})
  repo.buscarEnVitrina = async () => { throw new Error('No debe cargar el catálogo') }
  for (const sliders of [undefined, [], [{ id: 'oculto', titulo: 'Oculto', activo: false, productos: [{ productoId: '12345678-1234-1234-1234-123456789abc', precio: 8000 }] }]]) {
    repo.cargarConfigVitrina = async () => ({ sliders })
    assert.deepEqual(await repo.slidersVitrina('Chivilcoy'), { sliders: [] })
  }
})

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

test('un slider incluye cuartos, kilos y productos sin foto, respeta ciudad y productos ocultos', async () => {
  const ids = [1, 2, 3, 4, 5].map((n) => `12345678-1234-1234-1234-123456789ab${n}`)
  const restaurant = { id: 'cccccccc-cccc-cccc-cccc-cccccccccccc', slug: 'heladeria-prueba', horarios: { _settings: { hiddenProducts: [ids[3]] } } }
  const local = { slug: restaurant.slug, nombre: 'Heladería de prueba', ciudad: 'Chivilcoy', categoria: 'heladeria', abierto: true, logo: null }
  const productos = [
    { id: ids[0], name: '1/4 Kilo', category: 'Formato/Tamaño', price: 8100 },
    { id: ids[1], name: '1 Kilo', category: 'Formato/Tamaño', price: 20000 },
    { id: ids[2], name: 'Cookie', category: 'Pastelería', price: 3000 },
    { id: ids[3], name: 'Oculto', category: 'Pastelería', price: 3000 },
    { id: ids[4], name: 'Sabor sin precio', category: 'Gustos', price: 0 },
  ].map((p) => ({ ...p, restaurant_id: restaurant.id, image_url: null }))
  const slider = { id: 'lanzamiento', titulo: 'OFERTAS DE LANZAMIENTO', activo: true, productos: ids.map((productoId, i) => ({ productoId, precio: null, ...(i === 0 ? { porcentaje: 20 } : {}) })) }
  const repo = new SupabaseMenuRepository({})
  repo.cargarConfigVitrina = async () => ({ sliders: [slider] })
  repo.listarVitrinaCapta = async () => ({ locales: [local] })
  repo.request = async (ruta) => { assert.ok(ruta.startsWith('/restaurants?')); return [restaurant] }
  repo.requestAll = async (ruta) => { assert.ok(ruta.startsWith('/products?')); return productos }
  const { sliders: resultado } = await repo.slidersVitrina('Chivilcoy')
  assert.deepEqual(resultado[0].productos.map((p) => p.id), ids.slice(0, 3))
  assert.equal(resultado[0].productos[0].precio, 6480)
  assert.equal(resultado[0].productos[0].precioHabitual, 8100)
  assert.equal(resultado[0].productos[0].foto, '/gelato/flavor-fresa.png')
  assert.equal(resultado[0].productos[2].foto, null)
  assert.deepEqual(await repo.slidersVitrina('Otra ciudad'), { sliders: [] })
})
