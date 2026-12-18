import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pedidoConPromosLanzamiento, aplicarOfertasAlMenu, validarBeneficiosDeLanzamiento, MENSAJE_LANZAMIENTO_NO_ACUMULABLE } from './slidersCapta.js'
import { canjeConRegalos } from './puntosCapta.js'
import { SupabaseOrderRepository } from '../server/repositories/supabaseOrderRepository.js'

const id = '12345678-1234-1234-1234-123456789abc'
const otro = '22345678-1234-1234-1234-123456789abc'
const items = [{ productId: id, unitPrice: 8000, quantity: 1 }]
const sliders = [{ id: 'lanzamiento', titulo: 'OFERTAS DE LANZAMIENTO', activo: true, productos: [{ productoId: id, precio: 8000 }] }]
const tel = '5492346000000'
const config = { activo: true, valorDelPunto: 2, minimoParaCanjear: 250, topePorPedido: 3000 }

test('detecta un pedido mixto por configuración activa, sin confiar en etiquetas del navegador', () => {
  assert.equal(pedidoConPromosLanzamiento([...items, { productId: otro, quantity: 1, unitPrice: 1000 }], sliders), true)
  assert.equal(pedidoConPromosLanzamiento([{ ...items[0], productId: id.toUpperCase(), ofertaCapta: null }], sliders), true)
  assert.equal(pedidoConPromosLanzamiento([{ productId: otro, quantity: 1, ofertaCapta: { lanzamiento: true } }], sliders), false)
  assert.equal(pedidoConPromosLanzamiento(items, [{ ...sliders[0], activo: false }]), false)
  assert.equal(pedidoConPromosLanzamiento(items, [{ ...sliders[0], id: 'otra-promo' }]), false)
  assert.equal(pedidoConPromosLanzamiento(items, [{ ...sliders[0], productos: [{ productoId: id, precio: null, porcentaje: 20 }] }]), true)
  assert.equal(pedidoConPromosLanzamiento(items, []), false)
  assert.equal(pedidoConPromosLanzamiento([], sliders), false)
})

test('el menú marca las ofertas de lanzamiento para explicar la incompatibilidad en el carrito', () => {
  const menu = { categories: [{ items: [{ id, unitPrice: 10000 }] }] }
  assert.equal(aplicarOfertasAlMenu(menu, sliders).categories[0].items[0].ofertaCapta.lanzamiento, true)
  assert.equal(aplicarOfertasAlMenu(menu, [{ ...sliders[0], id: 'otra-promo' }]).categories[0].items[0].ofertaCapta.lanzamiento, undefined)
})

test('con lanzamiento no se canjea ningún regalo ni saldo de puntos', () => {
  const regalos = [{ id: 'ruleta', origen: 'ruleta', restantes: 100, paga: 'local' }, { id: 'otro', origen: 'invitacion', restantes: 100, paga: 'local' }]
  const antes = structuredClone(regalos)
  const r = canjeConRegalos({ puntos: 300, regalos, local: ['r1'], items, comida: 8000, envio: 2500, promosLanzamiento: true }, config)
  assert.deepEqual(r.regalos, [])
  assert.equal(r.comun.pesos, 0)
  assert.equal(r.pesos, 0)
  assert.deepEqual(regalos, antes, 'el premio no se elimina ni se consume')
  assert.equal(canjeConRegalos({ puntos: 0, regalos, local: ['r1'], items, comida: 8000, envio: 2500 }, config).regalos.length, 2)
})

