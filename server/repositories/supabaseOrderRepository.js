import { preciosDeSliders, validarLineasDeOferta, validarMaximoDeLanzamiento, productosSinComisionDeSliders, comisionDeOfertas, puntosDeOfertas, pedidoConPromosLanzamiento, validarBeneficiosDeLanzamiento, idsDePromosLanzamiento, MENSAJE_LANZAMIENTO_NO_ACUMULABLE, UUID_PRODUCTO } from '../../shared/slidersCapta.js'
import { leerAgendaOferta, ofertaDiariaVigente, RUTA_AGENDA_OFERTAS } from '../../shared/ofertaDiaria.js'
import { createMenuRepository } from './menuRepository.js'
import { localPagaElEnvio } from '../../shared/envioDelLocal.js'
import { registrarPedidoEnEmbudo } from '../embudo.js'
import { pausaDeLaApp, appHabilitada, cuentaDePruebaHabilitada, CLAVE_AJUSTE_APP, esPedidoDeLaApp, mensajeAppCerrada } from '../../shared/appCapta.js'
import {
  calculateEarnedPoints,
  isMissingSupabaseRelationError,
  mapLoyaltySettingsRow,
  normalizePhone,
  parseInteger,
} from './loyaltyUtils.js'
import { getBusinessOpenStatus } from '../../shared/businessHours.js'
import { esElCentroPorDefecto } from '../../shared/ubicacionCliente.js'
import { resolveDeliveryQuote } from '../deliveryZones.js'
import { horariosDelPedido } from '../../shared/captaSoloApp.js'
import { describirDias, diaDeHoyEnArgentina, diasDelTexto } from '../../shared/diasDisponibles.js'
import { describirVigencia, normalizarPromociones, promoVigente } from '../../shared/promociones.js'
import { celularDelPedidoValido, MENSAJE_CELULAR_DE_MESA, MENSAJE_CELULAR_INVALIDO, normalizarCelular } from '../../shared/celular.js'
import { canjeConRegalos, configDePuntos } from '../../shared/puntosCapta.js'
import { cuponParaElCliente, descuentoDelCupon, motivoNoAplica, normalizarCodigo } from '../../shared/cuponesCapta.js'
import {
  beneficioDelCodigo,
  descuentoDelCodigo,
  faltaParaElBeneficio,
  soloEnElMenuDelLocal,
  etiquetaDelCodigo,
  motivoCodigoNoAplica,
  normalizarCodigoLocal,
} from '../../shared/codigoDescuento.js'
import { aceptaTransferencia, datosDeTransferencia } from '../../shared/transferencia.js'
import { leerHorarioMenuDelDia, menuDelDiaDisponible, textoHorarioMenuDelDia } from '../../shared/horarioMenuDelDia.js'
import { aceptaProgramados, anticipoDelLocal, validarProgramado } from '../../shared/pedidoProgramado.js'
import { celularDeLaSesion } from '../cuenta.js'
import { validarBeneficiosDelPedido } from '../../shared/beneficiosPedido.js'
import { pausaGeneral } from '../../shared/cierreGeneral.js'

export class SupabaseOrderRepository {
  constructor(config) {
    this.config = config
  }

  /** Si capta.ar ya toma pedidos. Sin la fila, o si no se puede leer, no. */
  async appTomaPedidos(cuenta, { soloPrueba = false } = {}) {
    if (pausaDeLaApp(Date.now(), cuenta)) return false
    try {
      const filas = await this.request(`/capta_ajustes?clave=eq.${CLAVE_AJUSTE_APP}&select=valor`)
      const valor = filas?.[0]?.valor
      return (!soloPrueba && appHabilitada(valor)) || cuentaDePruebaHabilitada(valor, cuenta)
    } catch (error) {
      console.error('No se pudo leer si la app de Capta toma pedidos:', error?.message)
      return false
    }
  }

