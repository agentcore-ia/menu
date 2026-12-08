import { resolveDeliveryQuote, reverseGeocodeDelivery } from '../../../server/deliveryZones.js'
import { getServerConfig } from '../../../server/config.js'
import { createMenuRepository } from '../../../server/repositories/menuRepository.js'
import { cotizacionSinCosto } from '../../../shared/envioDelLocal.js'
import { horariosDelPedido } from '../../../shared/captaSoloApp.js'
import { frenarPorIp, TOPES } from '../../../server/frenoIp.js'

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0')

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    res.status(405).json({
      error: 'METHOD_NOT_ALLOWED',
      message: 'Solo se permite GET.',
    })
    return
  }

  // Cada consulta usa el geocodificador (se paga): tope por IP.
  if (frenarPorIp(req, res, 'zonaDeEnvio', ...TOPES.zonaDeEnvio)) return

  // ?reverse=1&lat=&lng= : la direccion aproximada del punto que el cliente
  // marco en el mapa del checkout. Va en esta funcion y no en una nueva: el
  // plan de Vercel ya usa las 12.
  if (req.query.reverse === '1') {
    try {
      const resultado = await reverseGeocodeDelivery({ lat: req.query.lat, lng: req.query.lng })
      if (!resultado) {
        res.status(400).json({ error: 'INVALID_POINT', message: 'Ese punto no es valido.' })
        return
      }
      res.status(200).json(resultado)
    } catch (error) {
      res.status(500).json({
        error: 'REVERSE_FAILED',
        message: error instanceof Error ? error.message : 'No se pudo buscar la direccion.',
      })
    }
    return
  }

  const config = getServerConfig()
  const repository = createMenuRepository(config)

  try {
    const menu = await repository.getMenuByAccountId(req.query.accountId)

    if (!menu) {
      res.status(404).json({
        error: 'ACCOUNT_NOT_FOUND',
        message: 'No se encontro la cuenta para calcular el envio.',
      })
      return
    }

    const quote = await resolveDeliveryQuote({
      // ?vitrina=1: el cliente viene de capta.ar (shared/captaSoloApp.js).
      horarios: horariosDelPedido(menu.businessHours, req.query.vitrina === '1'),
      fallbackFee: menu.deliveryFee,
      address: req.query.address,
      neighborhood: req.query.neighborhood,
      city: req.query.city || menu.city,
      province: req.query.province || menu.province,
      originCoordinates: menu.localLocation,
      confirmed: req.query.confirmed === 'true',
      coordinates:
        req.query.lat && req.query.lng
          ? {
              lat: req.query.lat,
              lng: req.query.lng,
              label: req.query.label,
              radio: req.query.radio,
            }
          : null,
    })

    res.status(200).json(menu.envioGratis ? cotizacionSinCosto(quote) : quote)
  } catch (error) {
    res.status(500).json({
      error: 'DELIVERY_ZONE_FAILED',
      message: error instanceof Error ? error.message : 'No se pudo calcular la zona de entrega.',
    })
  }
}