function repoCupon(t, { origen = 'ruleta', activo = true, tipo = 'monto', publico = false } = {}) {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ cliente: { telefono: tel } }))
  const repo = Object.create(SupabaseOrderRepository.prototype)
  const writes = []
  repo.cuponDeCapta = async () => ({ id: 'c1', codigo: 'PREMIO', activo: true, exclusivo: !publico, tipo, valor: 1000, producto_id: id })
  repo.usosDeCupon = async () => 0
  repo.request = async (ruta, opciones = {}) => {
    if (opciones.method && opciones.method !== 'GET') { writes.push(ruta); throw new Error('No debe gastar el premio') }
    if (ruta.startsWith('/capta_cupones_cuentas')) return publico ? [] : [{ origen }]
    if (ruta.startsWith('/capta_vitrina_config')) return [{ config: { sliders: [{ ...sliders[0], activo }] } }]
    throw new Error(`Consulta inesperada: ${ruta}`)
  }
  return { repo, writes }
}
const solicitud = { codigo: 'PREMIO', restaurant: { id: 'r1', slug: 'local' }, comida: 8000, envio: 2500, items, telefono: tel, sesionCapta: 'a'.repeat(64), desdeVitrina: true }

test('el servidor bloquea todos los tipos de cupones ganados, incluso sin etiquetas de oferta', async (t) => {
  for (const tipo of ['monto', 'porcentaje', 'producto', 'envio_gratis']) {
    const { repo, writes } = repoCupon(t, { tipo })
    const r = await repo.evaluarCuponDeCapta({ ...solicitud, promosLanzamiento: false })
    assert.equal(r.ok, false, tipo)
    assert.equal(r.motivo, MENSAJE_LANZAMIENTO_NO_ACUMULABLE)
    await assert.rejects(repo.aplicarCuponDeCapta(solicitud), (e) => e.statusCode === 422)
    assert.equal(writes.length, 0)
  }
})

test('sin lanzamiento puede usar beneficios; con lanzamiento se bloquean también invitaciones y cupones públicos', async (t) => {
  const sinPromo = repoCupon(t, { activo: false })
  assert.equal((await sinPromo.repo.evaluarCuponDeCapta(solicitud)).ok, true)
  const invitacion = repoCupon(t, { origen: 'invitacion' })
  assert.equal((await invitacion.repo.evaluarCuponDeCapta(solicitud)).ok, false)
  const publico = repoCupon(t, { publico: true })
  assert.equal((await publico.repo.evaluarCuponDeCapta(solicitud)).ok, false)
  const publicoSinPromo = repoCupon(t, { publico: true, activo: false })
  assert.equal((await publicoSinPromo.repo.evaluarCuponDeCapta(solicitud)).ok, true)
})

test('si no se puede comprobar la promoción, no permite gastar el premio a ciegas', async (t) => {
  const { repo, writes } = repoCupon(t)
  const leer = repo.request
  repo.request = async (ruta, opciones) => {
    if (ruta.startsWith('/capta_vitrina_config')) throw new Error('Configuración no disponible')
    return leer(ruta, opciones)
  }
  await assert.rejects(repo.aplicarCuponDeCapta(solicitud), /Configuración no disponible/)
  assert.equal(writes.length, 0)
})

test('el canje directo de puntos no permite gastar un regalo de ruleta con lanzamiento', async () => {
  const repo = Object.create(SupabaseOrderRepository.prototype)
  const regalos = [{ id: 'r1', origen: 'ruleta', restantes: 100, paga: 'local' }]
  repo.puntosDeCapta = async () => ({ telefono: tel, cuentaId: 'cuenta', puntos: 0, config })
  repo.regalosDePuntos = async () => regalos
  repo.request = async (ruta, opciones = {}) => {
    assert.equal(opciones.method, undefined, 'no debe crear pedidos ni gastar regalos')
    assert.match(ruta, /^\/capta_vitrina_config/)
    return [{ config: { sliders } }]
  }
  const datos = { telefono: tel, pesosPedidos: 200, comida: 8000, envio: 2500, desdeVitrina: true, restaurant: { id: 'local' }, items }
  await assert.rejects(repo.canjearPuntosDeCapta(datos), (e) => e.code === 'BENEFICIO_NO_ACUMULABLE' && e.statusCode === 422)
  assert.equal(regalos[0].restantes, 100)
  assert.equal((await repo.canjearPuntosDeCapta({ ...datos, items: [{ productId: otro, quantity: 1, unitPrice: 8000 }] })).pesos, 200)
  repo.puntosDeCapta = async () => ({ telefono: tel, cuentaId: 'cuenta', puntos: 300, config })
  await assert.rejects(repo.canjearPuntosDeCapta({ ...datos, pesosPedidos: 600 }), (e) => e.code === 'BENEFICIO_NO_ACUMULABLE')
})

