import { FRANJAS_INICIO, vaConLaFranja } from '../../shared/inicioDinamico.js'
import { pausaDeLaApp } from '../../shared/appCapta.js'
import { normalizarSliders, preciosDeSliders, precioConOferta, productoVisibleEnCanal, limitesDeLanzamiento } from '../../shared/slidersCapta.js'
import { leerAgendaOferta, ofertaDiariaVigente, RUTA_AGENDA_OFERTAS } from '../../shared/ofertaDiaria.js'
import { envioLoPagaElLocal, montoEnvioGratis } from '../../shared/envioDelLocal.js'
import {
  isMissingSupabaseRelationError,
  mapLoyaltySettingsRow,
  mapRewardRow,
} from './loyaltyUtils.js'
import { getBusinessOpenStatus } from '../../shared/businessHours.js'
import { rubroDelMenu } from '../../shared/rubros.js'
import { formaDelCatalogo } from '../../shared/formaDelCatalogo.js'
import { productoDisponibleHoy } from '../../shared/diasDisponibles.js'
import { normalizarPromociones, promoVigente as promoEnHorario } from '../../shared/promociones.js'
import { normalizeBusinessLocation, normalizeDeliveryZones } from '../deliveryZones.js'
import { captaSoloApp, envioClienteEnLaApp, horariosDelPedido, zonasDeLaApp } from '../../shared/captaSoloApp.js'
import {
  aplicarConfigVitrina,
  ajustesDelLocal,
  categoriaDeVitrina,
  envioDesde,
  localVisibleEnVitrina,
  nombreDeCategoria,
  promoVigente,
  tiempoParaVitrina,
} from '../../shared/vitrinaCapta.js'
import { aceptaProgramados, anticipoDelLocal, turnosParaProgramar } from '../../shared/pedidoProgramado.js'
import { buscarProductos, normalizarTexto } from '../../shared/busquedaProductos.js'
import { idsDeProductos } from '../../shared/favoritosProductos.js'
import { opcionesMesaQr } from '../../shared/mesaQr.js'

// Los productos de la vitrina para buscar, guardados un minuto: mientras el
// cliente escribe se busca varias veces y no hace falta ir a la base cada vez.
let productosDeLaVitrina = { at: 0, datos: null }

// La configuracion de capta.ar que se edita desde el panel (tabla capta_vitrina_config), un minuto en
// memoria. Si la base no responde se sigue con la ultima conocida (o con lo de fabrica).
let configDeLaVitrina = { at: 0, valor: null }
// Los productos que el admin fijo en "Explora" (capta_ajustes 'vitrina_destacados'), un minuto.
let destacadosDeLaVitrina = { at: 0, valor: null }
let agendaDeLaVitrina = { at: 0, valor: null }

/**
 * Cuanto tarda cada local de verdad (lo mide el dashboard con las entregas de
 * Capta). Si no contesta rapido, la vitrina sale igual con el tiempo que cargo
 * cada local: esto no puede trabar la pantalla.
 */
async function tiemposMedidos(dashboardUrl) {
  const vacio = { tiempos: {}, calificaciones: {} }
  const base = String(dashboardUrl || '').replace(/\/+$/, '')
  if (!base) return vacio
  try {
    const respuesta = await fetch(`${base}/api/public/tiempos-entrega`, { signal: AbortSignal.timeout(2500) })
    if (!respuesta.ok) return vacio
    const datos = await respuesta.json()
    const objeto = (v) => (v && typeof v === 'object' ? v : {})
    // calificaciones: las estrellas reales de los clientes (minimo 5 opiniones,
    // lo decide el dashboard). Sin eso la tarjeta no muestra estrellas.
    return { tiempos: objeto(datos?.tiempos), calificaciones: objeto(datos?.calificaciones) }
  } catch {
    return vacio
  }
}
import { imagenesDeVitrina } from '../vitrinaImagenes.js'
import { datosDeTransferencia } from '../../shared/transferencia.js'
import { leerHorarioMenuDelDia, menuDelDiaDisponible, nombreMenuDelDia, textoHorarioMenuDelDia } from '../../shared/horarioMenuDelDia.js'

/**
 * Marca las categorias que solo se ELIGEN (los sabores de una heladeria) y las
 * que se piden (los formatos).
 *
 * Un sabor no tiene precio propio: lo pone el formato. Mandarlo con "$0" es
 * mentira y ademas invita a pedirlo solo.
 */
/**
 * Foto de reserva para un local que vende por formato.
 *
 * Las de reserva genericas son de comida salada: a una heladeria le salia un
 * BIFE como imagen del "1 Kilo". Estas ya estaban en el repo (public/gelato).
 *
 * A diferencia de las otras dos ayudas de este archivo, no se ata a una lista
 * de cuentas escrita a mano: se usa cuando el catalogo TIENE esta forma, asi
 * cualquier heladeria queda cubierta sin tocar codigo.
 *
 * OJO con cuales se usan: card-kilo.png y hero-kilo.png tienen impreso el
 * logo de "Dolce", la heladeria para la que se hizo el template gelato. Poner
 * esas en otro local es ponerle la marca de otro en su propia carta. Las de
 * bocha y el cucurucho no tienen marca.
 */
function imagenDeHeladeria(nombre, soloEleccion) {
  if (!soloEleccion) return '/gelato/flavor-fresa.png'

  const t = String(nombre || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

  // El orden importa: gana la primera que coincide. La menta va antes que el
  // granizado ("menta granizada" es verde, no un granizado mas), y el granizado
  // antes que la crema ("dulce granizado" lleva el chip de chocolate).
  if (/menta|pistach|lima|limon|kiwi/.test(t)) return '/gelato/flavor-menta.png'
  // Las frutas de una heladeria de barrio: sin esto, "Anana", "Melon" o
  // "Durazno" caian en la de chocolate, que es la de descarte.
  if (/frut|fresa|frambues|berr|anana|durazno|melon|cereza|naranja|kinoto|mango|maracuya|higo|uva/.test(t)) {
    return '/gelato/flavor-fresa.png'
  }
  if (/cookie|oreo|granizad|crocante/.test(t)) return '/gelato/flavor-cookies.png'
  if (/vainilla|americana|crema|dulce|sambayon|banana|flan|mantecol|coco|nuez/.test(t)) {
    return '/gelato/flavor-vainilla.png'
  }
  return '/gelato/flavor-chocolate.png'
}

function marcarCategoriasDeEleccion(categorias) {
  const forma = formaDelCatalogo(categorias)
  if (!forma.porFormato) return categorias

  for (const categoria of categorias) {
    const soloEleccion = forma.deEleccion.includes(categoria.label)
    const pideEleccion = forma.quePiden.includes(categoria.label)
    if (!soloEleccion && !pideEleccion) continue
    categoria.soloEleccion = soloEleccion
    for (const item of categoria.items) {
      item.soloEleccion = soloEleccion
      item.pideEleccion = pideEleccion
      // Sin precio: el "$0" era el precio que NO tiene, no uno de cero.
      if (soloEleccion) item.price = ''
      // La foto propia del local siempre manda sobre la de reserva.
      if (!item.hasCustomImage) item.image = imagenDeHeladeria(item.name, soloEleccion)
    }
  }

  return categorias
}

const fallbackImages = [
  '/dishes/hero-steak.jpg',
  '/dishes/bruschetta.jpg',
  '/dishes/carpaccio.jpg',
  '/dishes/burrata.jpg',
  '/dishes/salmon.jpg',
  '/dishes/pasta.jpg',
  '/dishes/pizza.jpg',
  '/dishes/lemonade.jpg',
]

const DELETED_MENU_THEME_ID = 'menu-deleted'
const INHERITED_THEME_PREFIX = 'inherits-'
const DAILY_MENU_LABEL = 'Menu del dia'

function getArgentinaDateValue(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))

  return `${values.year}-${values.month}-${values.day}`
}

function getInheritedPresetFromThemeId(themeId) {
  if (typeof themeId !== 'string' || !themeId.startsWith(INHERITED_THEME_PREFIX)) {
    return undefined
  }

  return themeId.slice(INHERITED_THEME_PREFIX.length) || undefined
}

function getProductVideo(product) {
  return (
    product.video_url ||
    product.preview_video_url ||
    product.media_video_url ||
    product.video ||
    null
  )
}

function normalizeProductImageAnimation(value) {
  const normalized = String(value ?? '').trim()
  return ['zoom-loop', 'spin-loop', 'float-loop'].includes(normalized) ? normalized : 'none'
}

