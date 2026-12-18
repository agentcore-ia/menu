import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SupabaseOrderRepository } from './repositories/supabaseOrderRepository.js'

test('el pedido carga también titular, banco e instrucciones para congelar los datos de transferencia', async () => {
  const repo = new SupabaseOrderRepository({})
  repo.request = async (ruta) => {
    for (const campo of ['transfer_payment_holder', 'transfer_payment_bank', 'transfer_payment_instructions']) assert.ok(ruta.includes(campo), campo)
    return [{ id: 'local-prueba', slug: 'totta' }]
  }
  assert.equal((await repo.fetchRestaurant('totta')).slug, 'totta')
})

test('solo las transferencias de Capta sin conexión usan confirmación manual; no cambia otros canales ni MP conectado', async () => {
  const repo = new SupabaseOrderRepository({})
  repo.request = async () => []
  assert.equal(await repo.transferenciaRequiereConfirmacion(true, 'transferencia', null, 'local'), true)
  for (const args of [[false, 'transferencia', null], [true, 'cash', null], [true, 'mercado_pago', null], [true, 'transferencia', 'mesa']]) {
    assert.equal(await repo.transferenciaRequiereConfirmacion(...args, 'local'), false)
  }
  repo.request = async (ruta) => ruta.startsWith('/mp_vinculos') ? [{ estado: 'vinculado' }] : []
  assert.equal(await repo.transferenciaRequiereConfirmacion(true, 'transferencia', null, 'local'), false)
  repo.request = async (ruta) => ruta.startsWith('/restaurant_payment_integrations') ? [{ access_token: 'credencial-de-prueba' }] : []
  assert.equal(await repo.transferenciaRequiereConfirmacion(true, 'transferencia', null, 'local'), false)
  repo.request = async () => { throw new Error('sin conexión') }
  await assert.rejects(repo.transferenciaRequiereConfirmacion(true, 'transferencia', null, 'local'), /sin conexión/)
})

test('crear transferencia manual solo deja pedido pendiente y datos de seguimiento: no aprueba, acredita puntos, avisa por WhatsApp ni imprime', async () => {
  const repo = new SupabaseOrderRepository({})
  const restaurante = { id: '22222222-2222-4222-8222-222222222222', horarios: {}, transfer_payment_enabled: true, transfer_payment_alias: 'alias.prueba', transfer_payment_holder: 'Negocio de prueba' }
  const customer = { id: '33333333-3333-4333-8333-333333333333', name: 'Cliente de prueba', phone: '5492346000000' }
  repo.fetchRestaurant = async () => restaurante
  repo.appTomaPedidos = async () => true
  for (const metodo of ['validateCashOnlyItems', 'validateDayRestrictedItems', 'validatePromoSchedule', 'validateDailyMenuHorario', 'validateStockForOrder', 'anotarPedidoDelCodigo', 'anotarUsoDeCupon', 'touchConversation']) repo[metodo] = async () => {}
  repo.fetchLoyaltySettings = async () => ({ enabled: true, spendAmountStep: 1000, pointsPerStep: 1, minimumOrderTotal: 0, pointsName: 'Puntos' })
  repo.upsertCustomer = async () => customer
  repo.ensureWhatsappConversation = async () => ({ id: 'conversacion-simulada' })
  repo.prepareRewardRedemptions = async () => null
  repo.aplicarCodigoDelLocal = async () => ({ pesos: 0 })
  repo.aplicarCuponDeCapta = async () => ({ pesos: 0 })
  repo.canjearPuntosDeCapta = async () => ({ pesos: 0, pesosCapta: 0, pesosLocal: 0 })
  repo.tomarCodigoDelLocal = async () => null
  repo.createMercadoPagoPreferenceForOrder = async () => null
  repo.commitRewardRedemptions = async () => null
  repo.buildCustomerToBusinessWhatsapp = () => null
  for (const metodo of ['applyLoyaltyEarn', 'createOutgoingWhatsappMessage', 'dispatchWhatsappWebhook', 'notifyOwnerOnDashboard']) repo[metodo] = async () => { throw new Error('No debe llamar ' + metodo) }
  const escrituras = []
  let guardado
  repo.request = async (ruta, opciones = {}) => {
    if (!opciones.method || opciones.method === 'GET') {
      assert.ok(['/capta_vitrina_config', '/capta_ajustes?clave=eq.oferta_dia_semanal', '/products?', '/mp_vinculos?', '/restaurant_payment_integrations?'].some((prefijo) => ruta.startsWith(prefijo)), ruta)
      return []
    }
    escrituras.push(ruta)
    assert.equal(opciones.method, 'POST', 'no puede actualizar el pedido a aprobado')
    if (ruta === '/pedidos') {
      guardado = JSON.parse(opciones.body)[0]
      return [{ ...guardado, id: '11111111-1111-4111-8111-111111111111', order_number: 1, tracking_token: '55555555-5555-4555-8555-555555555555' }]
    }
    assert.equal(ruta, '/items_pedido', 'no hay trabajos de impresión ni otros efectos')
    return []
  }
  const resultado = await repo.createOrder('local-prueba', { desdeVitrina: true, abrirSeguimiento: true, hostDelPedido: 'capta.ar', paymentMethod: 'transferencia', deliveryType: 'retiro', customer,
    items: [{ productId: '66666666-6666-4666-8666-666666666666', name: 'Producto de prueba', quantity: 1, unitPrice: 10000 }] })
  assert.equal(resultado.status, 'pendiente_pago')
  assert.equal(guardado.payment_verification_status, 'pending')
  assert.equal(guardado.transcription.transferenciaManualCapta.datos.alias, 'alias.prueba')
  assert.equal(guardado.transcription.transferenciaManualCapta.avisadaAt, null)
  assert.equal(guardado.transcription.transferenciaManualCapta.puntosLocalPendientes, 10)
  assert.ok(resultado.trackingToken)
  assert.deepEqual(escrituras, ['/pedidos', '/items_pedido'])
})
