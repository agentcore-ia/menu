import { test } from 'node:test'
import assert from 'node:assert/strict'
import { APERTURA_PEDIDOS_CAPTA, appEnPrelanzamiento, appHabilitada, cuentaDePruebaHabilitada, esDominioDeLaApp, esPedidoDeLaApp } from './appCapta.js'
import { SupabaseOrderRepository } from '../server/repositories/supabaseOrderRepository.js'

test('solo un habilitado: true explicito abre los pedidos', () => {
  for (const v of [undefined, null, {}, { habilitado: false }, { habilitado: 'true' }, { habilitado: 1 }]) {
    assert.equal(appHabilitada(v, APERTURA_PEDIDOS_CAPTA), false, JSON.stringify(v))
  }
  assert.equal(appHabilitada({ habilitado: true }, APERTURA_PEDIDOS_CAPTA), true)
})

test('la excepción de una cuenta de prueba no abre la plataforma ni otros negocios', async (t) => {
  t.mock.method(Date, 'now', () => APERTURA_PEDIDOS_CAPTA)
  const valor = { habilitado: false, cuentasDePrueba: ['totta'] }
  assert.equal(appHabilitada(valor), false)
  assert.equal(cuentaDePruebaHabilitada(valor, 'totta'), true)
  for (const cuenta of [undefined, '', 'pronto', ['totta'], 'TOTTA']) {
    assert.equal(cuentaDePruebaHabilitada(valor, cuenta), false)
  }
  assert.equal(cuentaDePruebaHabilitada(valor, 'totta', APERTURA_PEDIDOS_CAPTA - 1), false)
  assert.equal(cuentaDePruebaHabilitada({ cuentasDePrueba: 'totta' }, 'totta'), false)
  const repo = repositorio([{ valor }])
  assert.equal(await repo.appTomaPedidos(), false)
  assert.equal(await repo.appTomaPedidos('pronto'), false)
  assert.equal(await repo.appTomaPedidos('totta'), true)
  assert.equal(await repositorio([{ valor: { habilitado: true } }]).appTomaPedidos('pronto', { soloPrueba: true }), false)
  repo.fetchRestaurant = async () => ({ id: 'r1', slug: 'pronto', horarios: {} })
  await assert.rejects(repo.createOrder('pronto', { hostDelPedido: 'capta.ar', cuenta: 'totta', cuentasDePrueba: ['pronto'] }),
    (e) => e.code === 'ORDER_TAKING_PAUSED')
})

test('los pedidos se abren el 11 de diciembre a medianoche de Argentina, nunca antes', () => {
  assert.equal(appEnPrelanzamiento(Date.parse('2026-12-10T23:59:59-03:00')), true)
  assert.equal(appHabilitada({ habilitado: true }, APERTURA_PEDIDOS_CAPTA - 1), false)
  assert.equal(appEnPrelanzamiento(APERTURA_PEDIDOS_CAPTA), false)
  assert.equal(appHabilitada({ habilitado: true }, APERTURA_PEDIDOS_CAPTA), true)
  assert.equal(appHabilitada({ habilitado: false }, APERTURA_PEDIDOS_CAPTA), false)
})

test('el servidor bloquea incluso con la app habilitada antes del lanzamiento', async (t) => {
  t.mock.method(Date, 'now', () => APERTURA_PEDIDOS_CAPTA - 1)
  const repo = repositorio([{ valor: { habilitado: true } }])
  assert.equal(await repo.appTomaPedidos(), false)
  await assert.rejects(() => repo.createOrder('dolce', { hostDelPedido: 'capta.ar' }),
    (e) => e.code === 'ORDER_TAKING_PAUSED' && /viernes 11/.test(e.message))
})

test('las direcciones de la app, sin confundirlas con las de los locales', () => {
  for (const h of ['capta.ar', 'CAPTA.AR', 'www.capta.ar', 'delivery.capta.ar', 'pedi.menu.net.ar', 'capta.ar:443', 'capta.ar.']) {
    assert.equal(esDominioDeLaApp(h), true, h)
  }
  for (const h of ['dolce.capta.ar', 'rollyva.capta.ar', 'deliverykiosco.capta.ar', 'menu.net.ar', 'localhost', 'otracapta.ar', '', undefined]) {
    assert.equal(esDominioDeLaApp(h), false, String(h))
  }
})