function parseProductOptionGroups(product) {
  if (!Array.isArray(product.option_groups)) {
    return []
  }

  return product.option_groups
    .map((group) => {
      const options = Array.isArray(group?.options)
        ? group.options
            .map((option) => ({
              id: option?.id || null,
              value: String(option?.value || option?.productId || option?.label || '').trim(),
              productId: option?.productId || null,
              label: String(option?.label || '').trim(),
              price: Number(option?.price || 0),
              image: String(option?.image || '').trim(),
              video: String(option?.video || '').trim(),
              subtitle: String(option?.subtitle || '').trim(),
              tag: String(option?.tag || '').trim(),
            }))
            .filter((option) => option.label && option.value)
        : []

      if (!String(group?.title || '').trim() || options.length === 0) {
        return null
      }

      const selection = group?.selection === 'multiple' ? 'multiple' : 'single'
      const maxSelect =
        selection === 'multiple'
          ? group?.maxSelect && Number(group.maxSelect) > 0
            ? Number(group.maxSelect)
            : null
          : 1

      return {
        id: group?.id || `${String(group?.title || 'grupo').toLowerCase().replace(/\s+/g, '-')}`,
        title: String(group.title).trim(),
        required: Boolean(group?.required),
        selection,
        minSelect: Number(group?.minSelect || 0),
        maxSelect,
        // `kind` y `day` marcan los grupos que representan un dia de la semana,
        // para que el menu los muestre como planificador en vez de lista de chips.
        kind: String(group?.kind || '').trim() || undefined,
        cantidadPorSeleccion: group?.kind === 'cantidades' ? group.cantidadPorSeleccion : undefined,
        day: String(group?.day || '').trim() || undefined,
        display: String(group?.display || '').trim() || undefined,
        // Opciones que son el precio completo de cada presentacion (Docena, Media
        // docena): se muestra el precio final y no la diferencia sobre el base.
        precioFinal: group?.precioFinal === true ? true : undefined,
        options,
      }
    })
    .filter(Boolean)
}

function getPizzeriaFallbackImage(accountId, product, index) {
  if (!['la-esquina', 'laesquina', 'laesquinacba'].includes(accountId)) {
    return null
  }

  const category = String(product.category ?? '').toLowerCase()

  if (category.includes('pizza')) return '/dishes/pizza.jpg'
  if (category.includes('empanada')) return '/dishes/bruschetta.jpg'
  if (category.includes('hamburg')) return '/dishes/hero-steak.jpg'
  if (category.includes('bebida')) return '/dishes/lemonade.jpg'

  return fallbackImages[index % fallbackImages.length]
}

function getBurgerFallbackImage(accountId, product, index) {
  if (!['burguer', 'burger', 'brasa', 'el-club', 'blue-burger'].includes(accountId)) {
    return null
  }

  const category = String(product.category ?? '').toLowerCase()

  if (category.includes('bebida')) return '/burger/drink.svg'
  if (category.includes('postre')) return '/burger/dessert.svg'
  if (category.includes('combo')) return '/burger/burger-2.svg'
  if (category.includes('entrada')) return '/burger/burger-3.svg'
  if (category.includes('hamburg') || category.includes('burger')) {
    return `/burger/burger-${(index % 3) + 1}.svg`
  }

  return `/burger/burger-${(index % 3) + 1}.svg`
}

// Categorias que por defecto son adicionales/opcionales de un producto (salsas,
// guarniciones, etc.) y no deberian aparecer como seccion propia en la barra del
// menu, salvo que el restaurante las marque como visibles desde el dashboard.
const ADDON_CATEGORY_PATTERN = /salsa|guarnicion|aderezo|adicional|topping|acompanamiento/

function normalizeMenuCategoryKey(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
}

// Categorias de producto que corresponden al "menu del dia" (especial, gourmet,
// saludable, diario, del dia). El menu del dia real se sirve por la carga diaria
// por fecha; los productos que quedan en estas categorias suelen ser del dia
// anterior, por eso se excluyen del menu.
function isDailyMenuProductCategory(label) {
  const key = normalizeMenuCategoryKey(label)
  return /\bmenu\b/.test(key) && /(del dia|diario|de hoy|salud|gourmet|especial)/.test(key)
}

// Aplica la configuracion de categorias del dashboard
// (restaurant_menu_presentations.theme_overrides.menuCategories): NO elimina
// categorias, solo marca cuales se ocultan de la BARRA de categorias
// (hiddenFromBar) y respeta el orden elegido. Los productos/secciones del menu
// siguen intactos (y el agente no usa esto). Sin config, oculta de la barra por
// defecto las categorias que parecen adicionales (salsas/guarniciones/etc.).
function applyMenuCategoryConfig(categories, config) {
  const list = Array.isArray(categories) ? categories.slice() : []
  const configList = Array.isArray(config) ? config : null

  if (!configList || !configList.length) {
    return list.map((cat) => ({
      ...cat,
      hiddenFromBar: ADDON_CATEGORY_PATTERN.test(normalizeMenuCategoryKey(cat?.label ?? cat?.id)),
    }))
  }

  const byKey = new Map()
  configList.forEach((entry, index) => {
    const key = normalizeMenuCategoryKey(entry?.key ?? entry?.label)
    if (key && !byKey.has(key)) {
      byKey.set(key, { visible: entry?.visible !== false, order: index })
    }
  })

  return list
    .map((cat, index) => {
      const key = normalizeMenuCategoryKey(cat?.label ?? cat?.id)
      const cfg = byKey.get(key)
      const configured = cfg != null
      const hiddenFromBar = configured ? !cfg.visible : ADDON_CATEGORY_PATTERN.test(key)
      const order = configured ? cfg.order : configList.length + index
      // Marca que el orden lo eligio el local. Las plantillas que traen un orden
      // propio (la pizzeria ordena pizzas/empanadas/bebidas) lo usan para no
      // pisar lo que se configuro desde el dashboard.
      return { cat: { ...cat, hiddenFromBar, ordenElegido: true }, order, index }
    })
    .sort((a, b) => a.order - b.order || a.index - b.index)
    .map((entry) => entry.cat)
}

export class SupabaseMenuRepository {
  constructor(config) {
    this.config = config
  }

