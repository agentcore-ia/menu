import 'dotenv/config'
import { embudo } from './embudo.js'
import { celularDelPedidoValido, MENSAJE_CELULAR_DE_MESA, MENSAJE_CELULAR_INVALIDO } from '../shared/celular.js'
import { esDominioDeLaApp } from '../shared/appCapta.js'
import express from 'express'
import { getServerConfig } from './config.js'
import { createMenuRepository } from './repositories/menuRepository.js'
import { createOrderRepository } from './repositories/orderRepository.js'
import { cotizacionSinCosto } from '../shared/envioDelLocal.js'
import { createLoyaltyRepository } from './repositories/loyaltyRepository.js'
import { createAdminRepository } from './admin/createAdminRepository.js'
import { assertAdminToken } from './admin/requireAdminToken.js'
import { createMenuManifest } from './pwaManifest.js'
import { resolveDeliveryQuote } from './deliveryZones.js'
import { horariosDelPedido, menuParaLaApp } from '../shared/captaSoloApp.js'
import { mandados } from './mandados.js'
import { cuenta } from './cuenta.js'
import { cupones } from './cupones.js'
import { pedidoActivo } from './pedidoActivo.js'
import { registrarTrafico } from './trafico.js'
import { atenderLlamadoDeMesa, wifiDeLaMesa } from './llamadosDeMesa.js'
import { menuParaElCliente } from './menuPublico.js'
import { menuPublicadoEnCapta } from '../shared/menuCompartido.js'

const config = getServerConfig()
const repository = createMenuRepository(config)
const orderRepository = createOrderRepository(config)
const loyaltyRepository = createLoyaltyRepository(config)
const adminRepository = createAdminRepository(config)
const app = express()
app.post('/api/delivery/trafico', express.json({ limit: '4kb' }), registrarTrafico)

app.post('/api/admin/products/:productId/video-upload', express.raw({ type: 'video/*', limit: '50mb' }), async (req, res) => {
  try {
    assertAdminToken(config, req)
    const fileName = req.headers['x-file-name']
    const contentType = req.headers['content-type']

    if (!req.body || !req.body.length) {
      res.status(400).json({ error: 'VIDEO_REQUIRED', message: 'Selecciona un video para subir.' })
      return
    }

    const product = await adminRepository.uploadProductVideo(req.params.productId, {
      buffer: req.body,
      fileName: Array.isArray(fileName) ? fileName[0] : fileName,
      contentType: Array.isArray(contentType) ? contentType[0] : contentType,
    })

    if (!product) {
      res.status(404).json({ error: 'PRODUCT_NOT_FOUND', message: 'Producto no encontrado.' })
      return
    }

    res.json(product)
  } catch (error) {
    if (error instanceof Error && error.code === 'UNAUTHORIZED') {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Token admin invalido.' })
      return
    }

    res.status(500).json({
      error: 'PRODUCT_VIDEO_UPLOAD_FAILED',
      message: error instanceof Error ? error.message : 'No se pudo subir el video.',
    })
  }
})

app.post('/api/admin/products/:productId/image-upload', express.raw({ type: 'image/*', limit: '20mb' }), async (req, res) => {
  try {
    assertAdminToken(config, req)
    const fileName = req.headers['x-file-name']
    const contentType = req.headers['content-type']

    if (!req.body || !req.body.length) {
      res.status(400).json({ error: 'IMAGE_REQUIRED', message: 'Selecciona una imagen para subir.' })
      return
    }

    const product = await adminRepository.uploadProductImage(req.params.productId, {
      buffer: req.body,
      fileName: Array.isArray(fileName) ? fileName[0] : fileName,
      contentType: Array.isArray(contentType) ? contentType[0] : contentType,
    })

    if (!product) {
      res.status(404).json({ error: 'PRODUCT_NOT_FOUND', message: 'Producto no encontrado.' })
      return
    }

    res.json(product)
  } catch (error) {
    if (error instanceof Error && error.code === 'UNAUTHORIZED') {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Token admin invalido.' })
      return
    }

    res.status(500).json({
      error: 'PRODUCT_IMAGE_UPLOAD_FAILED',
      message: error instanceof Error ? error.message : 'No se pudo subir la imagen.',
    })
  }
})

app.use(express.json())

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    provider: config.dataProvider,
  })
})