test('la creación del pedido bloquea cualquier beneficio antes de registrar o consumir nada', async () => {
  for (const beneficio of [{ cuponCapta: 'PUBLICO' }, { codigoDescuento: 'LOCAL12' }, { puntosCapta: 100 }, { redemptions: [{ rewardId: 'premio', quantity: 1 }] }]) {
    assert.throws(() => validarBeneficiosDeLanzamiento({ items, ...beneficio }, sliders), (e) => e.code === 'BENEFICIO_NO_ACUMULABLE' && e.statusCode === 422)
  }
  assert.doesNotThrow(() => validarBeneficiosDeLanzamiento({ items }, sliders))
  assert.doesNotThrow(() => validarBeneficiosDeLanzamiento({ items, cuponCapta: 'PUBLICO' }, [{ ...sliders[0], activo: false }]))

  const repo = Object.create(SupabaseOrderRepository.prototype)
  repo.fetchRestaurant = async () => ({ id: 'r1', horarios: {} })
  repo.appTomaPedidos = async () => true
  for (const nombre of ['validateCashOnlyItems', 'validateDayRestrictedItems', 'validatePromoSchedule', 'validateDailyMenuHorario']) repo[nombre] = async () => {}
  let writes = 0
  repo.request = async (ruta, opciones = {}) => {
    if (opciones.method && opciones.method !== 'GET') writes++
    if (ruta.startsWith('/capta_ajustes?clave=eq.oferta_dia_semanal')) return []
    assert.match(ruta, /^\/capta_vitrina_config/)
    return [{ config: { sliders } }]
  }
  repo.upsertCustomer = async () => { writes++; throw new Error('No debe crear cliente') }
  for (const beneficio of [{ cuponCapta: 'PUBLICO' }, { codigoDescuento: 'LOCAL12' }, { redemptions: [{ rewardId: 'premio', quantity: 1 }] }]) {
    await assert.rejects(repo.createOrder('local', { desdeVitrina: true, items, customer: { phone: tel }, paymentMethod: 'efectivo', deliveryType: 'delivery', ...beneficio }), (e) => e.code === 'BENEFICIO_NO_ACUMULABLE')
  }
  assert.equal(writes, 0)
})

test('el código del propio negocio también se bloquea con lanzamiento en la app', async () => {
  const repo = Object.create(SupabaseOrderRepository.prototype)
  repo.request = async (ruta, opciones = {}) => {
    assert.equal(opciones.method, undefined)
    assert.match(ruta, /^\/capta_vitrina_config/)
    return [{ config: { sliders } }]
  }
  const datos = { codigo: 'LOCAL12', restaurant: { id: 'r1' }, comida: 8000, items, desdeVitrina: true }
  assert.deepEqual(await repo.evaluarCodigoDelLocal(datos), { ok: false, motivo: MENSAJE_LANZAMIENTO_NO_ACUMULABLE })
  await assert.rejects(repo.aplicarCodigoDelLocal(datos), (e) => e.statusCode === 422 && e.message === MENSAJE_LANZAMIENTO_NO_ACUMULABLE)
  repo.request = async (ruta) => {
    assert.match(ruta, /^\/codigos_descuento/)
    return [{ codigo: 'LOCAL12', porcentaje: 10, vence_at: '2100-01-01T00:00:00Z' }]
  }
  assert.equal((await repo.evaluarCodigoDelLocal({ ...datos, desdeVitrina: false })).pesos, 800, 'el menú propio conserva sus códigos habituales')
})