  async getMenuByAccountId(accountId, { app = false } = {}) {
    const restaurant = await this.fetchRestaurant(accountId)

    if (!restaurant) {
      return null
    }

    const sliders = app ? (await this.cargarConfigVitrina()).sliders : []
    const [products, presentationConfig, loyalty, stockAvailability, dailyMenu, mercadoPagoHabilitado, tarjetaHabilitada] =
      await Promise.all([
        this.fetchProducts(restaurant.id, { app, sliders }),
        this.fetchPresentationConfig(restaurant.id),
        this.fetchLoyaltyProgram(restaurant.id),
        this.fetchStockAvailability(restaurant.id),
        this.fetchDailyMenu(restaurant.id),
        this.fetchMercadoPagoHabilitado(restaurant.id),
        this.fetchTarjetaHabilitada(restaurant.id),
      ])

    if (presentationConfig?.isDeleted) {
      return null
    }

    // Opt-in por local (theme.ordenDeCarga): los productos salen en el orden en que se cargaron,
    // no alfabetico. Para cartas que siguen un orden propio, como la de un flyer.
    if (presentationConfig?.theme?.ordenDeCarga === true && Array.isArray(products)) {
      products.sort((x, y) => String(x.created_at || '').localeCompare(String(y.created_at || '')))
    }

    this.accountIdForFallback =
      presentationConfig?.theme?.inheritPreset || presentationConfig?.layout || restaurant.slug
    const stockByProductId = new Map(stockAvailability.map((entry) => [entry.product_id, entry]))
    // Productos ocultos del menu digital (solo pedidos manuales del dashboard).
    // Contrato con el dashboard: restaurants.horarios._settings.hiddenProducts.
    const hiddenIds = Array.isArray(restaurant?.horarios?._settings?.hiddenProducts)
      ? new Set(restaurant.horarios._settings.hiddenProducts.map(String))
      : null
    // Productos que solo se venden algunos dias ("De lunes a jueves" en la
    // descripcion): fuera de esos dias no aparecen, y su cartel de promo
    // tampoco (shared/diasDisponibles.js). El pedido igual lo frena el servidor.
    const fueraDeDia = new Set(
      products.filter((product) => !productoDisponibleHoy(product)).map((product) => String(product.id)),
    )
    // Promos con dias y horario propios (Menu > Promociones del panel): fuera de
    // su momento no aparecen. El pedido igual lo frena el servidor.
    for (const promo of normalizarPromociones(presentationConfig?.theme?.promociones)) {
      if (!promoEnHorario(promo)) fueraDeDia.add(promo.productoId)
    }
    const promosHeladeria = presentationConfig?.theme?.heladeria?.promos
    if (fueraDeDia.size && Array.isArray(promosHeladeria)) {
      presentationConfig.theme.heladeria = {
        ...presentationConfig.theme.heladeria,
        promos: promosHeladeria.filter((promo) => !fueraDeDia.has(String(promo?.productoId || ''))),
      }
    }
    const visibleProducts = products.filter(
      (product) => !fueraDeDia.has(String(product.id)) && !(hiddenIds && hiddenIds.has(String(product.id))),
    )
    const productById = new Map(visibleProducts.map((product) => [product.id, product]))
    const allRegularCategories = this.groupProductsByCategory(
      visibleProducts,
      stockByProductId,
      Boolean(restaurant.stock_strict_mode),
    )
    // Heladeria con carta propia (heladeria.carta): solo los envases y las
    // promos preguntan los gustos. Las demas categorias con precio (palitos,
    // potes, congelados) se piden tal cual: la regla de forma del catalogo las
    // marca a todas como "piden eleccion" y cada una abria el selector de
    // sabores.
    if (presentationConfig?.theme?.heladeria?.carta === true) {
      for (const category of allRegularCategories) {
        if (/formato|tamano|tamaño|promo|oferta|combo/i.test(String(category?.label ?? ''))) continue
        for (const item of category.items ?? []) item.pideEleccion = false
      }
    }
    // El "menu del dia" (especial/gourmet/saludable/diario) se sirve desde la
    // carga diaria por fecha (dailyMenuCategory, RPC). Los productos que quedan
    // en esas categorias en la tabla products son del dia anterior (stale), asi
    // que se excluyen del menu para no mostrar el menu del dia viejo.
    const regularCategories = allRegularCategories.filter(
      (category) => !isDailyMenuProductCategory(category?.label),
    )
    // El menu del dia es de restaurantes. Una panaderia vende lo mismo todos
    // los dias: si le quedaron platos cargados de una prueba, no tienen por que
    // aparecerle al cliente como "menu del dia".
    const usaMenuDelDia = rubroDelMenu(restaurant.horarios, restaurant.business_type).menuDelDia
    // El plato del dia que se armo con un producto existente trae SUS datos:
    // opcionales/adicionales, foto, video. Se buscan aunque ese producto no se
    // vea en la carta (apagado, oculto del menu digital o fuera de dia): es lo
    // normal ocultarlo para que no aparezca dos veces, y asi el plato del dia
    // perdia sus opcionales. Si se puede pedir lo decide el plato del dia, no
    // el producto.
    const productosDelDia = usaMenuDelDia
      ? await this.productosVinculadosAlDia(restaurant.id, dailyMenu, productById)
      : productById
    const dailyMenuCategory = usaMenuDelDia
      ? this.mapDailyMenuCategory(
        dailyMenu,
        productosDelDia,
        stockByProductId,
        Boolean(restaurant.stock_strict_mode),
        // El horario en que se puede pedir (Babson: menu diario nocturno).
        leerHorarioMenuDelDia(restaurant.horarios),
        // Y el nombre con el que lo ve el cliente ("Menú nocturno").
        nombreMenuDelDia(restaurant.horarios),
      )
      : null
    // Todas las categorias siguen en el payload (secciones/productos intactos);
    // solo se marca hiddenFromBar para que el cliente las saque de la BARRA.
    const orderedRegularCategories = applyMenuCategoryConfig(
      regularCategories,
      presentationConfig?.theme?.menuCategories,
    )
    const categories = dailyMenuCategory
      ? [dailyMenuCategory, ...orderedRegularCategories]
      : orderedRegularCategories

    // Productos de "Adicionales" y "Bebidas" para el carrito. Se toman de
    // regularCategories (antes de ocultar del bar) para que sigan disponibles en
    // el checkout aunque la categoria no aparezca en la barra del menu.
    const findCategoryItems = (matcher) => {
      const category = regularCategories.find((cat) => matcher(normalizeMenuCategoryKey(cat?.label)))
      return category ? category.items.filter((item) => item?.availableForOrder !== false) : []
    }
    const cartAddonItems = findCategoryItems((key) => key.includes('adicional'))
    const cartBeverageItems = regularCategories
      .filter((cat) => normalizeMenuCategoryKey(cat?.label).includes('bebida'))
      .flatMap((cat) => cat.items.filter((item) => item?.availableForOrder !== false))
    // Los EXTRAS DE UN HELADO (salsas, cucurucho extra, tacita...): categoria
    // "Extras del helado". No van al carrito ni a la carta: se ofrecen en un paso
    // propio del armador. Cada uno es un producto del panel, asi que se apaga con
    // su interruptor (por stock) y deja de ofrecerse.
    const adicionalesDeHelado = findCategoryItems((key) => key.includes('extras del helado')).map((item) => ({
      ...item,
      // Se suman al pedido tal cual: no piden sabores ni son sabores.
      pideEleccion: false,
      soloEleccion: false,
    }))

    const businessLocation = normalizeBusinessLocation(restaurant.horarios)

    // ¿El local tiene codigos de descuento de sus campañas para canjear? Con eso el checkout
    // muestra el campo "Código de descuento" (shared/codigoDescuento.js). Si falla, no se muestra.
    const tieneCodigosDescuento = await this.request(
      `/codigos_descuento?restaurant_id=eq.${restaurant.id}&usado_at=is.null&vence_at=gte.${encodeURIComponent(new Date().toISOString())}&select=id&limit=1`,
    )
      .then((filas) => Boolean(filas?.[0]))
      .catch(() => false)

    const ordering = getBusinessOpenStatus(restaurant.horarios)
    const orderTakingPaused = restaurant.horarios?._settings?.orderTakingPaused === true

    return {
      accountId: restaurant.slug,
      accountName: restaurant.name,
      // Al confirmar, el menu manda al cliente al WhatsApp del local. Para no
      // abrir una pestaña que no va a ningun lado, necesita saber ANTES de
      // mandar el pedido si hay numero. Va el dato, no el numero.
      tieneWhatsappDelLocal: Boolean(String(restaurant.phone || '').replace(/\D/g, '')),
      tieneCodigosDescuento,
      // Aviso del local sobre el menu abierto (horarios._settings.menuAviso): por ejemplo, demoras por un temporal.
      aviso: String(restaurant.horarios?._settings?.menuAviso ?? '').replace(/\s+/g, ' ').trim().slice(0, 240) || null,
      table_experience_enabled: restaurant.table_experience_enabled === true,
      // Que se muestra en la pantalla de la mesa (shared/mesaQr.js).
      mesaQr: opcionesMesaQr(restaurant.horarios?._settings, restaurant),
      table_welcome_text: restaurant.table_welcome_text || '',
      qr_background_url: restaurant.qr_background_url || null,
      review_google_url: restaurant.review_google_url || null,
      feedback_enabled: restaurant.feedback_enabled !== false,
      allow_item_payment: restaurant.allow_item_payment !== false,
      allow_split_bill: restaurant.allow_split_bill !== false,
      // Si el envio lo paga el local, al cliente se le muestra gratis.
      envioGratis: envioLoPagaElLocal(restaurant.horarios?._settings),
      // Envio gratis solo desde un monto de comida (debajo lo paga el cliente).
      envioGratisDesde: montoEnvioGratis(restaurant.horarios?._settings),
      deliveryFee: envioLoPagaElLocal(restaurant.horarios?._settings) ? 0 : Number(restaurant.delivery_fee ?? 0),
      deliveryZones:
        restaurant.horarios?._settings?.deliveryZonesEnabled === true
          ? (restaurant.horarios?._settings?.deliveryZones ?? []).map((zona) =>
              envioLoPagaElLocal(restaurant.horarios?._settings) ? { ...zona, fee: 0 } : zona,
            )
          : [],
      deliveryZonesEnabled: restaurant.horarios?._settings?.deliveryZonesEnabled === true,
      // Delivery propio pero sale en capta.ar: el cliente que viene de la app usa estas zonas
      // (las de Capta). El resto ve las de siempre (shared/captaSoloApp.js).
      ...(captaSoloApp(restaurant.horarios?._settings)
        ? { captaSoloApp: true, deliveryZonesApp: zonasDeLaApp(restaurant.horarios?._settings) }
        : {}),
      // Regala el envio en su menu pero no en capta.ar: el cliente de la app ve los precios reales
      // (shared/captaSoloApp.js menuParaLaApp).
      ...(envioClienteEnLaApp(restaurant.horarios?._settings)
        ? {
            envioClienteEnLaApp: true,
            deliveryZonesConEnvio:
              restaurant.horarios?._settings?.deliveryZonesEnabled === true ? restaurant.horarios?._settings?.deliveryZones ?? [] : [],
            deliveryFeeConEnvio: Number(restaurant.delivery_fee ?? 0),
          }
        : {}),
      city: restaurant.city || '',
      province: businessLocation.province,
      localLocation: businessLocation.coordinates,
      currency: 'USD',
      locale: 'es',
      // Que puede cobrar este local. El menu ofrecia siempre las tres formas,
      // estuvieran configuradas o no: el cliente elegia transferencia y no
      // tenia adonde transferir. El efectivo siempre esta.
      pagos: {
        efectivo: true,
        // La decide el interruptor de Ajustes, no tener un alias cargado
        // (shared/transferencia.js): apagarla y dejar los datos es lo normal.
        transferencia: datosDeTransferencia(restaurant),
        transferenciaManual: app && !mercadoPagoHabilitado && Boolean(datosDeTransferencia(restaurant)),
        // Un local puede tener Mercado Pago conectado (para verificar las
        // transferencias que le entran) y aun asi no querer cobrar por Mercado
        // Pago en el menu: horarios._settings.menuSinMercadoPago. Apaga las dos
        // puertas, Mercado Pago y tarjeta, que son el mismo cobro.
        // horarios._settings.menuSinBotonMercadoPago apaga SOLO el boton "Mercado
        // Pago" y deja la tarjeta cobrada dentro del menu (Copetin: efectivo,
        // transferencia o tarjeta).
        mercadoPago:
          mercadoPagoHabilitado === true &&
          restaurant.horarios?._settings?.menuSinMercadoPago !== true &&
          restaurant.horarios?._settings?.menuSinBotonMercadoPago !== true,
        // Tarjeta cobrada dentro del menu: solo con la cuenta vinculada, que es
        // la que trae la public key para tokenizarla.
        tarjeta: tarjetaHabilitada === true && restaurant.horarios?._settings?.menuSinMercadoPago !== true,
      },
      // Un local puede no ofrecer retiro en el menu: solo delivery
      // (horarios._settings.menuSinRetiro, Bruder). El menu esconde la opcion y
      // el pedido la rechaza igual (supabaseOrderRepository).
      entrega: {
        retiro: restaurant.horarios?._settings?.menuSinRetiro !== true,
      },
      presentationConfig,
      categories,
      cartAddonItems,
      cartBeverageItems,
      adicionalesDeHelado,
      dailyMenu: usaMenuDelDia ? dailyMenu : null,
      loyalty,
      businessHours: restaurant.horarios ?? null,
      // "Pedir para más tarde" con el local cerrado (shared/pedidoProgramado.js):
      // el menu arma los horarios con businessHours y este anticipo. El servidor
      // vuelve a validar el que llega.
      // Pausado ("no toma pedidos por ahora") tampoco toma programados.
      programados: aceptaProgramados(restaurant.horarios) && !orderTakingPaused
        ? { anticipo: anticipoDelLocal(restaurant.tiempo_entrega) }
        : null,
      // Que tipo de negocio es. De aca salen las palabras de la pantalla: un
      // kiosco no tiene "menu" ni "platos". El armado del pedido no cambia.
      rubro: rubroDelMenu(restaurant.horarios, restaurant.business_type).id,
      categoriaCatalogo: categoriaDeVitrina({
        captaCategoria: restaurant.horarios?._settings?.captaCategoria,
        rubro: restaurant.horarios?._settings?.rubro,
        businessType: restaurant.business_type,
        plantilla: presentationConfig?.layout,
      }),
      ordering: orderTakingPaused
        ? {
            ...ordering,
            isOpen: false,
            paused: true,
            message:
              restaurant.horarios?._settings?.orderTakingPauseMessage ||
              'El local no esta tomando pedidos por ahora. Podes volver a intentar mas tarde.',
          }
        : ordering,
    }
  }