  async createOrder(accountId, payload) {
    const leido = await this.fetchRestaurant(accountId)

    if (!leido) {
      return null
    }

    // Un local con delivery propio que sale en capta.ar: el pedido que entra por la app se cotiza y
    // se despacha como uno de Capta Delivery. Los demas pedidos del local, igual que siempre.
    const restaurant = { ...leido, horarios: horariosDelPedido(leido.horarios, payload.desdeVitrina === true) }

    // La app (capta.ar) todavia no se lanzo: lo que entra por ahi no pasa hasta que el dueño la
    // habilite. El menu propio de cada local sigue igual (shared/appCapta.js).
    const deLaApp = esPedidoDeLaApp({
      host: payload.hostDelPedido,
      desdeVitrina: payload.desdeVitrina,
      mesa: payload.deliveryType === 'mesa',
    })
    validarBeneficiosDelPedido(payload, deLaApp)
    if (deLaApp && !(await this.appTomaPedidos(leido.slug))) {
      const error = new Error(mensajeAppCerrada(Date.now(), leido.slug))
      error.code = 'ORDER_TAKING_PAUSED'
      error.statusCode = 409
      error.ordering = { configured: true, isOpen: false, paused: true, message: error.message }
      throw error
    }

    // Cierre de los menus con Capta Delivery (feriado, shared/cierreGeneral.js). Las mesas siguen.
    const conCaptaDelivery = leido.horarios?._settings?.deliveryCapta === true
    const cierre = conCaptaDelivery && !payload.mesa_id && payload.deliveryType !== 'mesa' ? pausaGeneral(Date.now(), leido.slug) : null
    if (cierre) {
      const error = new Error(cierre.mensaje)
      error.code = 'ORDER_TAKING_PAUSED'
      error.statusCode = 409
      error.ordering = { configured: true, isOpen: false, paused: true, message: cierre.mensaje }
      throw error
    }

    if (restaurant.horarios?._settings?.orderTakingPaused === true) {
      const error = new Error(
        restaurant.horarios?._settings?.orderTakingPauseMessage ||
          'El local no esta tomando pedidos por ahora. Podes volver a intentar mas tarde.',
      )
      error.code = 'ORDER_TAKING_PAUSED'
      error.statusCode = 409
      error.ordering = {
        configured: true,
        isOpen: false,
        paused: true,
        message: error.message,
      }
      throw error
    }

    // Transferencia solo si el local la tiene prendida en Ajustes. El menu ya no
    // la ofrece si esta apagada, pero la regla va aca: una pestaña abierta de
    // antes o un pedido armado a mano no la saltea (shared/transferencia.js).
    if (payload.paymentMethod === 'transferencia' && !aceptaTransferencia(restaurant)) {
      const error = new Error('Este local no está cobrando por transferencia. Elegí otra forma de pago.')
      error.code = 'PAYMENT_METHOD_NOT_AVAILABLE'
      error.statusCode = 422
      throw error
    }

    // El local puede tener Mercado Pago conectado y no querer cobrar por ahi en
    // el menu (Racing: solo efectivo y transferencia). El menu ya no ofrece esas
    // opciones, pero la regla va aca: un pedido armado a mano no la saltea.
    if (
      restaurant.horarios?._settings?.menuSinMercadoPago === true &&
      ['mercado_pago', 'tarjeta'].includes(payload.paymentMethod)
    ) {
      const error = new Error('Este local no cobra por Mercado Pago. Elegí efectivo o transferencia.')
      error.code = 'PAYMENT_METHOD_NOT_AVAILABLE'
      error.statusCode = 422
      throw error
    }

    // Sin el boton "Mercado Pago" (menuSinBotonMercadoPago): la tarjeta dentro del
    // menu sigue valiendo, el pago por Mercado Pago no.
    if (
      restaurant.horarios?._settings?.menuSinBotonMercadoPago === true &&
      payload.paymentMethod === 'mercado_pago'
    ) {
      const error = new Error('Este local no cobra por Mercado Pago. Elegí efectivo, transferencia o tarjeta.')
      error.code = 'PAYMENT_METHOD_NOT_AVAILABLE'
      error.statusCode = 422
      throw error
    }

    // Un local que no ofrece retiro en el menu (menuSinRetiro): la opcion no
    // se dibuja, pero la regla va aca: un pedido armado a mano no la saltea.
    if (
      restaurant.horarios?._settings?.menuSinRetiro === true &&
      payload.deliveryType === 'retiro' &&
      !payload.mesa_id
    ) {
      const error = new Error('Este local no tiene retiro en el local: el pedido es solo con delivery.')
      error.code = 'DELIVERY_TYPE_NOT_AVAILABLE'
      error.statusCode = 422
      throw error
    }

    const orderingStatus = getBusinessOpenStatus(restaurant.horarios)

    // "Pedir para más tarde" (shared/pedidoProgramado.js). La hora que manda la
    // pantalla se vuelve a validar contra los horarios del local: solo pasa un
    // turno que este local ofrece de verdad. Las mesas no programan.
    let programado = null
    if (payload.programadoPara && !payload.mesa_id) {
      if (!aceptaProgramados(restaurant.horarios)) {
        const error = new Error('Este local no toma pedidos programados.')
        error.code = 'SCHEDULING_NOT_AVAILABLE'
        error.statusCode = 422
        throw error
      }
      const r = validarProgramado(restaurant.horarios, payload.programadoPara, new Date(), {
        anticipo: anticipoDelLocal(restaurant.tiempo_entrega),
      })
      if (!r.ok) {
        const error = new Error(r.mensaje)
        error.code = 'SCHEDULE_NOT_AVAILABLE'
        error.statusCode = 422
        throw error
      }
      // Tampoco se programa para adentro de un cierre general.
      const turno = Date.parse(r.programadoPara)
      const cierreDelProgramado = (deLaApp && pausaDeLaApp(turno, leido.slug)) || (conCaptaDelivery && pausaGeneral(turno, leido.slug))
      if (cierreDelProgramado) {
        const error = new Error(cierreDelProgramado.mensaje)
        error.code = 'SCHEDULE_NOT_AVAILABLE'
        error.statusCode = 422
        throw error
      }
      programado = r
    }

    if (orderingStatus.configured && !orderingStatus.isOpen && !programado) {
      const error = new Error(
        orderingStatus.message ||
          'El local esta cerrado ahora. Los pedidos se habilitan en horario de atencion.',
      )
      error.code = 'RESTAURANT_CLOSED'
      error.statusCode = 409
      error.ordering = orderingStatus
      throw error
    }

    // El celular es obligatorio en TODOS los menus (shared/celular.js). El
    // checkout ya lo pide, pero la regla va aca: un pedido armado a mano o de
    // una pestaña vieja entraba con "menu-sin-telefono" y nadie podia avisarle
    // al cliente ni el repartidor llamarlo.
    // En la MESA es opcional: el cliente esta en el local. Sin celular el
    // pedido entra igual y no se le manda nada por WhatsApp.
    const esPedidoDeMesa = payload.deliveryType === 'mesa'
    if (!celularDelPedidoValido(payload.customer?.phone, esPedidoDeMesa)) {
      const error = new Error(esPedidoDeMesa ? MENSAJE_CELULAR_DE_MESA : MENSAJE_CELULAR_INVALIDO)
      error.code = 'PHONE_REQUIRED'
      error.statusCode = 422
      throw error
    }

    // Antes de tocar la base: un pedido rechazado por pagar una promo de
    // efectivo con otra cosa no tiene que dejar cliente ni conversacion.
    // Usar puntos de Capta exige el celular VERIFICADO (entrar con el codigo
    // por WhatsApp en menu.net.ar/pedi), y que sea el mismo del pedido. Sin
    // esto, con escribir el numero de otro se usaban sus puntos. Va antes de
    // tocar la base: un pedido rechazado no deja nada a medias. Se rechaza en
    // vez de ignorar los puntos: el cliente vio un total con el descuento.
    if (payload.desdeVitrina === true && Number(payload.puntosCapta) > 0) {
      const verificado = await celularDeLaSesion(payload.sesionCapta)
      if (!verificado || verificado !== normalizarCelular(payload.customer?.phone)) {
        const error = new Error('Para usar tus puntos verificá tu celular con el código que te llega por WhatsApp.')
        error.code = 'PUNTOS_SIN_VERIFICAR'
        error.statusCode = 403
        throw error
      }
    }

    await this.validateCashOnlyItems(Array.isArray(payload.items) ? payload.items : [], payload)
    await this.validateDayRestrictedItems(Array.isArray(payload.items) ? payload.items : [])
    await this.validatePromoSchedule(restaurant.id, Array.isArray(payload.items) ? payload.items : [])
    await this.validateDailyMenuHorario(restaurant, Array.isArray(payload.items) ? payload.items : [])

    // Ofertas exclusivas de la app: precio, comisión y extras del catálogo, nunca del navegador.
    let slidersDelPedido = []
    if (deLaApp) {
      const [filas, agenda] = await Promise.all([
        this.request('/capta_vitrina_config?id=eq.1&select=config'),
        this.request(RUTA_AGENDA_OFERTAS),
      ])
      const diaria = ofertaDiariaVigente(leerAgendaOferta(agenda?.[0]?.valor))
      const sliders = filas?.[0]?.config?.sliders
      validarBeneficiosDeLanzamiento(payload, sliders)
      slidersDelPedido = sliders
      const items = Array.isArray(payload.items) ? payload.items : []
      validarMaximoDeLanzamiento(items, sliders)
      const precios = preciosDeSliders(sliders, diaria)
      const exentos = productosSinComisionDeSliders(sliders)
      if (items.some((p) => p.ofertaCapta || precios.has(String(p.productId || '')) || exentos.has(String(p.productId || '')))) {
        const menu = await createMenuRepository(this.config).getMenuByAccountId(accountId, { app: true, preciosHabituales: true })
        payload = { ...payload, items: validarLineasDeOferta(items, menu, sliders, diaria) }
      }
    }

    await this.validarExclusivosDelPedido(restaurant.id, payload.items, deLaApp, slidersDelPedido)
    const transferenciaManual = await this.transferenciaRequiereConfirmacion(deLaApp, payload.paymentMethod, payload.mesa_id, restaurant.id)
    const loyaltySettings = await this.fetchLoyaltySettings(restaurant.id)
    const customer = await this.upsertCustomer(restaurant, payload.customer)
    const conversation = await this.ensureWhatsappConversation(restaurant, customer)
    const orderProducts = Array.isArray(payload.items) ? payload.items : []
    await this.validateStockForOrder(restaurant, orderProducts)
    const subtotal = orderProducts.reduce(
      (total, item) => total + Number(item.unitPrice ?? 0) * Number(item.quantity ?? 0),
      0,
    )
    const redemptionPreview = await this.prepareRewardRedemptions({
      restaurant,
      customer,
      redemptions: payload.redemptions,
      loyaltySettings,
      subtotal,
    })
    const discountAmount = redemptionPreview?.discountAmount ?? 0
    const discountedSubtotal = Math.max(0, subtotal - discountAmount)
    const shouldChargeDelivery = payload.deliveryType === 'delivery'
    const deliveryQuote = shouldChargeDelivery
      ? await resolveDeliveryQuote({
          horarios: restaurant.horarios,
          fallbackFee: restaurant.delivery_fee,
          address: payload.customer?.address,
          neighborhood: payload.customer?.neighborhood,
          city: payload.customer?.city || restaurant.city,
          province: restaurant.horarios?._settings?.businessLocation?.province,
          originCoordinates: restaurant.horarios?._settings?.businessLocation ?? null,
          confirmed: Boolean(payload.deliveryQuote?.coordinates),
          coordinates: payload.deliveryQuote?.coordinates ?? null,
        })
      : null

    if (shouldChargeDelivery && deliveryQuote?.allowed === false) {
      const error = new Error(deliveryQuote.message || 'La dirección está fuera del área de entrega.')
      error.code = 'DELIVERY_OUT_OF_AREA'
      error.statusCode = 422
      error.deliveryQuote = deliveryQuote
      throw error
    }

    // El precio del viaje segun la zona. Mas abajo se separa quien lo paga.
    const envioDeLaZona = shouldChargeDelivery ? Number(deliveryQuote?.fee ?? restaurant.delivery_fee ?? 0) : 0

    // Con Capta Delivery el envio es la plata del viaje: en $0 el repartidor no
    // cobra y Capta no factura. Paso cuando un local tenia las zonas apagadas:
    // el menu usaba su "envio fijo", que estaba en $0, y el pedido salia
    // gratis. La base tiene la misma regla (pedidos_envio_capta_obligatorio).
    if (
      shouldChargeDelivery &&
      restaurant.horarios?._settings?.deliveryCapta === true &&
      !(envioDeLaZona > 0)
    ) {
      const error = new Error(
        'No pudimos calcular el envío a esa dirección. Revisala o elegí retirar en el local.',
      )
      error.code = 'DELIVERY_FEE_REQUIRED'
      error.statusCode = 422
      throw error
    }

    // Envio a cargo del local (shared/envioDelLocal.js): al cliente no se le cobra y queda anotado
    // aparte para que Capta se lo cobre al local.
    const envioDelLocal = localPagaElEnvio(restaurant.horarios?._settings, subtotal) ? envioDeLaZona : 0
    const deliveryFee = envioDeLaZona - envioDelLocal

    // Recargo por metodo de pago (dashboard > Ajustes > horarios._settings.
    // paymentSurcharge = { methods: ['transferencia','mercado_pago'], percent }),
    // mismo mecanismo que agentTestPhones/orderTakingPaused. Se calcula server-side
    // (no confiamos en el total que mande el cliente) para que tambien quede
    // reflejado en el link de Mercado Pago, que se genera a partir de pedido.total.
    const surchargeConfig = restaurant.horarios?._settings?.paymentSurcharge
    const surchargePercent =
      surchargeConfig &&
      Array.isArray(surchargeConfig.methods) &&
      surchargeConfig.methods.includes(payload.paymentMethod)
        ? Number(surchargeConfig.percent ?? 0)
        : 0
    const surchargeAmount =
      surchargePercent > 0 ? Math.round(((discountedSubtotal + deliveryFee) * surchargePercent) / 100) : 0

    // El codigo de descuento de una campaña del LOCAL (reactivacion / post-compra): uno por cliente,
    // vale una sola vez y tiene vencimiento. Se valida ACA: el navegador solo propone. Es un
    // porcentaje de la comida y lo pone el local (va a discount_amount, no a lo de Capta).
    const codigoLocal = await this.aplicarCodigoDelLocal({
      codigo: payload.codigoDescuento,
      restaurant,
      comida: discountedSubtotal,
      envio: deliveryFee,
      esMesa: Boolean(payload.mesa_id),
      items: orderProducts,
      desdeVitrina: deLaApp,
    })
    // El de envio gratis descuenta el envio; los demas, la comida.
    const codigoEnEnvio = codigoLocal.enEnvio ? codigoLocal.pesos : 0
    const comidaTrasElCodigo = Math.max(0, discountedSubtotal - (codigoLocal.pesos - codigoEnEnvio))

    // Los puntos de Capta Delivery. Lo que el cliente pidio usar se valida
    // ACA de nuevo contra su saldo real: el navegador solo propone.
    // El cupon de Capta (lo crea el admin y lo paga Capta). Se valida ACA otra
    // vez: el navegador solo propone. Va antes de los puntos, que se calculan
    // sobre lo que queda por pagar.
    const cuponCapta = await this.aplicarCuponDeCapta({
      // Un descuento por pedido: con el codigo del local puesto, el cupon de Capta no se suma.
      codigo: codigoLocal.pesos > 0 ? undefined : payload.cuponCapta,
      restaurant,
      comida: comidaTrasElCodigo,
      envio: deliveryFee,
      // Lo que lleva el pedido: el cupon de "producto gratis" necesita ver el producto.
      items: orderProducts,
      telefono: payload.customer?.phone,
      sesionCapta: payload.sesionCapta,
      desdeVitrina: payload.desdeVitrina === true,
    })
    const cuponEnEnvio = cuponCapta.tipo === 'envio_gratis' ? cuponCapta.pesos : 0
    const cuponEnComida = cuponCapta.pesos - cuponEnEnvio

    const canjeCapta = await this.canjearPuntosDeCapta({
      telefono: payload.customer?.phone,
      pesosPedidos: payload.puntosCapta,
      comida: Math.max(0, comidaTrasElCodigo - cuponEnComida),
      envio: Math.max(0, deliveryFee - cuponEnEnvio - codigoEnEnvio),
      desdeVitrina: payload.desdeVitrina === true,
      // Para los puntos de regalo: en que local y sobre que productos.
      restaurant,
      items: orderProducts,
    })
    // Quien pone la plata de cada regalo. Lo de Capta sale de su comision (el local cobra lo mismo);
    // lo del local es un descuento suyo, como sus codigos.
    const cuponDeCapta = cuponCapta.paga === 'local' ? 0 : cuponCapta.pesos
    const cuponDelLocal = cuponCapta.pesos - cuponDeCapta
    const regaloDelLocal = cuponDelLocal + (canjeCapta.pesosLocal || 0)

    const total = Math.max(
      0,
      discountedSubtotal + deliveryFee + surchargeAmount - codigoLocal.pesos - canjeCapta.pesos - cuponCapta.pesos,
    )

    const comisionCaptaOfertas = payload.desdeVitrina === true
      ? comisionDeOfertas(orderProducts, slidersDelPedido, Math.max(0, total - deliveryFee))
      : null
    const puntosCaptaOfertas = payload.desdeVitrina === true
      ? puntosDeOfertas(orderProducts, slidersDelPedido)
      : null

    let resolvedTableId = null;
    let resolvedTableName = null;
    if (payload.mesa_id) {
      const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.mesa_id);
      if (isUUID) {
        resolvedTableId = payload.mesa_id;
      } else {
        try {
          const decodedName = decodeURIComponent(payload.mesa_id).toLowerCase().trim();
          const tablesResponse = await this.request(
            `/mesas?restaurant_id=eq.${restaurant.id}&select=id,name`,
            { method: 'GET' }
          );
          const matchedTable = (tablesResponse || []).find(t =>
            t.name?.toLowerCase().trim() === decodedName ||
            t.name?.toLowerCase().trim() === `mesa ${decodedName}` ||
            t.name?.toLowerCase().trim() === `mesa${decodedName}`
          );
          if (matchedTable) {
            resolvedTableId = matchedTable.id;
            resolvedTableName = matchedTable.name;
          } else {
            // No encontramos la mesa por UUID - guardamos al menos el nombre del param
            resolvedTableName = `Mesa ${decodeURIComponent(payload.mesa_id)}`;
          }
        } catch(e) {
          console.error('Error resolving table:', e);
          resolvedTableName = `Mesa ${payload.mesa_id}`;
        }
      }
    }

    // Telefono de PRUEBA (Ajustes > Agente > "Telefonos de prueba" del
    // dashboard, horarios._settings.agentTestPhones): el pedido se marca
    // transcription.test=true igual que los del agente de WhatsApp, asi NO
    // imprime comanda, NO cuenta en caja y NO se auto-factura. Sin esto una
    // prueba por el menu digital imprimio comandas reales en la cocina.
    // Match por ultimos 10 digitos (misma convencion que el agente).
    const esTelefonoPrueba = (() => {
      const lista = restaurant.horarios?._settings?.agentTestPhones
      const arr = Array.isArray(lista) ? lista : []
      const digits = String(customer.phone || '').replace(/\D/g, '')
      const cola = digits.slice(-10)
      if (!cola) return false
      return arr.some((t) => {
        const td = String(t || '').replace(/\D/g, '')
        return td.length >= 6 && (td.slice(-10) === cola || td === digits)
      })
    })()

    // Con Mercado Pago (link o tarjeta en el menu) el pedido ESPERA EL PAGO: se
    // crea invisible para el local y pasa a "nuevo" recien cuando el pago se
    // aprueba (dashboard: lib/server/pedidoPagado.ts). Antes nacia "nuevo" y se
    // imprimia y avisaba aunque el cliente no pagara nunca. Las mesas no pagan
    // por aca: siguen como siempre.
    const esperaPagoMercadoPago = payload.paymentMethod === 'mercado_pago' && !payload.mesa_id
    const esperaPago = esperaPagoMercadoPago || transferenciaManual

    // EL LOCAL ACEPTA ANTES DE PREPARAR (dashboard > Ajustes > "Aceptar los
    // pedidos del menu digital"). El pedido nace "por_aceptar": suena en el
    // panel pero no se imprime ni va a cocina. Al aceptarlo, el local pone la
    // demora y el dashboard le manda al cliente ESTA confirmacion con la demora
    // adentro (dashboard: lib/pedidosPorAceptar.ts). Quedan afuera los que
    // esperan el pago de Mercado Pago (ya reciben su confirmacion con el link),
    // las mesas y los programados.
    const requiereAceptacion =
      restaurant.horarios?._settings?.aceptarPedidosMenu === true && !esperaPago && !payload.mesa_id && !programado