// Los puntos de Capta Delivery de un cliente, por su celular.
app.get('/api/delivery/puntos', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0')

  try {
    if (req.query.config === '1') {
      res.json({ config: await orderRepository.configPuntosCapta?.() ?? null })
      return
    }
    const cuenta = await orderRepository.puntosDeCapta?.(req.query.telefono)
    if (!cuenta) {
      res.json({ puntos: 0, pesos: 0, config: null, movimientos: [] })
      return
    }
    const datos = await orderRepository.resumenDePuntos?.(cuenta)
    res.json(datos ?? { puntos: cuenta.puntos, pesos: 0, config: cuenta.config, movimientos: [] })
  } catch (error) {
    res.status(500).json({
      error: 'PUNTOS_LOAD_FAILED',
      message: 'No se pudieron cargar los puntos.',
      detail: error instanceof Error ? error.message : 'Unknown error',
    })
  }
})

// Los cupones de Capta Delivery (server/cupones.js): los crea el admin en el dashboard.
app.all('/api/delivery/cupones', cupones)

// Los mandados de Capta Delivery (server/mandados.js): los arma el dashboard.
app.all('/api/delivery/mandados', mandados)
// La cuenta del cliente (server/cuenta.js): la lleva el dashboard.
app.all('/api/delivery/cuenta', cuenta)
app.all('/api/delivery/pedido-activo', pedidoActivo)
app.post('/api/embudo', express.text({ type: 'text/plain' }), (req, res) => embudo(req, res, getServerConfig()))

// Buscar productos en todos los locales de la vitrina.
app.get('/api/delivery/buscar', async (req, res) => {
  if (req.query.ids) {
    try {
      res.json(await repository.productosGuardados(req.query.ids))
    } catch {
      res.status(503).json({ error: 'GUARDADOS_NO_DISPONIBLES' })
    }
    return
  }
  try {
    res.json(await repository.buscarEnVitrina(req.query.q, req.query.ciudad))
  } catch {
    res.json({ productos: [] })
  }
})

// "Explora": productos con foto de distintos comercios (slider de la pantalla principal).
app.get('/api/delivery/sliders', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  try { res.json(await repository.slidersVitrina(String(req.query.ciudad ?? ''))) }
  catch { res.status(503).json({ sliders: [] }) }
})

app.get('/api/delivery/explora', async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300')
  try {
    res.json(await repository.explorarVitrina(String(req.query.ciudad ?? '')))
  } catch {
    res.json({ productos: [] })
  }
})

// Si la app (capta.ar) ya toma pedidos, para avisarle al cliente antes de que arme uno.
app.get('/api/delivery/estado', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.json({ pedidos: (await orderRepository.appTomaPedidos?.(req.query.cuenta)) ?? false })
})

// La vitrina de Capta Delivery: los locales que reparten con Capta. Publica y
// sin datos de nadie (server/repositories -> listarVitrinaCapta).
app.get('/api/delivery/locales', async (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300')

  try {
    res.json(await repository.listarVitrinaCapta())
  } catch (error) {
    res.status(500).json({
      error: 'VITRINA_LOAD_FAILED',
      message: 'No se pudo cargar la lista de locales.',
      detail: error instanceof Error ? error.message : 'Unknown error',
    })
  }
})

app.get('/api/accounts/:accountId/menu', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0')

  try {
    const menu = await repository.getMenuByAccountId(req.params.accountId, { app: esDominioDeLaApp(req.headers.host) || req.query.vitrina === '1' })

    if (!menu || (req.query.accion === 'carta-capta' && !menuPublicadoEnCapta(menu)
      && !(await orderRepository.appTomaPedidos?.(menu.accountId, { soloPrueba: true })))) {
      res.status(404).json({
        error: 'MENU_NOT_FOUND',
        message: 'No se encontró un menú para esa cuenta.',
      })
      return
    }

    // Sin los ajustes internos del local (server/menuPublico.js).
    res.json(menuParaElCliente(menu))
  } catch (error) {
    res.status(500).json({
      error: 'MENU_LOAD_FAILED',
      message:
        'No se pudo cargar el menu. Revisa la configuracion de la base de datos de capta.',
      detail: error instanceof Error ? error.message : 'Unknown error',
    })
  }
})

app.get('/api/accounts/:accountId/manifest.webmanifest', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8')

  try {
    const menu = await repository.getMenuByAccountId(req.params.accountId)

    if (!menu) {
      res.status(404).json({
        error: 'MENU_NOT_FOUND',
        message: 'No se encontró un menú para esa cuenta.',
      })
      return
    }

    res.json(createMenuManifest(menu, req))
  } catch (error) {
    res.status(500).json({
      error: 'MANIFEST_LOAD_FAILED',
      message: 'No se pudo cargar la app instalable.',
      detail: error instanceof Error ? error.message : 'Unknown error',
    })
  }
})

