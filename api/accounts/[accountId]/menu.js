import { esDominioDeLaApp } from '../../../shared/appCapta.js'
import { getServerConfig } from '../../../server/config.js'
import { createMenuRepository } from '../../../server/repositories/menuRepository.js'
import { createOrderRepository } from '../../../server/repositories/orderRepository.js'
import { menuParaElCliente } from '../../../server/menuPublico.js'
import { menuPublicadoEnCapta } from '../../../shared/menuCompartido.js'
import { paginaParaCompartir } from '../../../server/compartirMenu.js'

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

  const config = getServerConfig()
  const repository = createMenuRepository(config)

  // Los puntos de Capta Delivery de un cliente (por su celular). Entra por
  // aca por lo mismo que la vitrina: el tope de funciones de Vercel.
  if (req.query.accion === 'puntos') {
    res.setHeader('Cache-Control', 'no-store, max-age=0')
    try {
      const orderRepository = createOrderRepository(config)
      if (req.query.config === '1') {
        res.status(200).json({ config: await orderRepository.configPuntosCapta?.() ?? null })
        return
      }
      const cuenta = await orderRepository.puntosDeCapta?.(req.query.telefono)
      if (!cuenta) {
        res.status(200).json({ puntos: 0, pesos: 0, config: null, movimientos: [] })
        return
      }
      const datos = await orderRepository.resumenDePuntos?.(cuenta)
      res.status(200).json(datos ?? { puntos: cuenta.puntos, pesos: 0, config: cuenta.config, movimientos: [] })
    } catch (error) {
      res.status(500).json({
        error: 'PUNTOS_LOAD_FAILED',
        message: 'No se pudieron cargar los puntos.',
        detail: error instanceof Error ? error.message : 'Unknown error',
      })
    }
    return
  }

  // Si la app (capta.ar) ya toma pedidos (/api/delivery/estado): mismo camino.
  if (req.query.accion === 'estado-app') {
    res.setHeader('Cache-Control', 'no-store, max-age=0')
    res.status(200).json({ pedidos: (await createOrderRepository(config).appTomaPedidos?.(req.query.cuenta)) ?? false })
    return
  }

  // La vitrina de Capta Delivery (/api/delivery/locales) entra por ESTA misma
  // funcion: vercel.json la reescribe hasta aca con accion=vitrina. No tiene
  // que ver con la cuenta de la direccion, que se ignora.
  //
  // Por que asi y no un archivo propio en api/: el plan de Vercel tiene un tope
  // de funciones y ya estaba justo. Es el mismo truco que ya se usa con
  // pay-card y con pago, que entran por orders.js. En el servidor local (
  // server/index.js) si es una ruta aparte.
  // Los productos guardados con el corazon (/api/delivery/buscar?ids=...). Si falla se avisa con 503:
  // una lista vacia significaria "ya no estan disponibles".
  if (req.query.accion === 'buscar' && req.query.ids) {
    try {
      const datos = await repository.productosGuardados(req.query.ids)
      res.setHeader('Cache-Control', 'private, max-age=30')
      res.status(200).json(datos)
    } catch {
      res.setHeader('Cache-Control', 'no-store')
      res.status(503).json({ error: 'GUARDADOS_NO_DISPONIBLES' })
    }
    return
  }

  // Buscar productos en todos los locales (/api/delivery/buscar): mismo camino.
  if (req.query.accion === 'buscar') {
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=120')
    try {
      res.status(200).json(await repository.buscarEnVitrina(req.query.q, req.query.ciudad))
    } catch {
      res.status(200).json({ productos: [] })
    }
    return
  }

  // "Explora" (/api/delivery/explora): el slider de productos de la pantalla principal.
  if (req.query.accion === 'sliders') {
    try { res.status(200).json(await repository.slidersVitrina(String(req.query.ciudad ?? ''))) }
    catch { res.status(503).json({ sliders: [] }) }
    return
  }

  if (req.query.accion === 'explora') {
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300')
    try {
      res.status(200).json(await repository.explorarVitrina(String(req.query.ciudad ?? '')))
    } catch {
      res.status(200).json({ productos: [] })
    }
    return
  }

  // La vista previa al compartir un link (los robots de WhatsApp y compania): vercel.json los
  // reescribe hasta aca. Va por esta funcion por el tope de funciones de Vercel.
  if (req.query.accion === 'compartir') {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    let html = null
    try {
      html = await paginaParaCompartir({ host, ruta: req.query.ruta, repository })
    } catch {
      html = null
    }
    if (!html) {
      // No es de un local (o fallo la base): el html de siempre, que nunca quede sin pagina.
      const r = await fetch('https://www.menu.net.ar/host.html').catch(() => null)
      html = r?.ok ? await r.text() : '<!doctype html><title>Menú digital</title>'
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600, stale-while-revalidate=86400')
    res.status(200).send(html)
    return
  }

  if (req.query.accion === 'vitrina') {
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300')

    try {
      res.status(200).json(await repository.listarVitrinaCapta())
    } catch (error) {
      res.status(500).json({
        error: 'VITRINA_LOAD_FAILED',
        message: 'No se pudo cargar la lista de locales.',
        detail: error instanceof Error ? error.message : 'Unknown error',
      })
    }
    return
  }

  try {
    const menu = await repository.getMenuByAccountId(req.query.accountId, { app: esDominioDeLaApp(req.headers.host) || req.query.vitrina === '1' })

    if (!menu || (req.query.accion === 'carta-capta' && !menuPublicadoEnCapta(menu)
      && !(await createOrderRepository(config).appTomaPedidos?.(menu.accountId, { soloPrueba: true })))) {
      res.status(404).json({
        error: 'MENU_NOT_FOUND',
        message: 'No se encontro un menu para esa cuenta.',
      })
      return
    }

    // Sin los ajustes internos del local (server/menuPublico.js).
    res.status(200).json(menuParaElCliente(menu))
  } catch (error) {
    res.status(500).json({
      error: 'MENU_LOAD_FAILED',
      message: 'No se pudo cargar el menu.',
      detail: error instanceof Error ? error.message : 'Unknown error',
    })
  }
}
