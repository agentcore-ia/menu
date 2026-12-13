import { getServerConfig } from '../../../server/config.js'
import { celularDelPedidoValido, MENSAJE_CELULAR_DE_MESA, MENSAJE_CELULAR_INVALIDO } from '../../../shared/celular.js'
import { pagarConTarjeta } from '../../../server/pagarConTarjeta.js'
import { estadoDelPago } from '../../../server/estadoDelPago.js'
import { mandados } from '../../../server/mandados.js'
import { cuenta } from '../../../server/cuenta.js'
import { cupones } from '../../../server/cupones.js'
import { pedidoActivo } from '../../../server/pedidoActivo.js'
import { registrarTrafico } from '../../../server/trafico.js'
import { embudo } from '../../../server/embudo.js'
import { createOrderRepository } from '../../../server/repositories/orderRepository.js'
import { ACCIONES_QUE_MANDAN, frenarPorIp, TOPES } from '../../../server/frenoIp.js'

export default async function handler(req, res) {
  if (req.query?.ruta === 'trafico') return registrarTrafico(req, res)
  // ¿El pedido ya esta pago? Lo pregunta el menu cuando el cliente vuelve de
  // Mercado Pago. Entra por esta funcion con un rewrite (vercel.json), igual que
  // la tarjeta: sumar un archivo mas es pasarse del limite de funciones. Va
  // ANTES del filtro de POST porque es una consulta (GET).
  if (req.query?.accion === 'estado-del-pago') {
    await estadoDelPago(req, res)
    return
  }

  // Los mandados de Capta Delivery (/api/delivery/mandados). Entran por esta
  // funcion con un rewrite por el mismo tope de funciones de Vercel. Van antes
  // del filtro de POST porque tambien tienen consultas (GET).
  //
  // El rewrite marca la ruta con `ruta`, NO con `accion`: el manejador lee
  // `accion` para saber que hacer (ciudades, cotizar). Con el mismo parametro
  // el rewrite pisaba el del cliente y todo terminaba en "Accion desconocida".
  if (req.query?.ruta === 'mandados') {
    if (req.method === 'POST' && frenarPorIp(req, res, 'mandados', ...TOPES.mandados)) return
    await mandados(req, res)
    return
  }

  // La cuenta del cliente de Capta Delivery (/api/delivery/cuenta): mismo
  // camino y mismo motivo que los mandados.
  if (req.query?.ruta === 'cuenta') {
    // Pedir el codigo por WhatsApp (o girar sin cuenta) tiene su propio tope: en cantidad, arriesga el numero de Capta.
    if (req.method === 'POST' && ACCIONES_QUE_MANDAN.has(req.body?.accion) && frenarPorIp(req, res, 'codigoWhatsapp', ...TOPES.codigoWhatsapp)) return
    if (frenarPorIp(req, res, 'cuenta', ...TOPES.cuenta)) return
    await cuenta(req, res)
    return
  }

  // Embudo de conversion (/api/embudo): los pasos de cada visita. Mismo camino por el tope de funciones.
  if (req.query?.ruta === 'embudo') {
    if (frenarPorIp(req, res, 'embudo', ...TOPES.embudo)) return
    await embudo(req, res, getServerConfig())
    return
  }

  if (req.query?.ruta === 'pedido-activo') {
    await pedidoActivo(req, res)
    return
  }

  // Los cupones de Capta Delivery (/api/delivery/cupones): mismo camino.
  if (req.query?.ruta === 'cupones') {
    if (frenarPorIp(req, res, 'cupones', ...TOPES.cupones)) return
    await cupones(req, res)
    return
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    res.status(405).json({
      error: 'METHOD_NOT_ALLOWED',
      message: 'Solo se permite POST.',
    })
    return
  }

  // Vercel cuenta una funcion por archivo y el plan permite doce: ya estaban
  // todas usadas. El pago con tarjeta entra por aca con un rewrite en vez de
  // sumar un archivo, que es lo que hizo fallar el deploy sin avisar.
  if (req.query?.accion === 'pagar-con-tarjeta') {
    await pagarConTarjeta(req, res)
    return
  }

  // Pedidos inventados en cantidad se imprimen en las cocinas: tope por IP.
  if (frenarPorIp(req, res, 'pedido', ...TOPES.pedido)) return

  try {
    const payload = req.body ?? {}

    if (!payload.customer?.name) {
      res.status(400).json({
        error: 'CUSTOMER_REQUIRED',
        message: 'El nombre es obligatorio para enviar el pedido.',
      })
      return
    }

    // En la mesa el celular es opcional (shared/celular.js).
    const esPedidoDeMesa = payload.deliveryType === 'mesa'
    if (!celularDelPedidoValido(payload.customer?.phone, esPedidoDeMesa)) {
      res.status(400).json({
        error: 'CUSTOMER_PHONE_REQUIRED',
        message: esPedidoDeMesa ? MENSAJE_CELULAR_DE_MESA : MENSAJE_CELULAR_INVALIDO,
      })
      return
    }

    const hasProducts = Array.isArray(payload.items) && payload.items.length > 0
    const hasRedemptions = Array.isArray(payload.redemptions) && payload.redemptions.length > 0

    if (!hasProducts && !hasRedemptions) {
      res.status(400).json({
        error: 'ITEMS_REQUIRED',
        message: 'Agrega al menos un producto o canje al pedido.',
      })
      return
    }

    if (hasProducts && !payload.items.every(isValidOrderItem)) {
      res.status(400).json({
        error: 'INVALID_ITEMS',
        message: 'Revisa los productos del pedido antes de enviarlo.',
      })
      return
    }

    const config = getServerConfig()
    const repository = createOrderRepository(config)
    // La direccion por la que entro la pone el servidor, no el cliente.
    const order = await repository.createOrder(req.query.accountId, { ...payload, hostDelPedido: req.headers.host })

    if (!order) {
      res.status(404).json({
        error: 'ACCOUNT_NOT_FOUND',
        message: 'No se encontro la cuenta para crear el pedido.',
      })
      return
    }

    res.status(201).json(order)
  } catch (error) {
    if (error?.code === 'DELIVERY_OUT_OF_AREA') {
      res.status(error.statusCode ?? 422).json({
        error: 'DELIVERY_OUT_OF_AREA',
        message: error.message,
        deliveryQuote: error.deliveryQuote ?? null,
      })
      return
    }

    // Promo solo en efectivo con otra forma de pago: el cliente tiene que ver
    // el porque, no un "no se pudo crear el pedido".
    if (error?.code === 'CASH_ONLY_ITEMS') {
      res.status(error.statusCode ?? 422).json({
        error: 'CASH_ONLY_ITEMS',
        message: error.message,
      })
      return
    }

    if (error?.code === 'RESTAURANT_CLOSED') {
      res.status(error.statusCode ?? 409).json({
        error: 'RESTAURANT_CLOSED',
        message: error.message,
        ordering: error.ordering ?? null,
      })
      return
    }

    if (error?.code === 'ORDER_TAKING_PAUSED' || error?.ordering?.paused === true) {
      res.status(error.statusCode ?? 409).json({
        error: 'ORDER_TAKING_PAUSED',
        message: error.message,
        ordering: error.ordering ?? null,
      })
      return
    }

    // Las demas reglas del pedido (celular, envio, productos fuera de dia)
    // vienen con su codigo y un mensaje para el cliente: son un 4xx, no una
    // falla del servidor.
    if (error?.code && error.statusCode >= 400 && error.statusCode < 500) {
      res.status(error.statusCode).json({ error: error.code, message: error.message })
      return
    }

    res.status(500).json({
      error: 'ORDER_CREATE_FAILED',
      message: error instanceof Error ? error.message : 'No se pudo crear el pedido.',
    })
  }
}


function isValidOrderItem(item) {
  if (!item || typeof item !== 'object') return false

  const quantity = Number(item.quantity)
  const unitPrice = Number(item.unitPrice)

  return (
    typeof item.name === 'string' &&
    item.name.trim().length > 0 &&
    Number.isFinite(quantity) &&
    quantity > 0 &&
    Number.isFinite(unitPrice) &&
    unitPrice >= 0
  )
}