app.get('/api/accounts/:accountId/delivery-zone', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0')

  // Igual que api/accounts/[accountId]/delivery-zone.js: la direccion
  // aproximada del punto que el cliente marco en el mapa.
  if (req.query.reverse === '1') {
    const { reverseGeocodeDelivery } = await import('./deliveryZones.js')
    const resultado = await reverseGeocodeDelivery({ lat: req.query.lat, lng: req.query.lng })
    if (!resultado) {
      res.status(400).json({ error: 'INVALID_POINT', message: 'Ese punto no es válido.' })
      return
    }
    res.json(resultado)
    return
  }

  try {
    const menu = await repository.getMenuByAccountId(req.params.accountId)

    if (!menu) {
      res.status(404).json({
        error: 'ACCOUNT_NOT_FOUND',
        message: 'No se encontró la cuenta para calcular el envío.',
      })
      return
    }

    const quote = await resolveDeliveryQuote({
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

    res.json(menuParaLaApp(menu, req.query.vitrina === '1').envioGratis ? cotizacionSinCosto(quote) : quote)
  } catch (error) {
    res.status(500).json({
      error: 'DELIVERY_ZONE_FAILED',
      message: error instanceof Error ? error.message : 'No se pudo calcular la zona de entrega.',
    })
  }
})

app.post('/api/accounts/:accountId/orders', async (req, res) => {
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

    // La direccion por la que entro la pone el servidor, no el cliente.
    const order = await orderRepository.createOrder(req.params.accountId, { ...payload, hostDelPedido: req.headers.host })

    if (!order) {
      res.status(404).json({
        error: 'ACCOUNT_NOT_FOUND',
        message: 'No se encontró la cuenta para crear el pedido.',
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
})

app.get('/api/accounts/:accountId/loyalty', async (req, res) => {
  try {
    const loyalty = await loyaltyRepository.getLoyaltyByAccountId(
      req.params.accountId,
      req.query.phone,
    )

    if (!loyalty) {
      res.status(404).json({
        error: 'ACCOUNT_NOT_FOUND',
        message: 'No se encontró la cuenta para consultar puntos.',
      })
      return
    }

    res.json(loyalty)
  } catch (error) {
    res.status(500).json({
      error: 'LOYALTY_LOAD_FAILED',
      message: error instanceof Error ? error.message : 'No se pudo consultar el programa de puntos.',
    })
  }
})

app.post('/api/accounts/:accountId/loyalty', async (req, res) => {
  try {
    const member = await loyaltyRepository.joinCommunityByAccountId(req.params.accountId, req.body ?? {})

    if (!member) {
      res.status(404).json({
        error: 'ACCOUNT_NOT_FOUND',
        message: 'No se encontró la cuenta para sumarte a la comunidad.',
      })
      return
    }

    res.json(member)
  } catch (error) {
    res.status(500).json({
      error: 'LOYALTY_JOIN_FAILED',
      message: error instanceof Error ? error.message : 'No se pudo sumarte a la comunidad.',
    })
  }
})

app.get('/api/admin/accounts', async (req, res) => {
  try {
    assertAdminToken(config, req)
    const accounts = await adminRepository.listAccounts()
    res.json(accounts)
  } catch (error) {
    if (error instanceof Error && error.code === 'UNAUTHORIZED') {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Token admin invalido.' })
      return
    }

    res.status(500).json({
      error: 'ADMIN_LOAD_FAILED',
      message: error instanceof Error ? error.message : 'No se pudo cargar el admin.',
    })
  }
})

app.post('/api/admin/accounts', async (req, res) => {
  try {
    assertAdminToken(config, req)
    const restaurant = await adminRepository.createAccount(req.body)
    res.status(201).json(restaurant)
  } catch (error) {
    if (error instanceof Error && error.code === 'UNAUTHORIZED') {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Token admin invalido.' })
      return
    }

    res.status(500).json({
      error: 'ACCOUNT_CREATE_FAILED',
      message: error instanceof Error ? error.message : 'No se pudo crear la cuenta.',
    })
  }
})

app.delete('/api/admin/accounts/:accountId', async (req, res) => {
  try {
    assertAdminToken(config, req)
    const result = await adminRepository.deleteMenu(req.params.accountId)

    if (!result) {
      res.status(404).json({ error: 'ACCOUNT_NOT_FOUND', message: 'Cuenta no encontrada.' })
      return
    }

    res.json(result)
  } catch (error) {
    if (error instanceof Error && error.code === 'UNAUTHORIZED') {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Token admin invalido.' })
      return
    }

    res.status(500).json({
      error: 'MENU_DELETE_FAILED',
      message: error instanceof Error ? error.message : 'No se pudo eliminar el menu.',
    })
  }
})

app.get('/api/admin/accounts/:accountId/editor', async (req, res) => {
  try {
    assertAdminToken(config, req)
    const data = await adminRepository.getAccountEditorData(req.params.accountId)

    if (!data) {
      res.status(404).json({ error: 'ACCOUNT_NOT_FOUND', message: 'Cuenta no encontrada.' })
      return
    }

    res.json(data)
  } catch (error) {
    if (error instanceof Error && error.code === 'UNAUTHORIZED') {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Token admin invalido.' })
      return
    }

    res.status(500).json({
      error: 'EDITOR_LOAD_FAILED',
      message: error instanceof Error ? error.message : 'No se pudo cargar el editor.',
    })
  }
})

app.patch('/api/admin/accounts/:accountId/presentation', async (req, res) => {
  try {
    assertAdminToken(config, req)
    const presentation = await adminRepository.savePresentation(req.params.accountId, req.body)

    if (!presentation) {
      res.status(404).json({ error: 'ACCOUNT_NOT_FOUND', message: 'Cuenta no encontrada.' })
      return
    }

    res.json(presentation)
  } catch (error) {
    if (error instanceof Error && error.code === 'UNAUTHORIZED') {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Token admin invalido.' })
      return
    }

    res.status(500).json({
      error: 'PRESENTATION_SAVE_FAILED',
      message: error instanceof Error ? error.message : 'No se pudo guardar la presentacion.',
    })
  }
})

app.post('/api/admin/accounts/:accountId/products/copy', async (req, res) => {
  try {
    assertAdminToken(config, req)
    const result = await adminRepository.copyProductsFromAccount(
      req.params.accountId,
      req.body?.sourceAccountId,
      {
        replaceExisting: Boolean(req.body?.replaceExisting),
      },
    )

    if (!result) {
      res.status(404).json({ error: 'ACCOUNT_NOT_FOUND', message: 'Cuenta destino no encontrada.' })
      return
    }

    res.json(result)
  } catch (error) {
    if (error instanceof Error && error.code === 'UNAUTHORIZED') {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Token admin invalido.' })
      return
    }

    res.status(500).json({
      error: 'PRODUCT_COPY_FAILED',
      message: error instanceof Error ? error.message : 'No se pudieron copiar los productos.',
    })
  }
})

app.post('/api/admin/products/:productId/video-upload-url', async (req, res) => {
  try {
    assertAdminToken(config, req)
    const upload = await adminRepository.createProductVideoUpload(req.params.productId, {
      fileName: req.body?.fileName,
      contentType: req.body?.contentType,
      size: req.body?.size,
    })

    if (!upload) {
      res.status(404).json({ error: 'PRODUCT_NOT_FOUND', message: 'Producto no encontrado.' })
      return
    }

    res.json(upload)
  } catch (error) {
    if (error instanceof Error && error.code === 'UNAUTHORIZED') {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Token admin invalido.' })
      return
    }

    res.status(500).json({
      error: 'PRODUCT_VIDEO_UPLOAD_URL_FAILED',
      message:
        error instanceof Error
          ? error.message
          : 'No se pudo preparar la subida directa del video.',
    })
  }
})

app.post('/api/admin/accounts/:accountId/asset-upload-url', async (req, res) => {
  try {
    assertAdminToken(config, req)
    const upload = await adminRepository.createMenuAssetUpload(req.params.accountId, {
      fileName: req.body?.fileName,
      contentType: req.body?.contentType,
      size: req.body?.size,
      kind: req.body?.kind,
    })

    if (!upload) {
      res.status(404).json({ error: 'ACCOUNT_NOT_FOUND', message: 'Cuenta no encontrada.' })
      return
    }

    res.json(upload)
  } catch (error) {
    if (error instanceof Error && error.code === 'UNAUTHORIZED') {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Token admin invalido.' })
      return
    }

    res.status(500).json({
      error: 'MENU_ASSET_UPLOAD_URL_FAILED',
      message:
        error instanceof Error ? error.message : 'No se pudo preparar la subida del asset.',
    })
  }
})

app.patch('/api/admin/products/:productId/media', async (req, res) => {
  try {
    assertAdminToken(config, req)
    const product = await adminRepository.updateProductMedia(req.params.productId, req.body)
    res.json(product)
  } catch (error) {
    if (error instanceof Error && error.code === 'UNAUTHORIZED') {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Token admin invalido.' })
      return
    }

    res.status(500).json({
      error: 'PRODUCT_MEDIA_SAVE_FAILED',
      message: error instanceof Error ? error.message : 'No se pudo guardar el media del producto.',
    })
  }
})

app.listen(config.port, () => {
  console.log(`capta menu API listening on http://127.0.0.1:${config.port}`)
})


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


// ---- TABLE QR EXPERIENCE ENDPOINTS ----
// Llamar al mozo (server/llamadosDeMesa.js): la misma logica que usa Vercel.
app.all('/api/accounts/:accountId/tables/:mesaId/call', express.json(), async (req, res) => {
  const r = await atenderLlamadoDeMesa(config, {
    metodo: req.method,
    accountId: req.params.accountId,
    mesaParam: req.params.mesaId,
    cuerpo: req.body || {},
    consulta: req.query || {},
  });
  res.setHeader('Cache-Control', 'no-store');
  res.status(r.status).json(r.cuerpo);
});

// El Wi-Fi del local, para la pantalla de la mesa.
app.get('/api/accounts/:accountId/tables/:mesaId/wifi', async (req, res) => {
  const r = await wifiDeLaMesa(config, { accountId: req.params.accountId, mesaParam: req.params.mesaId });
  res.setHeader('Cache-Control', 'no-store');
  res.status(r.status).json(r.cuerpo);
});

app.get('/api/accounts/:accountId/tables/:mesaId/session', async (req, res) => {
  try {
    const { accountId, mesaId } = req.params;
    
    // Resolve restaurant ID first
    const restRes = await fetch(`${config.supabaseUrl}/rest/v1/restaurants?slug=eq.${encodeURIComponent(accountId)}&select=id`, {
      headers: { apikey: config.supabaseApiKey, Authorization: `Bearer ${config.supabaseApiKey}` }
    });
    const restData = await restRes.json();
    if (!restData || restData.length === 0) return res.status(404).json({ error: 'Not found' });
    const restaurantId = restData[0].id;

    // Get current session
    const sessionRes = await fetch(`${config.supabaseUrl}/rest/v1/table_sessions?restaurant_id=eq.${restaurantId}&table_id=eq.${mesaId}&status=in.(open,pending_payment,partially_paid)&select=*&limit=1`, {
      headers: { apikey: config.supabaseApiKey, Authorization: `Bearer ${config.supabaseApiKey}` }
    });
    const sessionData = await sessionRes.json();
    
    if (sessionData && sessionData.length > 0) {
      res.json(sessionData[0]);
    } else {
      res.json(null);
    }
  } catch (error) {
    res.status(500).json({ error: 'Internal error' });
  }
});


  async function resolveMesaId(restaurantId, mesaIdParam) {
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(mesaIdParam)) {
      return mesaIdParam;
    }
    const decodedName = decodeURIComponent(mesaIdParam).toLowerCase().trim();
    const res = await fetch(`${config.supabaseUrl}/rest/v1/mesas?restaurant_id=eq.${restaurantId}&select=id,name`, {
      headers: { apikey: config.supabaseApiKey, Authorization: `Bearer ${config.supabaseApiKey}` }
    });
    const tables = await res.json();
    const matched = (tables || []).find(t => 
      t.name?.toLowerCase().trim() === decodedName ||
      t.name?.toLowerCase().trim() === `mesa ${decodedName}` ||
      t.name?.toLowerCase().trim() === `mesa${decodedName}`
    );
    return matched ? matched.id : null;
  }

  app.get('/api/accounts/:accountId/tables/:mesaId/orders', async (req, res) => {
  try {
    const { accountId, mesaId } = req.params;
    
    const restRes = await fetch(`${config.supabaseUrl}/rest/v1/restaurants?slug=eq.${encodeURIComponent(accountId)}&select=id`, {
      headers: { apikey: config.supabaseApiKey, Authorization: `Bearer ${config.supabaseApiKey}` }
    });
    const restData = await restRes.json();
    if (!restData || restData.length === 0) return res.status(404).json({ error: 'Not found' });
          const restaurantId = restData[0].id;
      
      const realTableId = await resolveMesaId(restaurantId, mesaId);
      if (!realTableId) return res.json([]);
  
      const ordersRes = await fetch(`${config.supabaseUrl}/rest/v1/pedidos?restaurant_id=eq.${restaurantId}&table_id=eq.${realTableId}&status=in.(new,preparing,ready,delivering)&select=*,items_pedido(*)`, {
      headers: { apikey: config.supabaseApiKey, Authorization: `Bearer ${config.supabaseApiKey}` }
    });
    const ordersData = await ordersRes.json();
    
    res.json(ordersData || []);
  } catch (error) {
    res.status(500).json({ error: 'Internal error' });
  }
});

app.post('/api/accounts/:accountId/tables/:mesaId/pay', express.json(), async (req, res) => {
  try {
    const { accountId, mesaId } = req.params;
    const { amount, payment_method } = req.body;
    
    const restRes = await fetch(`${config.supabaseUrl}/rest/v1/restaurants?slug=eq.${encodeURIComponent(accountId)}&select=id`, {
      headers: { apikey: config.supabaseApiKey, Authorization: `Bearer ${config.supabaseApiKey}` }
    });
    const restData = await restRes.json();
    if (!restData || restData.length === 0) return res.status(404).json({ error: 'Not found' });
    const restaurantId = restData[0].id;

      const realTableId = await resolveMesaId(restaurantId, mesaId);
      if (!realTableId) return res.json({ success: true }); // Fallback so it doesn't crash

      const sessionRes = await fetch(`${config.supabaseUrl}/rest/v1/table_sessions?restaurant_id=eq.${restaurantId}&table_id=eq.${realTableId}&status=in.(open,pending_payment)&select=id&limit=1`, {
        headers: { apikey: config.supabaseApiKey, Authorization: `Bearer ${config.supabaseApiKey}` }
      });
    const sessionData = await sessionRes.json();
    
    if (sessionData && sessionData.length > 0) {
      const sessionId = sessionData[0].id;
      
      if (payment_method === 'mercadopago' || payment_method === 'applepay') {
        const baseUrl = String(config.dashboardUrl || '').replace(/\/+$/, '');
        const serviceKey = config.internalServiceKey || config.supabaseWriteApiKey || config.supabaseApiKey;

        const mpRes = await fetch(`${baseUrl}/api/payments/mercadopago/create-table-preference`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-capta-service-key': serviceKey,
          },
          body: JSON.stringify({
            tableSessionId: sessionId,
            amount: amount,
            accountId: accountId
          })
        });

        if (mpRes.ok) {
          const prefData = await mpRes.json();
          // The dashboard endpoint already updates table_sessions to pending_payment
          return res.json({ success: true, payment_url: prefData.paymentLink });
        } else {
          const mpErr = await mpRes.text();
          console.error("Dashboard MP Preference Error:", mpErr);
          return res.status(500).json({ error: 'Failed to create payment preference via dashboard', details: mpErr });
        }
      } else {
        // Mock payment fallback
        await fetch(`${config.supabaseUrl}/rest/v1/table_sessions?id=eq.${sessionId}`, {
          method: 'PATCH',
          headers: { 
            'Content-Type': 'application/json',
            apikey: config.supabaseWriteApiKey, 
            Authorization: `Bearer ${config.supabaseWriteApiKey}`,
            Prefer: 'return=representation'
          },
          body: JSON.stringify({ status: 'paid', paid_amount: amount, closed_at: new Date().toISOString() })
        });
      }
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Internal error' });
  }
});

app.post('/api/accounts/:accountId/tables/:mesaId/feedback', express.json(), async (req, res) => {
  try {
    const { accountId, mesaId } = req.params;
    const { rating, comment } = req.body;
    
    const restRes = await fetch(`${config.supabaseUrl}/rest/v1/restaurants?slug=eq.${encodeURIComponent(accountId)}&select=id`, {
      headers: { apikey: config.supabaseApiKey, Authorization: `Bearer ${config.supabaseApiKey}` }
    });
    const restData = await restRes.json();
    if (!restData || restData.length === 0) return res.status(404).json({ error: 'Not found' });
    const restaurantId = restData[0].id;

    await fetch(`${config.supabaseUrl}/rest/v1/table_feedback`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        apikey: config.supabaseWriteApiKey, 
        Authorization: `Bearer ${config.supabaseWriteApiKey}`
      },
      body: JSON.stringify({
        restaurant_id: restaurantId,
        table_id: mesaId,
        rating,
        comment,
        experience_type: rating >= 4 ? 'positive' : rating === 3 ? 'neutral' : 'negative'
      })
    });

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Internal error' });
  }
});
// ------------------------------------------