    // Donde marco el cliente la entrega en el mapa del menu o, si no lo marco,
    // el punto de la direccion que confirmo de la lista. Va a las columnas del
    // pedido: con eso el repartidor de Capta llega a la puerta sin volver a
    // buscar la direccion escrita (que en Chivilcoy muchas veces no se
    // encuentra: "Calle 88 n 275 derecha").
    const puntoDelCliente = (valor) => {
      if (!valor || typeof valor !== 'object' || valor.lat === null || valor.lat === undefined || valor.lat === '') return null
      const lat = Number(valor.lat)
      const lng = Number(valor.lng)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
      if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null
      return { lat, lng }
    }
    const ubicacionCliente =
      payload.deliveryType === 'delivery' && !payload.mesa_id
        ? (esElCentroPorDefecto(payload.ubicacion) ? null : puntoDelCliente(payload.ubicacion)) ??
          // Un punto "aproximado" es el centro del pueblo que devolvio el mapa
          // cuando no encontro la calle: no es donde vive el cliente.
          (deliveryQuote?.aproximada ? null : puntoDelCliente(deliveryQuote?.coordinates))
        : null
    const precisionCliente = Number(payload.ubicacion?.precision)

    // El codigo se TOMA justo antes de crear el pedido, en un solo paso contra la base: si dos
    // pedidos llegan a la vez con el mismo codigo, uno solo lo consigue. Si despues el pedido no se
    // llega a crear, se suelta.
    const codigoTomado = await this.tomarCodigoDelLocal(codigoLocal)

    const [pedido] = await this.request('/pedidos', {
      method: 'POST',
      headers: {
        Prefer: 'return=representation',
      },
      body: JSON.stringify([
        {
          restaurant_id: restaurant.id,
          cliente_id: customer.id,
          conversacion_id: conversation.id,
          status: esperaPago ? 'pendiente_pago' : requiereAceptacion ? 'por_aceptar' : 'new',
          delivery_type: payload.deliveryType,
          payment_method: payload.paymentMethod,
          address: payload.customer.address || null,
          delivery_lat: ubicacionCliente?.lat ?? null,
          delivery_lng: ubicacionCliente?.lng ?? null,
          subtotal,
          delivery_fee: deliveryFee,
          ...(envioDelLocal > 0 ? { envio_a_cargo_local: envioDelLocal } : {}),
          // Entro desde la app de Capta Delivery: es lo que decide si el
          // pedido suma puntos (lib/server/puntosCapta.ts del dashboard).
          desde_vitrina: deLaApp,
          ...(transferenciaManual ? { payment_verification_status: 'pending', payment_expected_amount: total } : {}),
          // Lo que se descontó con puntos de Capta. Va aparte de
          // discount_amount, que es el descuento del LOCAL.
          // TODO lo que puso Capta (puntos + cupon): de ahi sale la comision
          // del envio (dashboard: solicitarEnvio). El detalle va aparte.
          descuento_puntos_capta: (canjeCapta.pesosCapta || 0) + cuponDeCapta,
          cupon_codigo: cuponCapta.pesos > 0 ? cuponCapta.codigo : null,
          descuento_cupon_capta: cuponDeCapta,
          // El descuento del LOCAL: canje de sus puntos + codigo de campaña + regalos de Capta que paga el.
          discount_amount: discountAmount + codigoLocal.pesos + regaloDelLocal,
          discount_percent: redemptionPreview?.discountPercent ?? (codigoLocal.pesos > 0 ? codigoLocal.porcentaje : null),
          discount_label:
            [
              redemptionPreview?.discountLabel,
              codigoLocal.pesos > 0 ? codigoLocal.etiqueta : null,
              cuponDelLocal > 0 ? `Cupón ${cuponCapta.codigo}` : null,
              canjeCapta.pesosLocal > 0 ? 'Puntos de regalo' : null,
            ].filter(Boolean).join(' + ') || null,
          discount_source: codigoLocal.pesos > 0 ? 'codigo' : regaloDelLocal > 0 ? 'regalo_capta' : discountAmount > 0 ? 'loyalty' : null,
          total,
          // El programado va primero y en mayusculas: es lo que la cocina
          // tiene que leer en la comanda.
          notes: resolvedTableName
            ? `Pedido de ${resolvedTableName}`
            : [
                programado ? `PROGRAMADO PARA ${programado.texto.toUpperCase()}` : null,
                // Zona dudosa (dos zonas posibles): se cobra la mas cara, pero el aviso
                // ya NO va a las notas: ni el local ni el repartidor lo tienen que leer.
                payload.notes || null,
              ]
                .filter(Boolean)
                .join(' · ') || null,
          // Programado: entra al local en su hora (el panel no muestra, no
          // suena ni imprime un created_at futuro hasta que llega).
          ...(programado ? { created_at: programado.creadoEn } : {}),
          customer_name: esTelefonoPrueba
            ? `PRUEBA - ${customer.name || payload.customer.name || 'Cliente'}`
            : (customer.name || payload.customer.name || null),
          // El relleno de "sin celular" no es un telefono: en el pedido queda vacio.
          customer_phone: this.hasRealCustomerPhone(customer.phone) ? customer.phone : null,
          source: payload.mesa_id ? 'qr_mesa' : 'menu_digital',
          table_id: resolvedTableId,
          transcription: {
            ...(deLaApp ? { limitesLanzamiento: { version: 1 } } : {}),
            ...(transferenciaManual ? { transferenciaManualCapta: {
              version: 1, avisadaAt: null, datos: datosDeTransferencia(restaurant),
              puntosLocalPendientes: calculateEarnedPoints(discountedSubtotal, loyaltySettings),
            } } : {}),
            ...(comisionCaptaOfertas ? { comisionCaptaOfertas } : {}),
            ...(puntosCaptaOfertas ? { puntosCaptaOfertas } : {}),
            ...(esTelefonoPrueba ? { test: true } : {}),
            // scheduledFor (el dia) es lo que el panel ya marca "Programado";
            // programadoPara agrega la hora.
            ...(programado
              ? {
                  programadoPara: programado.programadoPara,
                  scheduledFor: new Date(Date.parse(programado.programadoPara) - 3 * 3600 * 1000).toISOString().slice(0, 10),
                }
              : {}),
            channel: payload.mesa_id ? 'qr_mesa' : 'menu_digital',
            mesa_name: resolvedTableName || null,
            customer: payload.customer,
            items: orderProducts,
            redemptions: redemptionPreview?.allRedemptions ?? redemptionPreview?.lineItems ?? [],
            ...(codigoLocal.pesos > 0
              ? { codigoDescuento: { codigo: codigoLocal.codigo, porcentaje: codigoLocal.porcentaje, pesos: codigoLocal.pesos } }
              : {}),
            deliveryQuote,
            ...(ubicacionCliente
              ? {
                  ubicacionCliente: {
                    ...ubicacionCliente,
                    precision:
                      payload.ubicacion?.precision !== null &&
                      payload.ubicacion?.precision !== undefined &&
                      Number.isFinite(precisionCliente)
                        ? Math.round(precisionCliente)
                        : null,
                    fuente: payload.ubicacion
                      ? payload.ubicacion.fuente === 'gps' ? 'gps' : 'mapa'
                      : 'direccion',
                  },
                }
              : {}),
            ...(surchargeAmount > 0
              ? { surcharge: { percent: surchargePercent, amount: surchargeAmount, method: payload.paymentMethod } }
              : {}),
          },
        },
      ]),
    }).catch(async (error) => {
      await this.soltarCodigoDelLocal(codigoTomado)
      throw error
    })

    const orderItems = [
      ...orderProducts.map((item) => ({
        pedido_id: pedido.id,
        product_id: item.productId || null,
        name: item.name,
        price: item.unitPrice,
        quantity: item.quantity,
        notes: item.notes || null,
      })),
      ...(redemptionPreview?.lineItems ?? []).map((item) => ({
        pedido_id: pedido.id,
        product_id: item.productId || null,
        name: item.name,
        price: 0,
        quantity: item.quantity,
        notes: item.notes || null,
      })),
    ]

    try {
      await this.request('/items_pedido', {
        method: 'POST',
        headers: {
          Prefer: 'return=representation',
        },
        body: JSON.stringify(orderItems),
      })
    } catch (error) {
      await this.request(`/pedidos?id=eq.${pedido.id}`, {
        method: 'DELETE',
        headers: {
          Prefer: 'return=minimal',
        },
      }).catch(() => null)
      await this.soltarCodigoDelLocal(codigoTomado)
      throw error
    }

    // El codigo queda atado a este pedido (si el pedido se cancela, vuelve a valer).
    await this.anotarPedidoDelCodigo(codigoTomado, pedido)

    // Recien aca se le descuentan los puntos: el pedido ya existe con sus
    // items. Si algo hubiera fallado antes, el cliente no perdio nada.
    if (canjeCapta.pesos > 0) {
      await this.anotarCanjeDePuntos({ pedido, canje: canjeCapta })
    }
    // El uso del cupon se anota SIEMPRE que haya cupon. Estaba adentro del "si uso puntos": un cupon
    // usado sin puntos no quedaba anotado y se podia repetir sin limite.
    await this.anotarUsoDeCupon({ pedido, cupon: cuponCapta, telefono: payload.customer?.phone, restaurantId: restaurant.id })

    const mercadoPagoPreference = await this.createMercadoPagoPreferenceForOrder({
      pedido,
      paymentMethod: payload.paymentMethod,
      // Despues de pagar, el cliente vuelve al MENU (antes volvia al panel del
      // local). El dashboard valida que sea un dominio nuestro.
      returnUrl: payload.returnUrl,
    })

