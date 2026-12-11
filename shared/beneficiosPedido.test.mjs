import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validarBeneficiosDelPedido, MENSAJE_BENEFICIOS_NO_ACUMULABLES } from './beneficiosPedido.js'
import { SupabaseOrderRepository } from '../server/repositories/supabaseOrderRepository.js'

const combinaciones = [
  { cuponCapta: 'ENVIOGRATIS', codigoDescuento: '15OFF' },
  { cuponCapta: '15OFF', puntosCapta: 3000 },
  { cuponCapta: 'ENVIOGRATIS', puntosCapta: 3000 },
  { codigoDescuento: '15OFF', puntosCapta: 3000 },
  { cuponCapta: '15OFF', redemptions: [{ rewardId: 'r1', quantity: 1 }] },
  { puntosCapta: 3000, redemptions: [{ rewardId: 'r1', quantity: 1 }] },
  { redemptions: [{ rewardId: 'r1', quantity: 1 }, { rewardId: 'r2', quantity: 1 }] },
  { redemptions: [{ rewardId: 'r1', quantity: 2 }] },
  { cuponCapta: '15OFF', redemptions: [{ rewardId: 'r1' }] },
  { cuponCapta: '15OFF', redemptions: [{ rewardId: 'r1', quantity: 0 }] },
  { cuponCapta: ['ENVIOGRATIS', '15OFF'] },
]

test('envío gratis, descuento, puntos y regalos no se acumulan en un mismo pedido', () => {
  for (const solicitud of combinaciones) {
    assert.throws(() => validarBeneficiosDelPedido({ desdeVitrina: true, ...solicitud }),
      (e) => e.code === 'BENEFICIO_NO_ACUMULABLE' && e.statusCode === 422 && e.message === MENSAJE_BENEFICIOS_NO_ACUMULABLES)
  }
})

test('cada beneficio se puede usar solo; un pedido normal no requiere beneficio', () => {
  for (const solicitud of [{}, { cuponCapta: 'ENVIOGRATIS' }, { cuponCapta: '15OFF' }, { codigoDescuento: '15OFF' }, { puntosCapta: 3000 }, { redemptions: [{ rewardId: 'r1', quantity: 1 }] }]) {
    assert.doesNotThrow(() => validarBeneficiosDelPedido({ desdeVitrina: true, ...solicitud }))
  }
})

test('se conserva el funcionamiento de los canjes del menú propio del negocio', () => {
  for (const solicitud of combinaciones) assert.doesNotThrow(() => validarBeneficiosDelPedido(solicitud))
})

test('el servidor rechaza combinaciones antes de crear clientes, pedidos o consumir beneficios', async () => {
  const repo = Object.create(SupabaseOrderRepository.prototype)
  repo.fetchRestaurant = async () => ({ id: 'local', slug: 'totta', horarios: {} })
  let accesos = 0
  for (const metodo of ['request', 'upsertCustomer', 'ensureWhatsappConversation', 'aplicarCuponDeCapta', 'aplicarCodigoDelLocal', 'canjearPuntosDeCapta', 'prepareRewardRedemptions']) {
    repo[metodo] = async () => { accesos++; throw new Error('No debe consultar ni consumir nada') }
  }
  for (const solicitud of combinaciones) {
    await assert.rejects(repo.createOrder('totta', { desdeVitrina: true, ...solicitud }), { code: 'BENEFICIO_NO_ACUMULABLE' })
  }
  await assert.rejects(repo.createOrder('totta', { hostDelPedido: 'capta.ar', desdeVitrina: false, ...combinaciones[0] }), { code: 'BENEFICIO_NO_ACUMULABLE' })
  assert.equal(accesos, 0)
})