  /**
   * Los locales que reparten con Capta, para la vitrina de Capta Delivery.
   *
   * Es una pantalla publica y abierta: sale SOLO lo que hace falta para elegir
   * un local (nombre, ciudad, foto, si esta abierto, cuanto tarda y desde
   * cuanto sale el envio). Nada de telefonos, mails, tokens ni ajustes.
   *
   * Quien se muestra lo decide el servidor (shared/vitrinaCapta.js): si un
   * local no entra en esta lista, no hay forma de que aparezca en la pantalla.
   */
  async cargarConfigVitrina() {
    if (configDeLaVitrina.valor && Date.now() - configDeLaVitrina.at < 60 * 1000) return configDeLaVitrina.valor
    try {
      const filas = await this.request('/capta_vitrina_config?id=eq.1&select=config')
      configDeLaVitrina = { at: Date.now(), valor: aplicarConfigVitrina(filas?.[0]?.config ?? null) }
    } catch {
      // Sin la tabla o sin conexion: se queda lo ultimo aplicado.
      configDeLaVitrina = { at: Date.now() - 50 * 1000, valor: configDeLaVitrina.valor ?? aplicarConfigVitrina(null) }
    }
    return configDeLaVitrina.valor
  }

  /** Los productos que eligio el admin para "Explora" (capta_ajustes 'vitrina_destacados'), un minuto en memoria. */
  async cargarDestacadosVitrina() {
    if (destacadosDeLaVitrina.valor && Date.now() - destacadosDeLaVitrina.at < 60 * 1000) return destacadosDeLaVitrina.valor
    try {
      const filas = await this.request('/capta_ajustes?clave=eq.vitrina_destacados&select=valor')
      const ids = filas?.[0]?.valor?.productos
      destacadosDeLaVitrina = { at: Date.now(), valor: Array.isArray(ids) ? ids.map(String).slice(0, 30) : [] }
    } catch {
      destacadosDeLaVitrina = { at: Date.now() - 50 * 1000, valor: destacadosDeLaVitrina.valor ?? [] }
    }
    return destacadosDeLaVitrina.valor
  }

  async listarVitrinaCapta() {
    // Antes de armar la lista: los nombres de las categorias salen de la configuracion.
    const config = await this.cargarConfigVitrina()
    const restaurantes = await this.request(
      '/restaurants?select=id,name,slug,city,business_type,horarios,hace_delivery,tiempo_entrega&limit=500',
    )
    // Los de Capta Delivery y los de delivery propio que salen igual en la app: a esos se los mira
    // como de Capta (zonas de Capta incluidas), que es como se van a cotizar sus pedidos de la app.
    const candidatos = restaurantes
      .filter((r) => ajustesDelLocal(r.horarios).deliveryCapta === true || captaSoloApp(ajustesDelLocal(r.horarios)))
      .map((r) => ({ ...r, horarios: horariosDelPedido(r.horarios, true) }))

    if (!candidatos.length) {
      return { locales: [], ciudades: [], config }
    }

    const enLista = `in.(${candidatos.map((r) => `"${r.id}"`).join(',')})`
    const [presentaciones, productos, medidos] = await Promise.all([
      this.request(
        `/restaurant_menu_presentations?restaurant_id=${enLista}&select=restaurant_id,layout,theme_id,hero_image_url,branding_wordmark,theme_overrides`,
      ).catch(() => []),
      // Alcanza con saber si tiene algo cargado: un local con el menu vacio no
      // se muestra, porque el cliente entraria a una pantalla sin nada.
      //
      // Una consulta por local y con limit=1. Antes era UNA para todos y la
      // base corta en 1000 filas: los locales con mas productos se comian el
      // cupo y los demas (La Argenta) quedaban afuera de la vitrina como si no
      // tuvieran menu.
      Promise.all(
        candidatos.map((r) =>
          this.request(`/products?restaurant_id=eq.${r.id}&available=eq.true&select=restaurant_id&limit=1`).catch(() => []),
        ),
      ).then((filas) => filas.flat()),
      tiemposMedidos(this.config.dashboardUrl),
    ])

    const presentacionPorId = new Map(
      (Array.isArray(presentaciones) ? presentaciones : []).map((fila) => [fila.restaurant_id, fila]),
    )
    const conMenu = new Set((Array.isArray(productos) ? productos : []).map((fila) => fila.restaurant_id))

    const locales = candidatos
      .filter((r) => localVisibleEnVitrina(r, { conMenu: conMenu.has(r.id) }))
      // Un menu borrado sigue existiendo en la base: no se muestra.
      .filter((r) => presentacionPorId.get(r.id)?.theme_id !== DELETED_MENU_THEME_ID)
      .map((r) => {
        const ajustes = ajustesDelLocal(r.horarios)
        const presentacion = presentacionPorId.get(r.id) ?? {}
        const estado = getBusinessOpenStatus(r.horarios)
        // "No toma pedidos por ahora" es lo mismo que cerrado para el cliente.
        const pausado = ajustes.orderTakingPaused === true || Boolean(pausaDeLaApp(Date.now(), r.slug))
        const categoria = categoriaDeVitrina({
          captaCategoria: ajustes.captaCategoria,
          rubro: ajustes.rubro,
          businessType: r.business_type,
          plantilla: presentacion.layout,
        })
        const imagenes = imagenesDeVitrina(r.slug, { ajustes, presentacion })
        const tiempo = tiempoParaVitrina(medidos?.tiempos?.[r.id], r.tiempo_entrega)
        const calificacion = medidos?.calificaciones?.[r.id]
        // Cerrado pero toma pedidos programados: la tarjeta invita a dejarlo
        // para mas tarde en vez de decir solo "Cerrado".
        const programable =
          !pausado &&
          estado.isOpen === false &&
          aceptaProgramados(r.horarios) &&
          turnosParaProgramar(r.horarios, new Date(), { anticipo: anticipoDelLocal(r.tiempo_entrega) }).length > 0

        return {
          slug: r.slug,
          nombre: r.name,
          ciudad: r.city || '',
          categoria,
          categoriaNombre: nombreDeCategoria(categoria),
          abierto: pausado ? false : estado.isOpen !== false,
          pausado,
          horarioDeHoy: estado.scheduleText || '',
          proximaApertura: estado.nextOpenText || '',
          tiempo: tiempo.texto,
          // El tiempo sale de las entregas reales, no de lo que dice el local.
          tiempoMedido: tiempo.medido,
          programable,
          calificacion:
            calificacion && Number(calificacion.cantidad) >= 5
              ? { promedio: Number(calificacion.promedio), cantidad: Number(calificacion.cantidad) }
              : null,
          // El cartel de "Promos de hoy" (lo carga Capta desde su panel).
          promo: promoVigente(ajustes.captaPromo),
          envioDesde: envioDesde(normalizeDeliveryZones(ajustes.deliveryZones)),
          portada: imagenes.portada,
          logo: imagenes.logo,
          color: imagenes.color,
        }
      })
      // Primero los que estan abiertos: es lo que el cliente puede pedir ahora.
      .sort((a, b) => Number(b.abierto) - Number(a.abierto) || a.nombre.localeCompare(b.nombre))

    const porCiudad = new Map()
    for (const local of locales) {
      if (!local.ciudad) continue
      porCiudad.set(local.ciudad, (porCiudad.get(local.ciudad) ?? 0) + 1)
    }
    const ciudades = [...porCiudad.entries()]
      .map(([nombre, locales]) => ({ nombre, locales }))
      .sort((a, b) => b.locales - a.locales || a.nombre.localeCompare(b.nombre))

    return { locales, ciudades, config }
  }