test('que pedidos son de la app', () => {
  assert.equal(esPedidoDeLaApp({ host: 'menu.net.ar', desdeVitrina: true }), true)
  assert.equal(esPedidoDeLaApp({ host: 'capta.ar', desdeVitrina: false }), true)
  assert.equal(esPedidoDeLaApp({ host: 'menu.net.ar', desdeVitrina: false }), false)
  assert.equal(esPedidoDeLaApp({ host: 'dolce.capta.ar' }), false)
  // El QR de una mesa es del local, aunque la direccion sea la de la app.
  assert.equal(esPedidoDeLaApp({ host: 'capta.ar', mesa: true }), false)
  assert.equal(esPedidoDeLaApp({}), false)
})

// El servidor del menu, con la base simulada.
function repositorio(filas) {
  const repo = Object.create(SupabaseOrderRepository.prototype)
  repo.consultas = []
  repo.request = async (ruta) => {
    repo.consultas.push(ruta)
    if (filas instanceof Error) throw filas
    return filas
  }
  repo.fetchRestaurant = async slug => ({ id: 'r1', slug, horarios: {} })
  return repo
}

test('el servidor: sin fila, con la fila apagada o sin base, la app esta cerrada', async (t) => {
  t.mock.method(Date, 'now', () => APERTURA_PEDIDOS_CAPTA)
  assert.equal(await repositorio([]).appTomaPedidos(), false)
  assert.equal(await repositorio([{ valor: { habilitado: false } }]).appTomaPedidos(), false)
  assert.equal(await repositorio(new Error('sin base')).appTomaPedidos(), false)
  assert.equal(await repositorio([{ valor: { habilitado: true } }]).appTomaPedidos(), true)
})

test('el servidor rechaza el pedido de la app mientras este cerrada', async (t) => {
  t.mock.method(Date, 'now', () => APERTURA_PEDIDOS_CAPTA)
  for (const payload of [{ desdeVitrina: true }, { hostDelPedido: 'capta.ar' }]) {
    await assert.rejects(
      () => repositorio([]).createOrder('dolce', payload),
      (e) => e.code === 'ORDER_TAKING_PAUSED' && e.statusCode === 409 && e.ordering.paused === true && /viernes 11/.test(e.message),
    )
  }
})

test('el servidor no frena el menu propio del local ni la app ya habilitada', async (t) => {
  t.mock.method(Date, 'now', () => APERTURA_PEDIDOS_CAPTA)
  // Pasan el control y siguen hasta las validaciones de siempre: lo que falle despues no es el corte.
  const pasa = async (repo, payload) => {
    try {
      await repo.createOrder('dolce', payload)
    } catch (e) {
      assert.doesNotMatch(String(e.message), /viernes 11/)
    }
  }
  const delLocal = repositorio([])
  await pasa(delLocal, { hostDelPedido: 'dolce.capta.ar' })
  assert.ok(!delLocal.consultas.some((c) => c.includes('capta_ajustes')), 'el menu del local ni consulta el ajuste')
  await pasa(repositorio([{ valor: { habilitado: true } }]), { desdeVitrina: true, hostDelPedido: 'capta.ar' })
})

test('Año Nuevo permite consultar la carta pero rechaza pedidos sin nombrar comercios', async (t) => {
  for (const hora of ['02:00', '12:00']) {
    const reloj = t.mock.method(Date, 'now', () => Date.parse('2027-01-01T' + hora + ':00-03:00'))
    await assert.rejects(
      () => repositorio([{ valor: { habilitado: true } }]).createOrder('dolce', { desdeVitrina: true }),
      e => e.code === 'ORDER_TAKING_PAUSED' && e.statusCode === 409 &&
        /ver el menú/.test(e.message) && !/milkey|troka/i.test(e.message),
    )
    reloj.mock.restore()
  }
})