    // Sin link de pago el cliente no tiene como pagar: si el pedido quedara
    // esperando el pago se perderia en silencio. Entra como siempre y el local
    // coordina el cobro, que es lo que ya le dice la pantalla al cliente.
    if (esperaPagoMercadoPago && !mercadoPagoPreference?.paymentLink) {
      await this.request(`/pedidos?id=eq.${pedido.id}&status=eq.pendiente_pago`, {
        method: 'PATCH',
        headers: {
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({ status: 'new' }),
      }).catch(() => null)
      pedido.status = 'new'
    }

    const redemptionResult = await this.commitRewardRedemptions({
      preview: redemptionPreview,
      restaurant,
      customer,
      pedido,
    })

    const loyaltyEarn = transferenciaManual ? null : await this.applyLoyaltyEarn({
      restaurant,
      customer,
      pedido,
      subtotal: discountedSubtotal,
      loyaltySettings,
      existingAccount: redemptionResult?.account ?? redemptionPreview?.account ?? null,
      startingBalance:
        redemptionResult?.balanceAfter ??
        redemptionPreview?.balanceAfter ??
        redemptionPreview?.account?.pointsBalance ??
        null,
    })

    const shouldNotifyCustomer = !transferenciaManual && this.hasRealCustomerPhone(customer.phone)
    const confirmationMessage = shouldNotifyCustomer
      ? this.buildWhatsappConfirmation({
          orderNumber: pedido.order_number,
          restaurant,
          customer,
          items: orderProducts,
          redemptionItems: redemptionPreview?.lineItems ?? [],
          discountItems: redemptionPreview?.discountItems ?? [],
          total,
          surchargeAmount,
          surchargePercent,
          deliveryType: payload.deliveryType,
          paymentMethod: payload.paymentMethod,
          address: payload.customer.address,
          notes: payload.notes,
          loyalty: loyaltyEarn,
          paymentLink: mercadoPagoPreference?.paymentLink,
          programado: programado?.texto || null,
          mesa: resolvedTableName,
        })
      : ''

    // Por aceptar: la confirmacion NO sale ahora. Se guarda en el pedido y la
    // manda el dashboard cuando el local lo acepta, con la demora.
    const esperaAceptacion = pedido.status === 'por_aceptar'
    if (esperaAceptacion && confirmationMessage) {
      await this.request(`/pedidos?id=eq.${pedido.id}`, {
        method: 'PATCH',
        headers: {
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({
          transcription: { ...(pedido.transcription || {}), confirmacionPendiente: confirmationMessage },
        }),
      }).catch(() => null)
    }

    const whatsappMessage = shouldNotifyCustomer && !esperaAceptacion
      ? await this.createOutgoingWhatsappMessage(conversation.id, confirmationMessage)
      : null
    const whatsappDispatch = shouldNotifyCustomer && !esperaAceptacion
      ? await this.dispatchWhatsappWebhook({
          restaurant,
          customer,
          pedido,
          conversation,
          message: whatsappMessage,
          content: confirmationMessage,
          items: orderProducts,
          redemptionItems: redemptionPreview?.lineItems ?? [],
          discountItems: redemptionPreview?.discountItems ?? [],
          total,
          deliveryType: payload.deliveryType,
          paymentMethod: payload.paymentMethod,
          paymentLink: mercadoPagoPreference?.paymentLink,
        })
      : {
          status: 'skipped',
          reason: esperaAceptacion ? 'WAITING_FOR_RESTAURANT_ACCEPTANCE' : 'CUSTOMER_PHONE_NOT_PROVIDED',
        }
    await this.touchConversation(conversation.id)

    const customerWhatsapp = this.buildCustomerToBusinessWhatsapp({
      orderNumber: pedido.order_number,
      restaurant,
      customer,
      items: orderProducts,
      redemptionItems: redemptionPreview?.lineItems ?? [],
      discountItems: redemptionPreview?.discountItems ?? [],
      total,
      deliveryType: payload.deliveryType,
      paymentMethod: payload.paymentMethod,
      address: payload.customer.address,
      neighborhood: payload.customer.neighborhood,
      city: payload.customer.city,
      notes: payload.notes,
    })

    // Aviso del pedido al WhatsApp del dueno (locales sin computadora). El
    // dashboard decide si corresponde segun su configuracion; nunca puede
    // romper la creacion del pedido.
    // Si espera el pago, el dueño se entera cuando se aprueba (el dashboard lo
    // avisa al confirmar el pedido pagado).
    if (pedido.status !== 'pendiente_pago') {
      void this.notifyOwnerOnDashboard(restaurant.id, pedido.id)
    }

    // Embudo de conversion: de que visita (y canal) salio este pedido. Nunca rompe el pedido.
    await registrarPedidoEnEmbudo(this.config, {
      restaurantId: restaurant.id, pedidoId: pedido.id, atribucion: payload.atribucion, desdeVitrina: payload.desdeVitrina,
    })

    return {
      id: pedido.id,
      orderNumber: pedido.order_number,
      status: pedido.status,
      ...(!payload.mesa_id && (payload.abrirSeguimiento === true || payload.desdeVitrina === true)
        ? { trackingToken: pedido.tracking_token }
        : {}),
      total,
      // Para la confirmacion: "Programado para hoy a las 21:00".
      programado: programado ? { para: programado.programadoPara, texto: programado.texto } : null,
      customer: {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
      },
      loyalty: loyaltyEarn
        ? {
            enabled: true,
            pointsName: loyaltySettings.pointsName,
            pointsEarned: loyaltyEarn.pointsEarned,
            balance: loyaltyEarn.balance,
          }
        : {
            enabled: Boolean(loyaltySettings?.enabled),
            pointsName: loyaltySettings?.pointsName ?? 'puntos',
            pointsEarned: 0,
            balance:
              redemptionResult?.balanceAfter ??
              redemptionPreview?.balanceAfter ??
              redemptionPreview?.account?.pointsBalance ??
              0,
          },
      whatsapp: whatsappDispatch,
      customerWhatsapp,
      payment:
        payload.paymentMethod === 'mercado_pago'
          ? {
              provider: 'mercadopago',
              status: mercadoPagoPreference?.paymentLink ? 'pending' : 'failed',
              paymentLink: mercadoPagoPreference?.paymentLink ?? null,
              preferenceId: mercadoPagoPreference?.preferenceId ?? null,
              externalReference: mercadoPagoPreference?.externalReference ?? null,
              expiresAt: mercadoPagoPreference?.expiresAt ?? null,
              warning: mercadoPagoPreference?.warning ?? null,
              publicKey: mercadoPagoPreference?.publicKey ?? null,
            }
          : null,
      paymentLink: mercadoPagoPreference?.paymentLink ?? null,
      paymentPublicKey: mercadoPagoPreference?.publicKey ?? null,
      paymentWarning: mercadoPagoPreference?.warning ?? null,
    }
  }

  // Pide al dashboard que avise el pedido por WhatsApp al dueno. Se autentica
  // con la service key que este servicio ya tiene; si falla, el pedido igual
  // queda creado (el dashboard reintenta en su barrido).
  async notifyOwnerOnDashboard(restaurantId, orderId) {
    const baseUrl = String(this.config.dashboardUrl || '').replace(/\/+$/, '')
    const key = this.config.internalServiceKey
    if (!baseUrl || !key || !restaurantId || !orderId) return
    try {
      await fetch(`${baseUrl}/api/orders/notify-owner`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-order-secret': key },
        body: JSON.stringify({ restaurantId, orderId, kind: 'new' }),
      })
    } catch {
      // el aviso nunca rompe la creacion del pedido
    }
  }

  async fetchRestaurant(accountId) {
    const slug = slugify(accountId)
    // tiempo_entrega: el anticipo de los pedidos programados (shared/pedidoProgramado.js).
    const select = 'id,slug,name,phone,delivery_fee,city,horarios,plan_code,stock_strict_mode,tiempo_entrega,' +
      'transfer_payment_enabled,transfer_payment_alias,transfer_payment_cvu,' +
      'transfer_payment_holder,transfer_payment_bank,transfer_payment_instructions'
    const exactRows = await this.request(
      `/restaurants?slug=eq.${encodeURIComponent(slug)}&select=${select}&limit=1`,
    )

    if (exactRows[0]) {
      return exactRows[0]
    }

    const insensitiveRows = await this.request(
      `/restaurants?slug=ilike.${encodeURIComponent(slug)}&select=${select}&limit=1`,
    )

    return insensitiveRows[0] ?? null
  }

  async fetchLoyaltySettings(restaurantId) {
    try {
      const rows = await this.request(
        `/restaurant_loyalty_settings?restaurant_id=eq.${restaurantId}&select=*&limit=1`,
      )

      return mapLoyaltySettingsRow(rows[0] ?? null)
    } catch (error) {
      if (isMissingSupabaseRelationError(error, 'restaurant_loyalty_settings')) {
        return mapLoyaltySettingsRow(null)
      }

      throw error
    }
  }

  async upsertCustomer(restaurant, customer) {
    const rawPhone = String(customer.phone ?? '').trim()
    const normalizedPhone = rawPhone
      ? normalizePhone(rawPhone)
      // Sin celular (pedido de mesa): un relleno unico, para que cada pedido tenga su
      // ficha. CORTO: clientes.phone admite 30 caracteres y con el nombre del local y
      // la hora completa se pasaba ("value too long"): el pedido sin celular no entraba.
      : `menu-sin-telefono-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`

    const existingRows = await this.request(
      `/clientes?restaurant_id=eq.${restaurant.id}&phone=eq.${encodeURIComponent(normalizedPhone)}&select=*&limit=1`,
    )
    const existing = existingRows[0] ?? null
    const customerPayload = {
      restaurant_id: restaurant.id,
      name: customer.name || existing?.name || null,
      phone: normalizedPhone,
      address: customer.address || existing?.address || null,
      neighborhood: customer.neighborhood || existing?.neighborhood || null,
      city: customer.city || existing?.city || restaurant.city || null,
      last_order_at: new Date().toISOString(),
    }

    if (existing) {
      const [updated] = await this.request(`/clientes?id=eq.${existing.id}`, {
        method: 'PATCH',
        headers: {
          Prefer: 'return=representation',
        },
        body: JSON.stringify(customerPayload),
      })

      return updated
    }

    const [created] = await this.request('/clientes', {
      method: 'POST',
      headers: {
        Prefer: 'return=representation',
      },
      body: JSON.stringify([customerPayload]),
    })

    return created
  }

  async prepareRewardRedemptions({ restaurant, customer, redemptions, loyaltySettings, subtotal }) {
    if (!loyaltySettings.enabled || loyaltySettings.allowRedemption === false) {
      return null
    }

    if (!Array.isArray(redemptions) || redemptions.length === 0) {
      return null
    }

    const normalized = redemptions
      .map((redemption) => ({
        rewardId: redemption.rewardId || redemption.id || null,
        quantity: Math.max(1, parseInteger(redemption.quantity, 1)),
      }))
      .filter((redemption) => redemption.rewardId)

    if (!normalized.length) {
      return null
    }

    const rewards = await this.fetchRewardsByIds(restaurant.id, normalized.map((item) => item.rewardId))

    if (rewards.length !== normalized.length) {
      throw new Error('Uno o mas premios seleccionados ya no estan disponibles para canje.')
    }

    const account = await this.fetchLoyaltyAccountByPhone(restaurant.id, customer.phone)

    if (!account) {
      throw new Error('El número todavía no tiene puntos acumulados para canjear.')
    }

    const rewardsById = new Map(rewards.map((reward) => [reward.id, reward]))
    const selectedRewards = normalized.map((item) => ({
      ...item,
      reward: rewardsById.get(item.rewardId),
    })).map((item) => ({
      ...item,
      quantity: item.reward?.rewardType === 'discount' ? 1 : item.quantity,
    }))
    const hasDiscountOnly =
      selectedRewards.length > 0 &&
      selectedRewards.every((item) => item.reward.rewardType === 'discount') &&
      Number(subtotal || 0) <= 0

    if (hasDiscountOnly) {
      throw new Error('Agrega productos al pedido para poder usar un descuento.')
    }
    const totalPointsCost = selectedRewards.reduce(
      (sum, item) => sum + item.reward.pointsCost * item.quantity,
      0,
    )

    if (account.pointsBalance < totalPointsCost) {
      throw new Error('No alcanzan los puntos disponibles para completar el canje.')
    }

    const discountItems = selectedRewards
      .filter((item) => item.reward.rewardType === 'discount')
      .map((item) => {
        const amount = this.calculateRewardDiscountAmount(item.reward, subtotal)
        return {
          rewardId: item.reward.id,
          productId: null,
          quantity: 1,
          name: item.reward.title,
          notes: `Canje por ${item.reward.pointsCost} ${loyaltySettings.pointsName}`,
          discountType: item.reward.discountType,
          discountValue: item.reward.discountValue,
          discountMaxAmount: item.reward.discountMaxAmount,
          discountAmount: amount,
        }
      })
    const discountAmount = Math.min(
      Number(subtotal || 0),
      discountItems.reduce((sum, item) => sum + item.discountAmount, 0),
    )
    const discountPercent =
      discountItems.length === 1 && discountItems[0].discountType === 'percent'
        ? Math.round(Number(discountItems[0].discountValue || 0))
        : null
    const discountLabel =
      discountItems.length > 0 ? discountItems.map((item) => item.name).join(' + ') : null
    const productLineItems = selectedRewards
      .filter((item) => item.reward.rewardType !== 'discount')
      .map((item) => ({
        rewardId: item.reward.id,
        productId: item.reward.productId,
        quantity: item.quantity,
        name: item.reward.title,
        notes: `Canje por ${item.reward.pointsCost * item.quantity} ${loyaltySettings.pointsName}`,
      }))

    return {
      account,
      selectedRewards,
      totalPointsCost,
      balanceAfter: account.pointsBalance - totalPointsCost,
      lineItems: productLineItems,
      discountItems,
      discountAmount,
      discountPercent,
      discountLabel,
      allRedemptions: [...productLineItems, ...discountItems],
    }
  }

  async validateStockForOrder(restaurant, orderProducts) {
    try {
      const result = await this.rpc('validate_order_stock', {
        p_restaurant_id: restaurant.id,
        p_items: orderProducts.map((item) => ({
          productId: item.productId || null,
          name: item.name,
          quantity: Number(item.quantity || 0),
        })),
      })

      if (result && result.ok === false) {
        const error = new Error(result.message || 'No hay stock suficiente para completar el pedido.')
        error.code = 'OUT_OF_STOCK'
        error.statusCode = 409
        error.stock = result
        throw error
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (
        message.includes('validate_order_stock') ||
        message.includes('PGRST') ||
        message.includes('42P01') ||
        message.includes('42883')
      ) {
        return
      }

      throw error
    }
  }

  calculateRewardDiscountAmount(reward, subtotal) {
    const base = Math.max(0, Number(subtotal || 0))
    const value = Math.max(0, Number(reward.discountValue || 0))
    const maxAmount = Number(reward.discountMaxAmount || 0)
    let amount = reward.discountType === 'fixed'
      ? value
      : Math.round((base * value) / 100)

    if (maxAmount > 0) {
      amount = Math.min(amount, maxAmount)
    }

    return Math.min(base, Math.max(0, amount))
  }

  async commitRewardRedemptions({ preview, restaurant, customer, pedido }) {
    if (!preview) {
      return null
    }

    let runningBalance = preview.account.pointsBalance

    for (const item of preview.selectedRewards) {
      runningBalance -= item.reward.pointsCost * item.quantity

      await this.request('/customer_loyalty_transactions', {
        method: 'POST',
        headers: {
          Prefer: 'return=representation',
        },
        body: JSON.stringify([
          {
            account_id: preview.account.id,
            restaurant_id: restaurant.id,
            cliente_id: customer.id,
            pedido_id: pedido.id,
            reward_id: item.reward.id,
            kind: 'redeem',
            points_delta: -(item.reward.pointsCost * item.quantity),
            balance_after: runningBalance,
            description: `Canje de ${item.reward.title}`,
            metadata: {
              quantity: item.quantity,
              points_cost_per_unit: item.reward.pointsCost,
              reward_type: item.reward.rewardType,
              discount_type: item.reward.discountType,
              discount_value: item.reward.discountValue,
              discount_amount: item.reward.rewardType === 'discount'
                ? this.calculateRewardDiscountAmount(item.reward, pedido.subtotal)
                : 0,
              source: 'menu_digital',
            },
          },
        ]),
      })
    }

    const [updatedAccount] = await this.request(`/customer_loyalty_accounts?id=eq.${preview.account.id}`, {
      method: 'PATCH',
      headers: {
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        points_balance: preview.balanceAfter,
        total_points_redeemed: preview.account.totalPointsRedeemed + preview.totalPointsCost,
        last_order_id: pedido.id,
        last_activity_at: new Date().toISOString(),
      }),
    })

    return {
      account: this.mapLoyaltyAccountRow(updatedAccount),
      balanceAfter: preview.balanceAfter,
      redeemedPoints: preview.totalPointsCost,
    }
  }