  /**
   * Buscar productos en TODOS los locales de la vitrina (de esa ciudad). Sale
   * solo lo que el cliente podria pedir: locales que estan en la vitrina,
   * productos disponibles, con precio, que se venden hoy y que no son
   * adicionales ni estan ocultos (shared/busquedaProductos.js ordena).
   */
  async buscarEnVitrina(q, ciudad = '') {
    const texto = String(q ?? '').trim().slice(0, 60)
    if (normalizarTexto(texto).length < 2) return { productos: [] }

    if (!productosDeLaVitrina.datos || Date.now() - productosDeLaVitrina.at > 60 * 1000) {
      const { locales } = await this.listarVitrinaCapta()
      const porSlug = new Map(locales.map((l) => [l.slug, l]))
      const slugs = [...porSlug.keys()]
      if (!slugs.length) return { productos: [] }
      const restaurantes = await this.request(
        `/restaurants?slug=in.(${slugs.map((s) => `"${s}"`).join(',')})&select=id,slug,horarios,stock_strict_mode`,
      )
      const localPorId = new Map()
      const ocultosPorId = new Map()
      const conStockEstricto = []
      for (const r of restaurantes) {
        if (r.stock_strict_mode) conStockEstricto.push(r.id)
        const local = porSlug.get(r.slug)
        if (!local) continue
        localPorId.set(r.id, local)
        const ocultos = r.horarios?._settings?.hiddenProducts
        ocultosPorId.set(r.id, new Set(Array.isArray(ocultos) ? ocultos.map(String) : []))
      }
      const ids = [...localPorId.keys()]
      const productos = ids.length
        ? await this.requestAll(
            `/products?restaurant_id=in.(${ids.map((id) => `"${id}"`).join(',')})&or=(available.eq.true,capta_launch_exclusive.eq.true)&select=id,restaurant_id,name,description,price,category,image_url,aliases,destacado,available,capta_launch_exclusive&order=id.asc`,
          )
        : []
      // Sin stock no se muestra: en los locales que controlan el stock, un producto
      // con stock cargado y cero disponible no se puede pedir (mismo criterio que
      // availableForOrder del menu del local).
      const sinStock = new Set()
      await Promise.all(
        conStockEstricto.map(async (restaurantId) => {
          const filas = await this.fetchStockAvailability(restaurantId).catch(() => [])
          for (const fila of Array.isArray(filas) ? filas : []) {
            if (fila?.is_stock_tracked && Number(fila.max_available ?? 0) <= 0) sinStock.add(fila.product_id)
          }
        }),
      )
      const vendibles = (Array.isArray(productos) ? productos : []).filter(
        (p) =>
          !sinStock.has(p.id) &&
          Number(p.price) > 0 &&
          !ocultosPorId.get(p.restaurant_id)?.has(String(p.id)) &&
          // En un supermercado los aderezos se venden como productos individuales.
          (localPorId.get(p.restaurant_id)?.categoria === 'super' ||
            !ADDON_CATEGORY_PATTERN.test(normalizeMenuCategoryKey(p.category))) &&
          productoDisponibleHoy(p),
      )
      productosDeLaVitrina = { at: Date.now(), datos: { vendibles, localPorId } }
    }

    const { vendibles, localPorId } = productosDeLaVitrina.datos
    const ciudadBuscada = normalizarTexto(ciudad)
    const sliders = (await this.cargarConfigVitrina()).sliders
    const ofertas = preciosDeSliders(sliders, ofertaDiariaVigente(await this.cargarAgendaOferta()))
    const deLaCiudad = ciudadBuscada
      ? vendibles.filter((p) => normalizarTexto(localPorId.get(p.restaurant_id)?.ciudad) === ciudadBuscada)
      : vendibles
    const encontrados = buscarProductos(deLaCiudad.filter((p) => productoVisibleEnCanal(p, { app: true, sliders })), texto, {
      abierto: (p) => localPorId.get(p.restaurant_id)?.abierto === true,
      // El rubro del local: "helado" trae los productos de las heladerias.
      rubro: (p) => localPorId.get(p.restaurant_id)?.categoria || '',
    })

    return { productos: this.presentarProductos(encontrados, localPorId, ofertas) }
  }

  /**
   * Los productos que el cliente marco con el corazon ("Guardados"), con el precio y el estado de hoy.
   * Lo que ya no se puede pedir (sin stock, oculto, local fuera de la vitrina) no vuelve: la pantalla
   * avisa cuantos faltan.
   */
  async productosGuardados(ids) {
    const pedidos = idsDeProductos(String(ids ?? '').split(','))
    if (!pedidos.length) return { productos: [] }
    await this.buscarEnVitrina('xx') // deja listo el catalogo de la vitrina
    const datos = productosDeLaVitrina.datos
    if (!datos) throw new Error('CATALOGO_NO_DISPONIBLE')
    const sliders = (await this.cargarConfigVitrina()).sliders
    const ofertas = preciosDeSliders(sliders, ofertaDiariaVigente(await this.cargarAgendaOferta()))
    const porId = new Map(datos.vendibles.map((p) => [String(p.id).toLowerCase(), p]))
    const encontrados = pedidos.map((id) => porId.get(id)).filter((p) => p && productoVisibleEnCanal(p, { app: true, sliders }))
    return { productos: this.presentarProductos(encontrados, datos.localPorId, ofertas) }
  }

  presentarProductos(productos, localPorId, ofertas) {
    return productos.map((p) => {
        const local = localPorId.get(p.restaurant_id)
        return {
          id: p.id,
          nombre: p.name,
          descripcion: String(p.description || '').slice(0, 140),
          precio: precioConOferta(Number(p.price), ofertas.get(String(p.id)), p.capta_launch_exclusive === true),
          precioHabitual: p.capta_launch_exclusive !== true && precioConOferta(Number(p.price), ofertas.get(String(p.id))) < Number(p.price) ? Number(p.price) : null,
          porcentajeDescuento: ofertas.get(String(p.id))?.porcentaje ?? null,
          foto: p.image_url || null,
          local: {
            slug: local.slug,
            nombre: local.nombre,
            abierto: local.abierto,
            programable: local.programable,
            proximaApertura: local.proximaApertura,
            tiempo: local.tiempo,
            logo: local.logo,
            color: local.color,
          },
        }
      })
  }

  /**
   * "Explora": productos con foto de distintos comercios de la vitrina, para el
   * slider de la pantalla principal. Sale solo lo que el cliente podria pedir
   * (mismo filtro que la busqueda).
   *
   * Prioridad: lo que el comercio marco como destacado, despues el resto con
   * foto. Se reparte entre comercios (maximo 2 por comercio, 3 si son
   * destacados) y se mezcla por dia, para que no salgan siempre los mismos ni
   * un solo comercio se coma el slider. Abiertos primero.
   */
  async cargarAgendaOferta() {
    if (Date.now() - agendaDeLaVitrina.at < 30000) return agendaDeLaVitrina.valor
    try {
      const filas = await this.request(RUTA_AGENDA_OFERTAS)
      const valor = leerAgendaOferta(filas?.[0]?.valor)
      agendaDeLaVitrina = { at: Date.now(), valor }
    } catch {
      // Mantener lo último leído ante una interrupción breve de la base.
      agendaDeLaVitrina.at = Date.now() - 20000
    }
    return agendaDeLaVitrina.valor
  }