  async applyLoyaltyEarn({
    restaurant,
    customer,
    pedido,
    subtotal,
    loyaltySettings,
    existingAccount,
    startingBalance,
  }) {
    if (!loyaltySettings.enabled || !this.hasRealCustomerPhone(customer.phone)) {
      return null
    }

    const pointsEarned = calculateEarnedPoints(subtotal, loyaltySettings)
    const account =
      existingAccount ?? (await this.ensureLoyaltyAccount(restaurant.id, customer))
    const baseBalance =
      typeof startingBalance === 'number' ? startingBalance : account.pointsBalance
    const nextBalance = baseBalance + pointsEarned

    const [updatedAccount] = await this.request(`/customer_loyalty_accounts?id=eq.${account.id}`, {
      method: 'PATCH',
      headers: {
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        cliente_id: customer.id,
        customer_name: customer.name || account.customerName || null,
        last_order_id: pedido.id,
        last_activity_at: new Date().toISOString(),
        points_balance: nextBalance,
        total_points_earned: account.totalPointsEarned + pointsEarned,
      }),
    })

    if (pointsEarned > 0) {
      await this.request('/customer_loyalty_transactions', {
        method: 'POST',
        headers: {
          Prefer: 'return=representation',
        },
        body: JSON.stringify([
          {
            account_id: account.id,
            restaurant_id: restaurant.id,
            cliente_id: customer.id,
            pedido_id: pedido.id,
            kind: 'earn',
            points_delta: pointsEarned,
            balance_after: nextBalance,
            description: `Compra menu digital #${pedido.order_number}`,
            metadata: {
              subtotal,
              source: 'menu_digital',
            },
          },
        ]),
      })
    }

    return {
      accountId: account.id,
      pointsEarned,
      balance: nextBalance,
      account: this.mapLoyaltyAccountRow(updatedAccount),
    }
  }

  async fetchRewardsByIds(restaurantId, rewardIds) {
    try {
      const rows = await this.request(
        `/restaurant_loyalty_rewards?restaurant_id=eq.${restaurantId}&id=in.(${rewardIds.join(',')})&is_active=eq.true&select=*`,
      )

      const productIds = rows.map((row) => row.product_id).filter(Boolean)
      const productMap = productIds.length
        ? await this.fetchProductsMapByIds(productIds)
        : new Map()

      return rows.map((row) => ({
        id: row.id,
        productId: row.product_id ?? null,
        rewardType: row.reward_type === 'discount' ? 'discount' : 'product',
        title: row.title || productMap.get(row.product_id)?.name || 'Canje',
        pointsCost: parseInteger(row.points_cost, 0),
        discountType: row.discount_type === 'fixed' ? 'fixed' : row.discount_type === 'percent' ? 'percent' : null,
        discountValue: row.discount_value == null ? null : Number(row.discount_value),
        discountMaxAmount: row.discount_max_amount == null ? null : Number(row.discount_max_amount),
      }))
    } catch (error) {
      if (isMissingSupabaseRelationError(error, 'restaurant_loyalty_rewards')) {
        throw new Error('El programa de puntos todavía no está configurado para este local.', {
          cause: error,
        })
      }

      throw error
    }
  }

  async transferenciaRequiereConfirmacion(deLaApp, metodo, mesaId, restaurantId) {
    if (!deLaApp || metodo !== 'transferencia' || mesaId) return false
    // Sin lecturas fiables no se elige un flujo distinto a ciegas: el pedido no se crea.
    const [vinculos, manual] = await Promise.all([
      this.request(`/mp_vinculos?restaurant_id=eq.${restaurantId}&estado=eq.vinculado&select=estado&limit=1`),
      this.request(`/restaurant_payment_integrations?restaurant_id=eq.${restaurantId}&provider=eq.mercadopago&enabled=eq.true&select=access_token&limit=1`),
    ])
    return !(vinculos?.length || manual?.some((m) => String(m.access_token || '').trim()))
  }

  async validarExclusivosDelPedido(restaurantId, items, deLaApp, sliders) {
    const ids = [...new Set((items || []).map((p) => String(p.productId || '')).filter((id) => UUID_PRODUCTO.test(id)))]
    if (!ids.length) return
    const productos = await this.request(`/products?id=in.(${ids.join(',')})&capta_launch_exclusive=eq.true&select=id,restaurant_id`)
    const activos = idsDePromosLanzamiento(sliders)
    if (productos.some((p) => !deLaApp || String(p.restaurant_id) !== String(restaurantId) || !activos.has(String(p.id)))) {
      const error = new Error('Este producto solo está disponible en las ofertas de lanzamiento de Capta.')
      error.code = 'CAPTA_EXCLUSIVE_PRODUCT'
      error.statusCode = 409
      throw error
    }
  }

  // Promos "solo efectivo" (lo dice la descripcion del producto, que es lo que
  // carga el local). El menu ya no ofrece otra forma de pago con una de estas
  // en el carrito, pero el pedido puede llegar desde una pantalla vieja: se
  // frena aca, antes de crear nada. En Troka se pago una con Mercado Pago.
  async validateCashOnlyItems(orderProducts, payload) {
    if (payload.mesa_id || !payload.paymentMethod || payload.paymentMethod === 'cash') return

    const soloEfectivo = /solo\s+(en\s+)?efectivo/i
    const porNota = orderProducts.filter((item) => soloEfectivo.test(String(item?.notes || '')))

    const ids = [
      ...new Set(
        orderProducts
          .map((item) => String(item?.productId || ''))
          .filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
      ),
    ]
    let porProducto = []
    if (ids.length) {
      const rows = await this.request(`/products?id=in.(${ids.join(',')})&select=id,name,description`)
      const marcados = new Set(
        (rows || [])
          .filter((row) => soloEfectivo.test(String(row.description || '')) || soloEfectivo.test(String(row.name || '')))
          .map((row) => row.id),
      )
      porProducto = orderProducts.filter((item) => marcados.has(item?.productId))
    }

    const nombres = [...new Set([...porNota, ...porProducto].map((item) => item?.name).filter(Boolean))]
    if (!nombres.length) return

    const error = new Error(
      `${nombres.join(', ')} ${nombres.length > 1 ? 'se pagan' : 'se paga'} solo en efectivo. Elegí pagar en efectivo para hacer el pedido.`,
    )
    error.code = 'CASH_ONLY_ITEMS'
    error.statusCode = 422
    throw error
  }

  // El menu del dia fuera de su horario (Babson: menu diario nocturno, que no
  // se pide al mediodia). El menu ya no deja agregarlo; esto frena el pedido de
  // una pestaña abierta desde antes o uno armado a mano. Sin horario cargado no
  // hace nada, ni siquiera consulta la base.
  async validateDailyMenuHorario(restaurant, orderProducts) {
    const horario = leerHorarioMenuDelDia(restaurant?.horarios)
    if (!horario || menuDelDiaDisponible(horario)) return
    if (!orderProducts.length) return

    let items
    try {
      const data = await this.rpc('get_restaurant_daily_menu_context', {
        p_restaurant_id: restaurant.id,
        p_service_date: new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format(new Date()),
      })
      items = Array.isArray(data?.items) ? data.items : []
    } catch {
      // Sin poder leer el menu del dia no se sabe que es del menu del dia: no
      // se frena un pedido comun por un problema de lectura.
      return
    }
    if (!items.length) return

    const normalizar = (t) => String(t || '').trim().toLowerCase()
    const ids = new Set(items.map((i) => String(i?.product_id || '')).filter(Boolean))
    const nombres = new Set(items.map((i) => normalizar(i?.name)).filter(Boolean))
    const delMenuDelDia = orderProducts.filter((p) =>
      (p?.productId && ids.has(String(p.productId))) || nombres.has(normalizar(p?.name)),
    )
    if (!delMenuDelDia.length) return

    const error = new Error(
      `El menú del día se pide ${textoHorarioMenuDelDia(horario)}. Sacá ${delMenuDelDia.map((p) => p.name).join(', ')} del carrito para hacer el pedido.`,
    )
    error.code = 'DAILY_MENU_OUT_OF_HOURS'
    error.statusCode = 422
    throw error
  }

  // Productos que solo se venden algunos dias ("De lunes a jueves" en la
  // descripcion). El menu ya no los muestra fuera de dia; esto frena el pedido
  // de una pestaña que quedo abierta desde el jueves o uno armado a mano.
  async validateDayRestrictedItems(orderProducts) {
    const ids = [
      ...new Set(
        orderProducts
          .map((item) => String(item?.productId || ''))
          .filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
      ),
    ]
    if (!ids.length) return
    const rows = await this.request(`/products?id=in.(${ids.join(',')})&select=id,name,description`)
    const hoy = diaDeHoyEnArgentina()
    const fuera = (rows || [])
      .map((row) => ({ row, dias: diasDelTexto(`${row.name || ''} ${row.description || ''}`) }))
      .filter(({ dias }) => dias && !dias.has(hoy))
    if (!fuera.length) return

    const detalle = fuera.map(({ row, dias }) => `${row.name} es solo ${describirDias(dias)}`).join('. ')
    const error = new Error(`${detalle}. Sacalo del carrito para hacer el pedido.`)
    error.code = 'ITEM_NOT_AVAILABLE_TODAY'
    error.statusCode = 422
    throw error
  }

  // Promos con dias y horario propios (Menu > Promociones del panel). El menu ya
  // las esconde fuera de su momento; esto frena la pestaña que quedo abierta o
  // el pedido armado a mano.
  async validatePromoSchedule(restaurantId, orderProducts) {
    const ids = new Set(
      orderProducts.map((item) => String(item?.productId || '')).filter(Boolean),
    )
    if (!ids.size || !restaurantId) return
    let promos
    try {
      const rows = await this.request(
        `/restaurant_menu_presentations?restaurant_id=eq.${restaurantId}&select=theme_overrides&limit=1`,
      )
      promos = normalizarPromociones(rows?.[0]?.theme_overrides?.promociones)
    } catch {
      // Sin poder leer la configuracion no se frena un pedido comun.
      return
    }
    const fuera = promos.filter((promo) => ids.has(promo.productoId) && !promoVigente(promo))
    if (!fuera.length) return

    const nombres = new Map(
      orderProducts.map((item) => [String(item?.productId || ''), item?.name]).filter(([id]) => id),
    )
    const detalle = fuera
      .map((promo) => `${nombres.get(promo.productoId) || 'La promo'} se vende ${describirVigencia(promo)}`)
      .join('. ')
    const error = new Error(`${detalle}. Sacala del carrito para hacer el pedido.`)
    error.code = 'PROMO_OUT_OF_SCHEDULE'
    error.statusCode = 422
    throw error
  }

  async fetchProductsMapByIds(productIds) {
    const rows = await this.request(
      `/products?id=in.(${productIds.join(',')})&select=id,name`,
    )

    return new Map(rows.map((row) => [row.id, row]))
  }

  async ensureLoyaltyAccount(restaurantId, customer) {
    const existing = await this.fetchLoyaltyAccountByPhone(restaurantId, customer.phone)

    if (existing) {
      return existing
    }

    const [created] = await this.request('/customer_loyalty_accounts', {
      method: 'POST',
      headers: {
        Prefer: 'return=representation',
      },
      body: JSON.stringify([
        {
          restaurant_id: restaurantId,
          cliente_id: customer.id,
          phone: customer.phone,
          customer_name: customer.name || null,
        },
      ]),
    })

    return this.mapLoyaltyAccountRow(created)
  }

  async fetchLoyaltyAccountByPhone(restaurantId, phone) {
    try {
      const rows = await this.request(
        `/customer_loyalty_accounts?restaurant_id=eq.${restaurantId}&phone=eq.${encodeURIComponent(phone)}&select=*&limit=1`,
      )

      return this.mapLoyaltyAccountRow(rows[0] ?? null)
    } catch (error) {
      if (isMissingSupabaseRelationError(error, 'customer_loyalty_accounts')) {
        return null
      }

      throw error
    }
  }

  mapLoyaltyAccountRow(row) {
    if (!row) {
      return null
    }

    return {
      id: row.id,
      customerId: row.cliente_id ?? null,
      customerName: row.customer_name ?? null,
      pointsBalance: parseInteger(row.points_balance, 0),
      totalPointsEarned: parseInteger(row.total_points_earned, 0),
      totalPointsRedeemed: parseInteger(row.total_points_redeemed, 0),
    }
  }

  buildWhatsappConfirmation({
    orderNumber,
    restaurant,
    customer,
    items,
    redemptionItems,
    discountItems,
    total,
    surchargeAmount,
    surchargePercent,
    deliveryType,
    paymentMethod,
    address,
    notes,
    loyalty,
    paymentLink,
    programado = null,
    mesa = null,
  }) {
    const isMenuOnlyPlan = restaurant.plan_code === 'menu'
    const lines = items.map((item) => {
      const itemTotal = Number(item.unitPrice ?? 0) * Number(item.quantity ?? 0)
      const noteText = item.notes ? ` (${item.notes})` : ''
      return `- ${item.quantity} x ${item.name}${noteText}: $${this.formatMoney(itemTotal)}`
    })
    const rewardLines = redemptionItems.map((item) => `- ${item.quantity} x ${item.name} (canje)`)
    const discountLines = (discountItems ?? []).map(
      (item) => `- ${item.name}: -$${this.formatMoney(item.discountAmount)}`,
    )

    const deliveryLine =
      deliveryType === 'mesa'
        ? 'Pedido desde la mesa'
        : deliveryType === 'delivery'
          ? `Entrega: Delivery${address ? ` a ${address}` : ''}`
          : 'Entrega: Retiro en local'

    const paymentLabel = this.getPaymentLabel(paymentMethod)

    // EN LA MESA el mensaje es otro: no hay entrega, ni forma de pago elegida,
    // ni "te avisamos cuando avance". Salia el mismo texto que para un delivery.
    if (deliveryType === 'mesa') {
      const nombreMesa = String(mesa || '').trim()
      const adonde = nombreMesa ? (/^mesa(\s|\d|$)/i.test(nombreMesa) ? `la ${nombreMesa}` : nombreMesa) : 'tu mesa'
      return [
        `Hola ${customer.name || ''}`.trim() + `, recibimos tu pedido #${orderNumber} en ${restaurant.name}.`,
        nombreMesa ? `Mesa: ${nombreMesa.replace(/^mesa\s*/i, '') || nombreMesa}` : null,
        'Detalle:',
        ...lines,
        rewardLines.length ? 'Canjes:' : null,
        ...rewardLines,
        discountLines.length ? 'Descuentos:' : null,
        ...discountLines,
        notes ? `Notas: ${notes}` : null,
        `Total: $${this.formatMoney(total)}`,
        loyalty?.pointsEarned
          ? `Ganaste ${loyalty.pointsEarned} ${loyalty.pointsEarned === 1 ? 'punto' : 'puntos'}.`
          : null,
        typeof loyalty?.balance === 'number' ? `Saldo actual: ${loyalty.balance} puntos.` : null,
        `Ya lo estamos preparando y te lo llevamos a ${adonde}. La cuenta la pagás al final.`,
      ]
        .filter(Boolean)
        .join('\n')
    }

    return [
      `Hola ${customer.name || 'cliente'}, recibimos tu pedido #${orderNumber} en ${restaurant.name}.`,
      programado ? `Lo programaste para ${programado}: el local lo empieza a preparar a tiempo.` : null,
      '',
      'Detalle:',
      ...lines,
      rewardLines.length ? '' : null,
      rewardLines.length ? 'Canjes:' : null,
      ...rewardLines,
      discountLines.length ? '' : null,
      discountLines.length ? 'Descuentos:' : null,
      ...discountLines,
      '',
      deliveryLine,
      paymentLabel ? `Pago: ${paymentLabel}` : null,
      surchargeAmount > 0 ? `Recargo ${paymentLabel} (${surchargePercent}%): $${this.formatMoney(surchargeAmount)}` : null,
      paymentLink ? `Link de pago: ${paymentLink}` : null,
      notes ? `Notas: ${notes}` : null,
      `Total: $${this.formatMoney(total)}`,
      loyalty?.pointsEarned
        ? `Ganaste ${loyalty.pointsEarned} ${loyalty.pointsEarned === 1 ? 'punto' : 'puntos'}.`
        : null,
      typeof loyalty?.balance === 'number' ? `Saldo actual: ${loyalty.balance} puntos.` : null,
      isMenuOnlyPlan ? null : '',
      isMenuOnlyPlan ? null : 'Te avisamos por este medio cuando avance.',
    ]
      .filter(Boolean)
      .join('\n')
  }

  buildCustomerToBusinessWhatsapp({
    orderNumber,
    restaurant,
  }) {
    const businessPhone = this.normalizeWhatsappDialNumber(restaurant.phone)

    if (!businessPhone) {
      return {
        status: 'missing_business_phone',
      }
    }

    const text = `Hola! Confirmo mi pedido #${orderNumber}.`

    return {
      status: 'ready',
      to: businessPhone,
      text,
      url: `https://api.whatsapp.com/send/?phone=${businessPhone}&text=${encodeURIComponent(text)}&type=phone_number&app_absent=0`,
    }
  }

  normalizeWhatsappDialNumber(value) {
    const digits = String(value ?? '').replace(/\D/g, '').replace(/^00/, '')

    if (!digits) {
      return ''
    }

    if (digits.startsWith('54') || digits.length <= 10 || digits.startsWith('0')) {
      return normalizePhone(digits)
    }

    return digits
  }

  formatPhoneDisplay(value) {
    if (!this.hasRealCustomerPhone(value)) {
      return 'Se envia desde este chat'
    }

    const digits = String(value ?? '').replace(/\D/g, '')
    return digits ? `+${digits}` : 'No informado'
  }

  hasRealCustomerPhone(value) {
    const phone = String(value ?? '')
    return phone && !phone.startsWith('menu-sin-telefono-')
  }

  getPaymentLabel(value) {
    if (value === 'mesa') return ''
    if (value === 'mercado_pago') return 'Mercado Pago'
    if (value === 'transferencia') return 'Transferencia'
    if (value === 'cash') return 'Efectivo'
    return value || 'No informado'
  }

  formatMoney(value) {
    return Number(value ?? 0).toLocaleString('es-AR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })
  }

  async ensureWhatsappConversation(restaurant, customer) {
    const isMenuOnlyPlan = restaurant.plan_code === 'menu'
    const rows = await this.request(
      `/conversaciones?restaurant_id=eq.${restaurant.id}&cliente_id=eq.${customer.id}&source=eq.whatsapp&select=*&limit=1`,
    )
    const existing = rows[0] ?? null

    if (existing) {
      if (isMenuOnlyPlan && (existing.ai_active !== false || existing.ai_mode !== 'disabled')) {
        const [updated] = await this.request(`/conversaciones?id=eq.${existing.id}`, {
          method: 'PATCH',
          headers: {
            Prefer: 'return=representation',
          },
          body: JSON.stringify({
            ai_active: false,
            ai_mode: 'disabled',
          }),
        })

        return updated
      }

      return existing
    }

    const [created] = await this.request('/conversaciones', {
      method: 'POST',
      headers: {
        Prefer: 'return=representation',
      },
      body: JSON.stringify([
        {
          restaurant_id: restaurant.id,
          cliente_id: customer.id,
          status: 'active',
          ai_active: !isMenuOnlyPlan,
          ai_mode: isMenuOnlyPlan ? 'disabled' : 'normal',
          source: 'whatsapp',
          last_message_at: new Date().toISOString(),
        },
      ]),
    })

    return created
  }

  async createOutgoingWhatsappMessage(conversationId, content) {
    const [created] = await this.request('/mensajes', {
      method: 'POST',
      headers: {
        Prefer: 'return=representation',
      },
      body: JSON.stringify([
        {
          conversacion_id: conversationId,
          content,
          type: 'text',
          sender: 'ai',
          read: false,
          pending_approval: false,
        },
      ]),
    })

    return created
  }

  async dispatchWhatsappWebhook({
    restaurant,
    customer,
    pedido,
    conversation,
    message,
    content,
    items,
    redemptionItems,
    discountItems,
    total,
    deliveryType,
    paymentMethod,
    paymentLink,
  }) {
    if (!this.config.n8nWhatsappWebhookUrl) {
      return {
        status: 'skipped',
        reason: 'N8N_WEBHOOK_NOT_CONFIGURED',
      }
    }

    try {
      const response = await fetch(this.config.n8nWhatsappWebhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.config.n8nWebhookSecret
            ? { 'x-neurorest-webhook-secret': this.config.n8nWebhookSecret }
            : {}),
        },
        body: JSON.stringify({
          event: 'menu.order.whatsapp_confirmation',
          restaurant: {
            id: restaurant.id,
            slug: restaurant.slug,
            name: restaurant.name,
            planCode: restaurant.plan_code ?? null,
          },
          customer: {
            id: customer.id,
            name: customer.name,
            phone: customer.phone,
          },
          order: {
            id: pedido.id,
            number: pedido.order_number,
            total,
            deliveryType,
            paymentMethod,
            paymentLink: paymentLink ?? null,
            items,
            redemptions: redemptionItems,
            discounts: discountItems ?? [],
          },
          conversation: {
            id: conversation.id,
          },
          message: {
            id: message?.id ?? null,
            content,
          },
          whatsapp: {
            to: customer.phone,
            text: content,
          },
        }),
      })

      if (!response.ok) {
        const detail = await response.text()
        throw new Error(`n8n webhook error: ${response.status} ${detail}`)
      }

      return {
        status: 'sent',
      }
    } catch (error) {
      return {
        status: 'failed',
        reason: error instanceof Error ? error.message : 'No se pudo disparar n8n.',
      }
    }
  }

  async createMercadoPagoPreferenceForOrder({ pedido, paymentMethod, returnUrl }) {
    if (paymentMethod !== 'mercado_pago') {
      return null
    }

    const baseUrl = String(this.config.dashboardUrl || '').replace(/\/+$/, '')
    const serviceKey = this.config.internalServiceKey || this.config.supabaseWriteApiKey

    if (!baseUrl || !serviceKey) {
      return {
        warning: 'No esta configurada la conexion interna para generar el link de Mercado Pago.',
      }
    }

    try {
      const response = await fetch(`${baseUrl}/api/payments/mercadopago/create-preference`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-capta-service-key': serviceKey,
        },
        body: JSON.stringify({
          orderId: pedido.id,
          // El dashboard la valida contra dominios propios antes de usarla.
          returnUrl: typeof returnUrl === 'string' && returnUrl ? returnUrl : undefined,
        }),
      })
      const text = await response.text()
      const data = text ? JSON.parse(text) : {}

      if (!response.ok) {
        throw new Error(data?.error || `Mercado Pago respondio ${response.status}`)
      }

      return {
        paymentLink: data.paymentLink ?? null,
        preferenceId: data.preferenceId ?? null,
        externalReference: data.externalReference ?? null,
        expiresAt: data.expiresAt ?? null,
        // Con esto el menu puede cobrar la tarjeta ahi mismo. Solo viene si el
        // local vinculo su cuenta; si no, el cliente usa el link de siempre.
        publicKey: data.publicKey ?? null,
      }
    } catch (error) {
      return {
        warning: error instanceof Error ? error.message : 'No se pudo generar el link de Mercado Pago.',
      }
    }
  }

  async touchConversation(conversationId) {
    await this.request(`/conversaciones?id=eq.${conversationId}`, {
      method: 'PATCH',
      headers: {
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        last_message_at: new Date().toISOString(),
      }),
    })
  }

  /**
   * La cuenta de puntos de Capta de un cliente, por su celular.
   *
   * Devuelve siempre algo: un cliente que nunca pidio tiene cero puntos, no es
   * un error. Si el programa esta apagado o la tabla no esta, tambien cero.
   */
  async configPuntosCapta() {
    const filas = await this.request('/capta_puntos_config?id=eq.true&select=*&limit=1')
    return configDePuntos(filas?.[0] ?? null)
  }

  async puntosDeCapta(telefonoCrudo) {
    const telefono = normalizarCelular(telefonoCrudo)
    if (!/^549\d{10}$/.test(telefono)) return null

    try {
      const [config, cuentas] = await Promise.all([
        this.configPuntosCapta(),
        this.request(`/capta_puntos_cuentas?telefono=eq.${telefono}&select=id,puntos,nombre&limit=1`),
      ])
      const cuenta = cuentas?.[0] ?? null
      return {
        telefono,
        config,
        cuentaId: cuenta?.id ?? null,
        puntos: Number(cuenta?.puntos) || 0,
      }
    } catch (error) {
      // Los puntos son un extra: si no se pueden leer, el pedido sigue.
      console.warn('No se pudieron leer los puntos de Capta:', error?.message)
      return null
    }
  }

  /**
   * Lo que se le muestra al cliente en la app: cuantos puntos tiene, cuanto
   * valen y de donde salieron.
   */
  async resumenDePuntos(cuenta) {
    if (!cuenta) return null
    const config = cuenta.config
    const pesos = Math.max(0, Math.floor(cuenta.puntos)) * config.valorDelPunto

    let movimientos = []
    if (cuenta.cuentaId) {
      try {
        movimientos = await this.request(
          `/capta_puntos_movimientos?cuenta_id=eq.${cuenta.cuentaId}&select=tipo,puntos,pesos,detalle,creado_at&order=creado_at.desc&limit=15`,
        )
      } catch {
        movimientos = []
      }
    }

    const regalos = await this.regalosParaElCliente(cuenta.telefono, config.valorDelPunto)

    return {
      telefono: cuenta.telefono,
      puntos: cuenta.puntos,
      pesos,
      regalos,
      config: {
        activo: config.activo,
        pesosPorPunto: config.pesosPorPunto,
        porcentajeDevolucion: config.porcentajeDevolucion,
        valorDelPunto: config.valorDelPunto,
        minimoParaCanjear: config.minimoParaCanjear,
        topePorPedido: config.topePorPedido,
      },
      movimientos: Array.isArray(movimientos) ? movimientos : [],
    }
  }

  /**
   * Cuanto puede descontar de verdad este cliente en este pedido.
   *
   * Lo que manda el navegador es una propuesta: aca se vuelve a mirar el saldo
   * real y los topes. Solo cuenta si el pedido entro DESDE la app de Capta.
   */
  async canjearPuntosDeCapta({ telefono, pesosPedidos, comida, envio, desdeVitrina, restaurant, items }) {
    const vacio = { pesos: 0, puntos: 0, pesosCapta: 0, pesosLocal: 0, comun: { puntos: 0, pesos: 0 }, regalos: [], cuentaId: null }
    if (!desdeVitrina) return vacio
    if (!(Number(pesosPedidos) > 0)) return vacio

    if (await this.tienePromosLanzamiento(items)) {
      const error = new Error(MENSAJE_LANZAMIENTO_NO_ACUMULABLE)
      error.code = 'BENEFICIO_NO_ACUMULABLE'
      error.statusCode = 422
      throw error
    }

    const cuenta = await this.puntosDeCapta(telefono)
    if (!cuenta) return vacio
    const regalos = await this.regalosDePuntos(cuenta.telefono)
    if (!regalos.length && (!cuenta.config.activo || cuenta.puntos <= 0)) return vacio

    const contexto = { puntos: cuenta.puntos, regalos, local: [restaurant?.id, restaurant?.slug].filter(Boolean), items, comida, envio }
    const canje = canjeConRegalos(
      contexto,
      cuenta.config,
      pesosPedidos,
    )
    if (canje.pesos <= 0) return vacio
    return { ...canje, cuentaId: cuenta.cuentaId, telefono: cuenta.telefono, saldoPrevio: cuenta.puntos }
  }

  /** Los puntos de regalo que le quedan a un celular (donde valen y quien los paga). */
  async regalosDePuntos(telefono) {
    try {
      const filas = await this.request(
        `/capta_puntos_bonos?telefono=eq.${telefono}&restantes=gt.0&select=id,restantes,restaurant_ids,producto_ids,productos_nombre,paga,vence_at,detalle,origen&order=creado_at.asc&limit=50`,
      )
      const ahora = Date.now()
      return (Array.isArray(filas) ? filas : [])
        .filter((f) => !f.vence_at || Date.parse(f.vence_at) > ahora)
        .map((f) => ({
          id: f.id,
          restantes: Number(f.restantes) || 0,
          locales: f.restaurant_ids || [],
          productos: f.producto_ids || [],
          productosNombre: f.productos_nombre || '',
          paga: f.paga === 'local' ? 'local' : 'capta',
          venceAt: f.vence_at || null,
          detalle: f.detalle || '',
          origen: f.origen || '',
        }))
    } catch (error) {
      // Son un extra: si no se pueden leer, el pedido sigue.
      console.warn('No se pudieron leer los puntos de regalo:', error?.message)
      return []
    }
  }

  /** Los regalos como se le muestran al cliente: con el nombre de cada local en vez de su id. */
  async regalosParaElCliente(telefono, valorDelPunto) {
    const regalos = await this.regalosDePuntos(telefono)
    const ids = [...new Set(regalos.flatMap((r) => r.locales))]
    let locales = []
    if (ids.length) {
      try {
        locales = await this.request(`/restaurants?id=in.(${ids.map((id) => `"${id}"`).join(',')})&select=id,name,slug`)
      } catch {
        locales = []
      }
    }
    const porId = new Map((locales || []).map((l) => [l.id, l]))
    return regalos.map((r) => ({
      ...r,
      // El menu reconoce al local por su direccion (slug).
      locales: r.locales.map((id) => porId.get(id)?.slug || id),
      localesNombre: r.locales.map((id) => porId.get(id)?.name).filter(Boolean).join(', '),
      pesos: r.restantes * valorDelPunto,
    }))
  }

  /** Descuenta de cada regalo lo que se uso en el pedido y lo deja anotado (para poder devolverlo). */
  async anotarUsoDeRegalos({ pedido, regalos }) {
    for (const uso of regalos || []) {
      try {
        const filas = await this.request(`/capta_puntos_bonos?id=eq.${uso.id}&select=restantes&limit=1`)
        const antes = Number(filas?.[0]?.restantes) || 0
        const usados = Math.min(uso.puntos, antes)
        if (usados <= 0) continue
        // Solo si sigue como se leyo: dos pedidos a la vez no gastan lo mismo dos veces.
        const hecho = await this.request(`/capta_puntos_bonos?id=eq.${uso.id}&restantes=eq.${antes}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ restantes: antes - usados }),
        })
        if (!hecho?.length) continue
        await this.request('/capta_puntos_bonos_usos', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify([{ bono_id: uso.id, pedido_id: pedido.id, puntos: usados, pesos: uso.pesos }]),
        })
      } catch (error) {
        console.error('No se pudo anotar el uso de un regalo de puntos:', error?.message)
      }
    }
  }

  // ------------------------------------------- codigos de descuento del local
  //
  // Los crea el dashboard al mandar una campaña (tabla codigos_descuento). Reglas del canje:
  // shared/codigoDescuento.js.

  /**
   * Mira un codigo para un pedido de ESTE local.
   * Devuelve null si no es un codigo del local (puede ser un cupon de Capta), o
   * { ok: true, fila, pesos } / { ok: false, motivo }.
   */
  async evaluarCodigoDelLocal({ codigo, restaurant, comida, envio, items, desdeVitrina }) {
    const limpio = normalizarCodigoLocal(codigo)
    if (limpio.length < 6 || !restaurant?.id) return null
    if (desdeVitrina === true && await this.tienePromosLanzamiento(items)) return { ok: false, motivo: MENSAJE_LANZAMIENTO_NO_ACUMULABLE }
    const filas = await this.request(
      `/codigos_descuento?restaurant_id=eq.${restaurant.id}&codigo=eq.${encodeURIComponent(limpio)}&select=*&limit=1`,
    )
    const fila = filas?.[0]
    if (!fila) return null
    if (desdeVitrina === true && soloEnElMenuDelLocal(fila)) return { ok: false, motivo: 'Ese código vale en el menú del local, no en capta.ar.' }

    // Ya usado: puede haber quedado libre si ese pedido se cancelo o nunca se pago.
    let pedido = null
    if (fila.usado_at && fila.pedido_id) {
      const pedidos = await this.request(`/pedidos?id=eq.${fila.pedido_id}&select=status&limit=1`)
      pedido = pedidos?.[0] ?? null
    }
    const motivo = motivoCodigoNoAplica(fila, { pedido, comida }) || faltaParaElBeneficio(fila, { comida, envio, items })
    if (motivo) return { ok: false, motivo }
    return { ok: true, fila, pesos: descuentoDelCodigo(fila, comida, { envio, items }) }
  }

  /** Para crear el pedido: sin codigo no hay descuento; con codigo malo se rechaza. */
  async aplicarCodigoDelLocal({ codigo, restaurant, comida, envio, esMesa, items, desdeVitrina }) {
    const vacio = { pesos: 0, enEnvio: false, codigo: null, porcentaje: null, etiqueta: null, fila: null }
    if (!normalizarCodigoLocal(codigo)) return vacio

    const r = esMesa
      ? { ok: false, motivo: 'Los códigos de descuento valen para pedidos con envío o para retirar.' }
      : (await this.evaluarCodigoDelLocal({ codigo, restaurant, comida, envio, items, desdeVitrina })) ?? { ok: false, motivo: 'Ese código no existe.' }
    if (!r.ok) {
      const error = new Error(r.motivo)
      error.code = 'CUPON_INVALIDO'
      error.statusCode = 422
      throw error
    }
    if (!(r.pesos > 0)) return vacio
    return {
      pesos: r.pesos,
      codigo: r.fila.codigo,
      // Solo si es un %: es lo que se lee al lado del descuento en el panel.
      porcentaje: beneficioDelCodigo(r.fila).tipo === 'porcentaje' ? beneficioDelCodigo(r.fila).valor : null,
      enEnvio: beneficioDelCodigo(r.fila).tipo === 'envio_gratis',
      etiqueta: etiquetaDelCodigo(r.fila),
      fila: r.fila,
    }
  }

  /**
   * Marca el codigo como usado, en UN paso: el filtro pide que siga como lo vimos (sin usar, o con el
   * mismo uso viejo que ya quedo libre). Si otro pedido lo tomo en el medio, no cambia ninguna fila y
   * este pedido se rechaza. Devuelve la fila tomada, o null si no habia codigo.
   */
  async tomarCodigoDelLocal(codigoLocal) {
    const fila = codigoLocal?.fila
    if (!fila || !(codigoLocal.pesos > 0)) return null
    const comoEstaba = fila.usado_at ? `usado_at=eq.${encodeURIComponent(fila.usado_at)}` : 'usado_at=is.null'
    const tomadas = await this.request(`/codigos_descuento?id=eq.${fila.id}&${comoEstaba}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ usado_at: new Date().toISOString(), pedido_id: null, monto_descontado: codigoLocal.pesos }),
    })
    if (!tomadas?.[0]) {
      const error = new Error('Ese código ya se usó.')
      error.code = 'CUPON_INVALIDO'
      error.statusCode = 422
      throw error
    }
    return tomadas[0]
  }

  /** El pedido no se llego a crear: el codigo vuelve a quedar sin usar. */
  async soltarCodigoDelLocal(tomado) {
    if (!tomado?.id) return
    try {
      await this.request(
        `/codigos_descuento?id=eq.${tomado.id}&pedido_id=is.null&usado_at=eq.${encodeURIComponent(tomado.usado_at)}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ usado_at: null, monto_descontado: null }),
        },
      )
    } catch (error) {
      // Queda tomado sin pedido: se libera solo a los pocos minutos (GRACIA_SIN_PEDIDO_MS).
      console.error('No se pudo soltar el codigo de descuento:', error?.message)
    }
  }

  async anotarPedidoDelCodigo(tomado, pedido) {
    if (!tomado?.id || !pedido?.id) return
    try {
      await this.request(`/codigos_descuento?id=eq.${tomado.id}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ pedido_id: pedido.id }),
      })
    } catch (error) {
      console.error('No se pudo anotar el pedido del codigo de descuento:', error?.message)
    }
  }

  /** ¿El local tiene codigos para canjear? De eso depende que el checkout muestre el campo. */
  async tieneCodigosVigentes(restaurantId) {
    try {
      const filas = await this.request(
        `/codigos_descuento?restaurant_id=eq.${restaurantId}&usado_at=is.null&vence_at=gte.${encodeURIComponent(new Date().toISOString())}&select=id&limit=1`,
      )
      return Boolean(filas?.[0])
    } catch {
      return false
    }
  }

  // ---------------------------------------------------------------- cupones

  async cuponDeCapta(codigoCrudo) {
    const codigo = normalizarCodigo(codigoCrudo)
    if (codigo.length < 3) return null
    const filas = await this.request(`/capta_cupones?codigo=eq.${encodeURIComponent(codigo)}&select=*&limit=1`)
    return filas?.[0] ?? null
  }

  async usosDeCupon(cuponId, telefono) {
    const filas = await this.request(
      `/capta_cupones_usos?cupon_id=eq.${cuponId}&telefono=eq.${telefono}&select=id&limit=100`,
    )
    return Array.isArray(filas) ? filas.length : 0
  }

  /** Es la primera vez que este celular pide desde la app (ningun pedido anterior). */
  async esPrimerPedidoEnCapta(telefono) {
    const filas = await this.request(
      `/pedidos?desde_vitrina=eq.true&status=neq.cancelled&customer_phone=in.(${telefono},%2B${telefono})&select=id&limit=1`,
    )
    return !(Array.isArray(filas) && filas.length)
  }

  /** Nunca usa las banderas del navegador para decidir si una oferta está activa. */
  async tienePromosLanzamiento(items) {
    if (!Array.isArray(items) || !items.some((p) => UUID_PRODUCTO.test(String(p?.productId || '')))) return false
    const filas = await this.request('/capta_vitrina_config?id=eq.1&select=config')
    return pedidoConPromosLanzamiento(items, filas?.[0]?.config?.sliders)
  }

  /**
   * Valida un cupon para un pedido y dice cuanto descuenta.
   * Devuelve { ok: true, cupon, pesos } o { ok: false, motivo }.
   */
  async evaluarCuponDeCapta({ codigo, restaurant, comida, envio, items, telefono, sesionCapta, desdeVitrina }) {
    if (desdeVitrina !== true) {
      return { ok: false, motivo: 'Los cupones valen en pedidos hechos desde Capta Delivery (capta.ar).' }
    }
    const cupon = await this.cuponDeCapta(codigo)
    if (!cupon) return { ok: false, motivo: 'Ese cupón no existe.' }

    const tel = normalizarCelular(telefono)
    const verificado = sesionCapta ? await celularDeLaSesion(sesionCapta) : null
    const cuentaVerificada = Boolean(verificado && tel && verificado === tel)
    if (!cuentaVerificada) return { ok: false, motivo: 'Entrá a tu cuenta y usá el mismo celular en el pedido para canjear este beneficio.' }

    const [usosDelCliente, esPrimerPedido, billetera] = await Promise.all([
      tel ? this.usosDeCupon(cupon.id, tel) : 0,
      cupon.solo_primer_pedido && tel ? this.esPrimerPedidoEnCapta(tel) : true,
      tel
        ? this.request(`/capta_cupones_cuentas?cupon_id=eq.${cupon.id}&telefono=eq.${tel}&select=vence_at,origen&limit=1`)
        : [],
    ])

    // Un premio "solo para quien lo recibe" (ruleta, bienvenida, invitacion, regalo): saber el codigo no
    // alcanza, ese celular lo tiene que tener en su cuenta. Sin celular verificado no se puede saber de quien es.
    if (cupon.exclusivo === true && (!billetera?.[0] || !cuentaVerificada)) {
      return {
        ok: false,
        motivo: billetera?.[0]
          ? 'Para usar este cupón entrá a tu cuenta con tu celular.'
          : 'Este cupón es un premio: solo lo puede usar quien lo recibió.',
      }
    }

    // Un cupon que se le regalo a esta cuenta tiene su propio vencimiento.
    const venceEnBilletera = billetera?.[0]?.vence_at
    if (venceEnBilletera && Date.parse(venceEnBilletera) < Date.now()) {
      return { ok: false, motivo: 'Tu cupón venció.' }
    }

    if (await this.tienePromosLanzamiento(items)) {
      return { ok: false, motivo: MENSAJE_LANZAMIENTO_NO_ACUMULABLE }
    }

    const motivo = motivoNoAplica(cupon, {
      restaurantId: restaurant?.id,
      comida,
      envio,
      items,
      usosDelCliente,
      esPrimerPedido,
      cuentaVerificada,
    })
    if (motivo) return { ok: false, motivo }
    return { ok: true, cupon, pesos: descuentoDelCupon(cupon, { comida, envio, items }) }
  }

  /** Para crear el pedido: sin codigo no hay cupon; con codigo malo se rechaza. */
  async aplicarCuponDeCapta(datos) {
    const vacio = { pesos: 0, codigo: null, tipo: null, cuponId: null }
    if (!normalizarCodigo(datos.codigo)) return vacio

    const r = await this.evaluarCuponDeCapta(datos)
    if (!r.ok) {
      const error = new Error(r.motivo)
      error.code = 'CUPON_INVALIDO'
      error.statusCode = 422
      throw error
    }
    return { pesos: r.pesos, codigo: r.cupon.codigo, tipo: r.cupon.tipo, cuponId: r.cupon.id, paga: r.cupon.paga === 'local' ? 'local' : 'capta' }
  }

  /** Anota el uso (historial, tope total y, si lo tenia regalado, lo marca usado). */
  async anotarUsoDeCupon({ pedido, cupon, telefono, restaurantId }) {
    if (!cupon?.cuponId || !(cupon.pesos > 0)) return
    const tel = normalizarCelular(telefono)
    try {
      await this.request('/capta_cupones_usos', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify([
          { cupon_id: cupon.cuponId, pedido_id: pedido.id, telefono: tel, restaurant_id: restaurantId, monto: cupon.pesos },
        ]),
      })
      const filas = await this.request(`/capta_cupones?id=eq.${cupon.cuponId}&select=usos_total&limit=1`)
      await this.request(`/capta_cupones?id=eq.${cupon.cuponId}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ usos_total: (Number(filas?.[0]?.usos_total) || 0) + 1 }),
      })
      await this.request(`/capta_cupones_cuentas?cupon_id=eq.${cupon.cuponId}&telefono=eq.${tel}&usado_at=is.null`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ usado_at: new Date().toISOString() }),
      })
    } catch (error) {
      // El pedido ya esta hecho con el descuento puesto: no se rompe por no
      // poder anotar el uso, pero queda el aviso.
      console.error('No se pudo anotar el uso del cupon de Capta:', error?.message)
    }
  }

  /** Los cupones para la app: las ofertas a la vista y, con sesion, los de la cuenta. */
  async cuponesParaLaApp({ sesionCapta }) {
    const ahora = new Date().toISOString()
    const localesPorCupon = new Map()
    const paraCliente = (cupon, extra = {}) => {
      localesPorCupon.set(cupon.codigo, Array.isArray(cupon.restaurant_ids) ? cupon.restaurant_ids : [])
      return cuponParaElCliente(cupon, extra)
    }
    const vigentes = (cupon) =>
      cupon.activo && (!cupon.desde || cupon.desde <= ahora) && (!cupon.hasta || cupon.hasta >= ahora) &&
      (cupon.max_usos_total == null || Number(cupon.usos_total) < cupon.max_usos_total)

    const ofertas = (
      (await this.request('/capta_cupones?activo=eq.true&visible=eq.true&select=*&order=creado_at.desc&limit=30')) ?? []
    )
      .filter(vigentes)
      // Un premio exclusivo nunca es una oferta para todos (aunque haya quedado marcado como visible).
      .filter((c) => c.exclusivo !== true)
      .map((c) => paraCliente(c))

    let billetera = []
    const tel = sesionCapta ? await celularDeLaSesion(sesionCapta) : null
    if (tel) {
      const filas =
        (await this.request(
          `/capta_cupones_cuentas?telefono=eq.${tel}&usado_at=is.null&select=cupon_id,vence_at,origen&limit=50`,
        )) ?? []
      const ids = filas.filter((f) => !f.vence_at || f.vence_at >= ahora).map((f) => f.cupon_id)
      if (ids.length) {
        const cupones = (await this.request(`/capta_cupones?id=in.(${ids.join(',')})&select=*`)) ?? []
        billetera = cupones
          // Lo que ya es suyo se ve aunque todavia no empiece (premio con fecha): la tarjeta dice desde cuando.
          .filter((c) => vigentes({ ...c, desde: null }))
          .map((c) => paraCliente(c, { venceEnTuCuenta: filas.find((f) => f.cupon_id === c.id)?.vence_at ?? null, origen: filas.find((f) => f.cupon_id === c.id)?.origen || '' }))
      }
    }
    const idsLocales = [...new Set([...localesPorCupon.values()].flat())]
    const locales = idsLocales.length
      ? (await this.request(`/restaurants?id=in.(${idsLocales.map(encodeURIComponent).join(',')})&select=id,slug,name`)) ?? []
      : []
    const porId = new Map(locales.map((l) => [l.id, { slug: l.slug, nombre: l.name }]))
    const conLocales = (cupon) => ({
      ...cupon,
      locales: localesPorCupon.get(cupon.codigo).map((id) => porId.get(id)).filter((l) => l?.slug),
    })
    return { ofertas: ofertas.map(conLocales), billetera: billetera.map(conLocales) }
  }

  /** Descuenta los puntos usados y lo deja anotado en el historial del cliente. */
  async anotarCanjeDePuntos({ pedido, canje }) {
    if (!(canje?.pesos > 0)) return
    await this.anotarUsoDeRegalos({ pedido, regalos: canje.regalos })
    // Lo que salio del saldo comun (sin regalos, todo el canje).
    const comun = canje.comun ?? { puntos: canje.puntos, pesos: canje.pesos }
    if (!canje.cuentaId || !(comun.pesos > 0)) return

    try {
      // Se vuelve a leer el saldo por si entraron dos pedidos juntos: el que
      // llega segundo usa lo que quedo.
      const filas = await this.request(`/capta_puntos_cuentas?id=eq.${canje.cuentaId}&select=puntos,canjeados_total&limit=1`)
      const actual = Number(filas?.[0]?.puntos) || 0
      const usados = Math.min(comun.puntos, actual)
      if (usados <= 0) return

      const saldo = actual - usados
      await this.request('/capta_puntos_movimientos', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify([
          {
            cuenta_id: canje.cuentaId,
            pedido_id: pedido.id,
            tipo: 'canje',
            puntos: -usados,
            saldo_despues: saldo,
            pesos: comun.pesos,
            detalle: `Descuento en el pedido${pedido.order_number ? ` #${pedido.order_number}` : ''}`,
          },
        ]),
      })
      await this.request(`/capta_puntos_cuentas?id=eq.${canje.cuentaId}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          puntos: saldo,
          canjeados_total: (Number(filas?.[0]?.canjeados_total) || 0) + usados,
          ultimo_movimiento_at: new Date().toISOString(),
          actualizada_at: new Date().toISOString(),
        }),
      })
    } catch (error) {
      // El pedido ya esta hecho con el descuento puesto: no se rompe el pedido
      // por no poder anotar los puntos, pero queda el aviso.
      console.error('No se pudo anotar el canje de puntos de Capta:', error?.message)
    }
  }

  async request(path, options = {}) {
    const apiKey = this.config.supabaseWriteApiKey

    const response = await fetch(`${this.config.supabaseUrl}/rest/v1${path}`, {
      method: options.method ?? 'GET',
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...(options.headers ?? {}),
      },
      body: options.body,
    })

    if (!response.ok) {
      const detail = await response.text()
      let mensaje
      try { mensaje = JSON.parse(detail).message } catch { /* Error no estructurado. */ }
      const promo = typeof mensaje === 'string' && /^(CAPTA_PROMO_[A-Z_]+):\s*(.*)$/.exec(mensaje)
      if (promo) {
        const error = new Error(promo[2]); error.code = promo[1]; error.statusCode = 409; throw error
      }
      throw new Error(`Supabase order error: ${response.status} ${detail}`)
    }

    if (response.status === 204) {
      return []
    }

    // Con `Prefer: return=minimal` un POST contesta 201 SIN cuerpo: response.json() tiraba y cortaba
    // lo que venia despues. Asi el canje de puntos anotaba el movimiento y nunca descontaba el saldo
    // (los clientes volvian a gastar los mismos puntos, 11/12 al 24/12).
    const texto = await response.text()
    return texto ? JSON.parse(texto) : []
  }

  async rpc(functionName, payload = {}) {
    const apiKey = this.config.supabaseWriteApiKey

    const response = await fetch(`${this.config.supabaseUrl}/rest/v1/rpc/${functionName}`, {
      method: 'POST',
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      const detail = await response.text()
      throw new Error(`Supabase order RPC error: ${response.status} ${detail}`)
    }

    return response.json()
  }
}

function slugify(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}