  async slidersVitrina(ciudad = '') {
    const config = await this.cargarConfigVitrina()
    const [cuposFilas, agendaOferta] = await Promise.all([
      this.cargarCuposLanzamiento(config.sliders),
      this.cargarAgendaOferta(),
    ])
    const cupos = new Map(cuposFilas.map(c => [c.producto_id, c]))
    const diaria = ofertaDiariaVigente(agendaOferta)
    const agenda = agendaOferta ? { agendaOferta: agendaOferta.map(p => p?.productoId ?? null) } : {}
    const activos = normalizarSliders(config.sliders).filter((s) => s.activo && s.productos.length > 0)
    if (!activos.length && !diaria) return { sliders: [], ...agenda }
    await this.buscarEnVitrina('xx')
    const cache = productosDeLaVitrina.datos
    if (!cache) return { sliders: [], ...agenda }
    const porId = new Map(cache.vendibles.map((p) => [String(p.id), p]))
    const ciudadPedida = normalizarTexto(ciudad)
    const ofertaPorProducto = preciosDeSliders(config.sliders, diaria)
    const presentar = (productoId, sliderId, regla) => {
      const p = porId.get(productoId)
      const local = p && cache.localPorId.get(p.restaurant_id)
      if (!p || !local || (p.capta_launch_exclusive === true && sliderId !== 'lanzamiento') || !productoVisibleEnCanal(p, { app: true, sliders: config.sliders }) || (ciudadPedida && normalizarTexto(local.ciudad) !== ciudadPedida)) return null
      const habitual = Number(p.price)
      const precio = precioConOferta(habitual, regla, p.capta_launch_exclusive === true)
      const promocion = p.capta_launch_exclusive !== true && precio < habitual
      const foto = p.image_url || (/helad|formato.?tama/i.test(`${p.category || ''} ${p.name || ''}`) ? '/gelato/flavor-fresa.png' : local.logo || null)
      return { id: p.id, nombre: p.name, foto, precio, agotado: cupos.get(p.id)?.agotado === true,
        ofertaAgendable: promocion || (p.capta_launch_exclusive === true && regla != null),
        precioHabitual: promocion ? habitual : null, porcentajeDescuento: promocion ? regla?.porcentaje ?? null : null, local: { slug: local.slug, nombre: local.nombre, abierto: local.abierto,
        programable: local.programable, proximaApertura: local.proximaApertura, tiempo: local.tiempo, logo: local.logo, color: local.color } }
    }
    const programada = diaria ? presentar(diaria.productoId, 'oferta-diaria', ofertaPorProducto.get(diaria.productoId)) : null
    const sliders = activos.map(s => ({
      id: s.id, titulo: s.titulo,
      productos: s.productos.map(e => {
        const regla = e.productoId === diaria?.productoId ? ofertaPorProducto.get(e.productoId)
          : e.porcentaje != null ? { porcentaje: e.porcentaje } : e.precio
        return presentar(e.productoId, s.id, regla)
      }).filter(Boolean),
    })).filter(s => s.productos.length)
    return { ...agenda, sliders, ...(programada?.ofertaAgendable ? { ofertaProgramada: { dia: diaria.dia, producto: programada } } : {}) }
  }

  async cargarCuposLanzamiento(sliders) {
    const ids = [...limitesDeLanzamiento(sliders).keys()]
    if (!ids.length) return []
    return this.rpc('capta_cupos_lanzamiento', { p_productos: ids })
  }

  async explorarVitrina(ciudad = '', limite = 16) {
    // Carga (o reutiliza) los productos de la vitrina que guarda la busqueda.
    await this.buscarEnVitrina('xx')
    const cache = productosDeLaVitrina.datos
    if (!cache) return { productos: [] }
    const { vendibles, localPorId } = cache
    const ciudadPedida = normalizarTexto(ciudad)
    const ofertas = preciosDeSliders((await this.cargarConfigVitrina()).sliders, ofertaDiariaVigente(await this.cargarAgendaOferta()))
    const dia = new Date().toISOString().slice(0, 10)
    const mezcla = (texto) => {
      let h = 2166136261
      for (const c of String(texto)) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
      return (h >>> 0) / 4294967295
    }

    const candidatos = vendibles.filter((p) => {
      const local = localPorId.get(p.restaurant_id)
      if (!local || !p.image_url || p.capta_launch_exclusive === true) return false
      if (ciudadPedida && normalizarTexto(local.ciudad) !== ciudadPedida) return false
      return local.abierto === true || local.programable === true
    })

    const porLocal = new Map()
    for (const p of candidatos) {
      if (!porLocal.has(p.restaurant_id)) porLocal.set(p.restaurant_id, [])
      porLocal.get(p.restaurant_id).push(p)
    }
    for (const lista of porLocal.values()) {
      lista.sort(
        (a, b) => Number(b.destacado === true) - Number(a.destacado === true) || mezcla(dia + a.id) - mezcla(dia + b.id),
      )
    }

    // Una vuelta por comercio: el primero de cada uno, despues el segundo...
    const locales = [...porLocal.keys()].sort(
      (a, b) =>
        Number(localPorId.get(b).abierto) - Number(localPorId.get(a).abierto) || mezcla(dia + a) - mezcla(dia + b),
    )
    // Los que eligio el admin (Capta Delivery > Destacados), en su orden. Si alcanzan para la
    // seccion (3) salen solo ellos; si no, se completan con los automaticos para que no desaparezca.
    const fijos = []
    const idsDelAdmin = await this.cargarDestacadosVitrina()
    if (idsDelAdmin.length) {
      const porId = new Map(candidatos.map((p) => [String(p.id), p]))
      for (const id of idsDelAdmin) {
        const p = porId.get(id)
        if (p) fijos.push(p)
      }
    }
    if (fijos.length >= 3) limite = Math.max(limite, fijos.length)
    const elegidos = [...fijos]
    const yaEstan = new Set(fijos.map((p) => p.id))
    for (let ronda = 0; fijos.length < 3 && elegidos.length < limite && ronda < 3; ronda++) {
      for (const id of locales) {
        const p = porLocal.get(id)[ronda]
        if (!p || yaEstan.has(p.id)) continue
        if (ronda === 2 && p.destacado !== true) continue
        elegidos.push(p)
        if (elegidos.length >= limite) break
      }
    }

    // "Para pedir hoy": de todo el menu, lo que va con cada momento del dia (shared/inicioDinamico.js).
    // Primero lo del admin, despues lo mas tipico, mezclado por dia y a lo sumo 5 por comercio.
    const paraHoy = {}
    for (const franja of Object.keys(FRANJAS_INICIO)) {
      const cuantos = new Map()
      const lista = candidatos
        .map((p) => ({ p, va: vaConLaFranja({ nombre: p.name, categoria: p.category, rubro: localPorId.get(p.restaurant_id).categoria }, franja) }))
        .filter((x) => x.va > 0)
        .sort((a, b) =>
          Number(localPorId.get(b.p.restaurant_id).abierto) - Number(localPorId.get(a.p.restaurant_id).abierto) ||
          Number(idsDelAdmin.includes(String(b.p.id))) - Number(idsDelAdmin.includes(String(a.p.id))) ||
          b.va - a.va || mezcla(dia + a.p.id) - mezcla(dia + b.p.id))
        .filter(({ p }) => {
          const n = (cuantos.get(p.restaurant_id) ?? 0) + 1
          cuantos.set(p.restaurant_id, n)
          return n <= 5
        })
        .map((x) => x.p)
      paraHoy[franja] = this.presentarProductos(lista.slice(0, 30), localPorId, ofertas)
    }

    return {
      paraHoy,
      // El primero de la lista del admin es el "Destacado de hoy" de la pantalla principal.
      destacadoId: fijos[0] ? String(fijos[0].id) : null,
      productos: elegidos.map((p) => {
        const local = localPorId.get(p.restaurant_id)
        return {
          id: p.id,
          nombre: p.name,
          descripcion: String(p.description || '').slice(0, 100),
          precio: precioConOferta(Number(p.price), ofertas.get(String(p.id))),
          precioHabitual: precioConOferta(Number(p.price), ofertas.get(String(p.id))) < Number(p.price) ? Number(p.price) : null,
          porcentajeDescuento: ofertas.get(String(p.id))?.porcentaje ?? null,
          foto: p.image_url,
          destacado: p.destacado === true,
          local: {
            slug: local.slug,
            nombre: local.nombre,
            abierto: local.abierto,
            programable: local.programable,
            proximaApertura: local.proximaApertura,
            tiempo: local.tiempo,
            logo: local.logo,
            color: local.color,
          },
        }
      }),
    }
  }

  async fetchRestaurant(accountId) {
    const slug = this.slugify(accountId)
    const exactRows = await this.request(
      `/restaurants?slug=eq.${encodeURIComponent(slug)}&select=*&limit=1`,
    )

    if (exactRows[0]) {
      return exactRows[0]
    }

    const insensitiveRows = await this.request(
      `/restaurants?slug=ilike.${encodeURIComponent(slug)}&select=*&limit=1`,
    )

    return insensitiveRows[0] ?? null
  }

  async fetchProducts(restaurantId, { app = false, sliders = [] } = {}) {
    // De a paginas: la base corta en 1000 filas por consulta y un local con mas productos (Moli
    // express: 2.830) mostraba solo los primeros 1000. El `id` final desempata para que las paginas no
    // repitan ni se salteen filas.
    const products = await this.requestAll(
      `/products?restaurant_id=eq.${restaurantId}&${app ? 'or=(available.eq.true,capta_launch_exclusive.eq.true)' : 'available=eq.true'}&select=*&order=category.asc,name.asc,id.asc`,
    )
    return products.filter((p) => productoVisibleEnCanal(p, { app, sliders }))
  }

  async fetchStockAvailability(restaurantId) {
    try {
      return this.rpc('get_product_stock_availability', {
        p_restaurant_id: restaurantId,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (
        message.includes('get_product_stock_availability') ||
        message.includes('PGRST') ||
        message.includes('42P01') ||
        message.includes('42883')
      ) {
        return []
      }

      throw error
    }
  }

  async fetchDailyMenu(restaurantId) {
    const date = getArgentinaDateValue()

    try {
      const data = await this.rpc('get_restaurant_daily_menu_context', {
        p_restaurant_id: restaurantId,
        p_service_date: date,
      })

      return data && typeof data === 'object' ? data : { date, items: [] }
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (
        message.includes('get_restaurant_daily_menu_context') ||
        message.includes('PGRST') ||
        message.includes('42P01') ||
        message.includes('42883')
      ) {
        return { date, items: [] }
      }

      throw error
    }
  }

  async fetchPresentationConfig(restaurantId) {
    try {
      const rows = await this.request(
        `/restaurant_menu_presentations?restaurant_id=eq.${restaurantId}&select=*&limit=1`,
      )

      return this.mapPresentationConfig(rows[0] ?? null)
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (
        message.includes('restaurant_menu_presentations') ||
        message.includes('PGRST') ||
        message.includes('42P01')
      ) {
        return null
      }

      throw error
    }
  }

  // Se le puede cobrar con Mercado Pago por DOS caminos, y alcanza con uno (es
  // la misma regla que `comoCobrar` en el dashboard, que es el que cobra):
  //   * la integracion con el token que el local pego a mano, habilitada, o
  //   * la cuenta del local VINCULADA a Capta desde "Copiar link para el local".
  //
  // Antes solo se miraba la primera. Un local que vinculaba su cuenta quedaba
  // "vinculado" en el panel, el dashboard ya podia cobrarle, y su menu igual
  // nunca ofrecia Mercado Pago.
  //
  // Se piden UNICAMENTE las marcas (enabled, estado): los tokens nunca salen
  // del backend.
  async fetchMercadoPagoHabilitado(restaurantId) {
    try {
      const [integracion, vinculo] = await Promise.all([
        this.request(
          `/restaurant_payment_integrations?restaurant_id=eq.${restaurantId}&provider=eq.mercadopago&select=enabled&limit=1`,
        ),
        // Si esta consulta falla, se sigue con la integracion manual: un problema
        // con los vinculos no puede apagarle Mercado Pago a un local que lo tiene
        // cargado a mano.
        this.request(
          `/mp_vinculos?restaurant_id=eq.${restaurantId}&estado=eq.vinculado&select=estado&limit=1`,
        ).catch(() => []),
      ])
      return integracion[0]?.enabled === true || (Array.isArray(vinculo) && vinculo.length > 0)
    } catch (error) {
      // Si no se puede leer, se toma como no disponible: es preferible no
      // ofrecer un pago que despues no se puede completar.
      console.warn('No se pudo leer la integracion de Mercado Pago:', error?.message)
      return false
    }
  }

  // Tarjeta cobrada DENTRO del menu: hace falta la cuenta vinculada y su public
  // key, que es con la que el navegador tokeniza la tarjeta. Se pide solo la
  // marca de estado: los tokens nunca salen del backend.
  async fetchTarjetaHabilitada(restaurantId) {
    try {
      const filas = await this.request(
        `/mp_vinculos?restaurant_id=eq.${restaurantId}&estado=eq.vinculado&public_key=not.is.null&select=estado&limit=1`,
      )
      return Array.isArray(filas) && filas.length > 0
    } catch {
      return false
    }
  }

  async fetchLoyaltyProgram(restaurantId) {
    try {
      const [settingsRows, rewardRows] = await Promise.all([
        this.request(
          `/restaurant_loyalty_settings?restaurant_id=eq.${restaurantId}&select=*&limit=1`,
        ),
        this.request(
          `/restaurant_loyalty_rewards?restaurant_id=eq.${restaurantId}&is_active=eq.true&select=*&order=sort_order.asc,created_at.asc`,
        ),
      ])

      const productIds = rewardRows.map((row) => row.product_id).filter(Boolean)
      const productMap = productIds.length
        ? await this.fetchProductsMapByIds(productIds)
        : new Map()

      return {
        settings: mapLoyaltySettingsRow(settingsRows[0] ?? null),
        rewards: rewardRows
          .map((row) => {
            const reward = mapRewardRow(row)

            if (!reward) {
              return null
            }

            const product = reward.productId ? productMap.get(reward.productId) : null

            return {
              ...reward,
              title: reward.title || product?.name || 'Canje',
              imageUrl: reward.imageUrl || product?.image_url || null,
              videoUrl: reward.videoUrl || product?.video_url || null,
            }
          })
          .filter(Boolean),
      }
    } catch (error) {
      if (
        isMissingSupabaseRelationError(error, 'restaurant_loyalty_settings') ||
        isMissingSupabaseRelationError(error, 'restaurant_loyalty_rewards')
      ) {
        return {
          settings: mapLoyaltySettingsRow(null),
          rewards: [],
        }
      }

      throw error
    }
  }

  groupProductsByCategory(products, stockByProductId = new Map(), stockStrictMode = false) {
    const groups = new Map()

    products.forEach((product, index) => {
      const categoryName = product.category?.trim() || 'Menu'
      const categoryId = this.slugify(categoryName)
      const customImage = String(product.image_url ?? '').trim()
      const stockInfo = stockByProductId.get(product.id) ?? null
      const isStockTracked = Boolean(stockInfo?.is_stock_tracked)
      const maxAvailable = stockInfo?.max_available == null ? null : Number(stockInfo.max_available)
      const availableForOrder = !(
        stockStrictMode &&
        isStockTracked &&
        Number(maxAvailable ?? 0) <= 0
      )

      if (!groups.has(categoryId)) {
        groups.set(categoryId, {
          id: categoryId,
          label: categoryName,
          items: [],
        })
      }

      groups.get(categoryId).items.push({
        id: product.id,
        ...(product.capta_launch_exclusive === true ? { captaExclusivo: true } : {}),
        name: product.name,
        description: product.description ?? '',
        unitPrice: Number(product.price ?? 0),
        price: this.formatPrice(product.price),
        image:
          customImage ||
          getBurgerFallbackImage(this.accountIdForFallback, product, index) ||
          getPizzeriaFallbackImage(this.accountIdForFallback, product, index) ||
          fallbackImages[index % fallbackImages.length],
        hasCustomImage: Boolean(customImage),
        // Lo elige el local desde el panel. Antes la etiqueta "Mas pedido" se
        // decidia sola y no representaba nada.
        destacado: product.destacado === true,
        video: getProductVideo(product),
        imageAnimation: normalizeProductImageAnimation(product.image_animation),
        optionGroups: parseProductOptionGroups(product),
        badge: categoryName,
        dietary: [],
        availableForOrder,
        maxQuantity: stockStrictMode && isStockTracked ? Math.max(0, Number(maxAvailable || 0)) : null,
        stock: {
          strict: stockStrictMode,
          tracked: isStockTracked,
          status: stockInfo?.stock_status ?? 'untracked',
          maxAvailable,
        },
      })
    })

    return marcarCategoriasDeEleccion([...groups.values()])
  }

  // Los productos vinculados a los platos del dia que no estan en la carta
  // visible, sumados a los que si. Una sola consulta, y solo si falta alguno.
  async productosVinculadosAlDia(restaurantId, dailyMenu, productById) {
    const items = Array.isArray(dailyMenu?.items) ? dailyMenu.items : []
    const faltan = [
      ...new Set(
        items
          .map((item) => String(item?.product_id || ''))
          .filter((id) => /^[0-9a-f-]{36}$/i.test(id) && !productById.has(id)),
      ),
    ]
    if (!faltan.length) return productById
    try {
      const filas = await this.request(
        `/products?restaurant_id=eq.${restaurantId}&id=in.(${faltan.join(',')})&select=*`,
      )
      const juntos = new Map(productById)
      for (const fila of filas || []) juntos.set(fila.id, fila)
      return juntos
    } catch {
      // Sin esos datos el plato del dia se muestra igual, como antes.
      return productById
    }
  }

  mapDailyMenuCategory(dailyMenu, productById = new Map(), stockByProductId = new Map(), stockStrictMode = false, horario = null, nombre = null) {
    // El nombre que ve el cliente. La categoria se sigue reconociendo por su
    // id ("menu-del-dia") y por esMenuDelDia, no por este texto.
    const etiqueta = nombre || DAILY_MENU_LABEL
    const dailyItems = Array.isArray(dailyMenu?.items) ? dailyMenu.items : []
    // Fuera de su horario el menu del dia se sigue VIENDO (el cliente sabe que
    // existe y a que hora se pide) pero no se puede agregar al carrito. El
    // servidor de pedidos aplica la misma regla (shared/horarioMenuDelDia.js).
    const enHorario = menuDelDiaDisponible(horario)
    const fueraDeHorario = enHorario ? null : textoHorarioMenuDelDia(horario)
    const items = dailyItems
      .filter((item) => item?.available !== false && productById.get(item.product_id)?.capta_launch_exclusive !== true)
      .map((item, index) => {
        const product = item.product_id ? productById.get(item.product_id) : null
        const customImage = String(product?.image_url ?? '').trim()
        const stockInfo = item.product_id ? stockByProductId.get(item.product_id) ?? null : null
        const isStockTracked = Boolean(stockInfo?.is_stock_tracked)
        const maxAvailable = stockInfo?.max_available == null ? null : Number(stockInfo.max_available)
        const stockLimit = item.stock_limit == null ? null : Number(item.stock_limit)
        const availableForOrder = !(
          stockStrictMode &&
          isStockTracked &&
          Number(maxAvailable ?? 0) <= 0
        )

        return {
          id: `daily-${item.id || product?.id || index}`,
          productId: item.product_id || product?.id || null,
          name: item.name || product?.name || DAILY_MENU_LABEL,
          description: item.description ?? product?.description ?? '',
          unitPrice: Number(item.price ?? product?.price ?? 0),
          price: this.formatPrice(Number(item.price ?? product?.price ?? 0)),
          image:
            customImage ||
            getBurgerFallbackImage(this.accountIdForFallback, product || item, index) ||
            getPizzeriaFallbackImage(this.accountIdForFallback, product || item, index) ||
            fallbackImages[index % fallbackImages.length],
          hasCustomImage: Boolean(customImage),
          video: product ? getProductVideo(product) : null,
          imageAnimation: normalizeProductImageAnimation(product?.image_animation),
          optionGroups: product ? parseProductOptionGroups(product) : [],
          // Conservar la sub-categoria del item (Menu gourmet/saludable/especial)
          // para que el sub-filtro del menu del dia funcione; si no tiene, cae a
          // "Menu del dia". La categoria contenedora sigue siendo "Menu del dia".
          badge: item.category || etiqueta,
          categoryLabel: item.category || etiqueta,
          nombreMenuDelDia: etiqueta,
          dietary: [],
          isDailyMenu: true,
          dailyMenuDate: dailyMenu?.date || null,
          availableForOrder: availableForOrder && enHorario,
          /** "de 20:00 a 23:30" si ahora no se puede pedir por el horario. */
          fueraDeHorario,
          maxQuantity:
            stockLimit != null
              ? Math.max(0, stockLimit)
              : stockStrictMode && isStockTracked
                ? Math.max(0, Number(maxAvailable || 0))
                : null,
          stock: {
            strict: stockStrictMode,
            tracked: isStockTracked,
            status: stockInfo?.stock_status ?? 'untracked',
            maxAvailable,
          },
        }
      })

    if (!items.length) {
      return null
    }

    return {
      id: 'menu-del-dia',
      label: etiqueta,
      // Se reconoce por esto y por el id, no por el texto: el local puede
      // llamarlo "Menú nocturno".
      esMenuDelDia: true,
      items,
    }
  }

  async fetchProductsMapByIds(productIds) {
    const rows = await this.request(
      `/products?id=in.(${productIds.join(',')})&select=id,name,image_url,video_url`,
    )

    return new Map(rows.map((row) => [row.id, row]))
  }

  formatPrice(price) {
    if (typeof price !== 'number') {
      return '$0'
    }

    const normalized = Number.isInteger(price) ? price : Number(price.toFixed(2))
    return `$${normalized.toLocaleString('es-AR')}`
  }

  mapPresentationConfig(config) {
    if (!config) {
      return null
    }

    const themeOverrides =
      config.theme_overrides && typeof config.theme_overrides === 'object'
        ? config.theme_overrides
        : {}
    const inheritedPreset =
      themeOverrides.inheritPreset || getInheritedPresetFromThemeId(config.theme_id)
    const headerImages = Array.isArray(themeOverrides.headerImages)
      ? themeOverrides.headerImages.filter(Boolean)
      : []

    return {
      isDeleted: config.theme_id === DELETED_MENU_THEME_ID,
      template: config.layout || undefined,
      layout: config.layout || undefined,
      branding: {
        wordmark: config.branding_wordmark || undefined,
        subtitle: config.branding_subtitle || undefined,
        // La pantalla de mesa y la cuenta ya lo esperaban, pero no lo llenaba
        // nadie: el logo del local viaja en theme_overrides.logo.
        logo: themeOverrides.logo || undefined,
        // Version del logo para apoyar sobre la banda oscura de la cabecera: el
        // logo comun puede ser del mismo color que la banda y desaparecer.
        logoBanda: themeOverrides.logoBanda || undefined,
        // Sin esto no se puede saber si el nombre lo puso el local o lo hereda
        // del preset: al mezclarse quedan iguales. Hace falta para no mostrarle
        // a un local la marca de otro.
        esPropio: Boolean(config.branding_wordmark),
        // Lo mismo con el subtitulo: el del preset burger es "BURGER CO.".
        subtituloPropio: Boolean(config.branding_subtitle),
      },
      theme: {
        ...themeOverrides,
        ...(inheritedPreset ? { inheritPreset: inheritedPreset } : {}),
        id: config.theme_id || themeOverrides.id || undefined,
      },
      hero: {
        image: config.hero_image_url || undefined,
        images: headerImages.length ? headerImages : undefined,
        video: themeOverrides.heroVideo || undefined,
        title: config.hero_title || undefined,
        accent: config.hero_accent || undefined,
        description: config.hero_description || undefined,
        // Los tres sellos de la cabecera de panaderia. Sin esto son los de la
        // panaderia para la que se dibujo la plantilla ("Masa madre"), y un
        // local que no hace eso sale diciendo que si.
        chip1: themeOverrides.heroChips?.[0] || undefined,
        chip2: themeOverrides.heroChips?.[1] || undefined,
        chip3: themeOverrides.heroChips?.[2] || undefined,
      },
      cards: {
        style: config.cards_style || undefined,
      },
      preview: {
        productMedia: config.preview_mode || undefined,
        autoplayVideos:
          typeof config.autoplay_videos === 'boolean' ? config.autoplay_videos : undefined,
        mutedVideos:
          typeof config.muted_videos === 'boolean' ? config.muted_videos : undefined,
      },
    }
  }

  slugify(value) {
    return value
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
  }

  /** Como request(), pero trae TODAS las filas pidiendo de a paginas de 1000 (el maximo de la base). */
  async requestAll(path, pageSize = 1000, tope = 50000) {
    const filas = []
    for (let offset = 0; filas.length < tope; offset += pageSize) {
      const lote = await this.request(`${path}&limit=${pageSize}&offset=${offset}`)
      if (!Array.isArray(lote)) return lote
      filas.push(...lote)
      if (lote.length < pageSize) break
    }
    return filas
  }

  async request(path) {
    const response = await fetch(`${this.config.supabaseUrl}/rest/v1${path}`, {
      headers: {
        apikey: this.config.supabaseApiKey,
        Authorization: `Bearer ${this.config.supabaseApiKey}`,
      },
    })

    if (!response.ok) {
      const detail = await response.text()
      throw new Error(`Supabase error: ${response.status} ${detail}`)
    }

    return response.json()
  }

  async rpc(functionName, payload = {}) {
    const response = await fetch(`${this.config.supabaseUrl}/rest/v1/rpc/${functionName}`, {
      method: 'POST',
      headers: {
        apikey: this.config.supabaseApiKey,
        Authorization: `Bearer ${this.config.supabaseApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      const detail = await response.text()
      throw new Error(`Supabase RPC error: ${response.status} ${detail}`)
    }

    return response.json()
  }
}
