// Codigos de descuento de las campañas del LOCAL (reactivacion, post-compra y circuito de ventas).
//
// Los genera el dashboard al mandar el mensaje (lib/codigosDescuento.ts): uno por cliente, vale una
// sola vez y vence segun la vigencia configurada en Campañas. Aca estan las reglas del canje, puras,
// para que el checkout y el servidor digan lo mismo. El descuento lo pone el local, no Capta.

/** Como lo escribio el cliente -> como esta guardado (mayusculas, sin espacios ni guiones). */
export function normalizarCodigoLocal(crudo) {
  return String(crudo ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 24)
}

// Un pedido que quedo esperando el pago de Mercado Pago y nunca se pago no "gasto" el codigo: pasado
// este rato se puede volver a usar.
export const ESPERA_DEL_PAGO_MS = 2 * 60 * 60 * 1000

// El codigo se toma un instante ANTES de crear el pedido (todavia sin pedido anotado). Mientras dure
// ese instante no esta libre: si no, dos pedidos a la vez lo usarian los dos.
export const GRACIA_SIN_PEDIDO_MS = 5 * 60 * 1000

/**
 * ¿El codigo ya usado quedo libre otra vez? Solo si el pedido donde se uso se cancelo, se borro, o
 * quedo sin pagar mas de ESPERA_DEL_PAGO_MS.
 * pedido: { status } | null (null = no tiene pedido: se borro, o se esta creando ahora mismo).
 */
export function seLibero(fila, pedido, ahora = Date.now()) {
  if (!fila?.usado_at) return false
  if (!pedido) return ahora - Date.parse(fila.usado_at) > GRACIA_SIN_PEDIDO_MS
  if (pedido.status === 'cancelled') return true
  if (pedido.status === 'pendiente_pago') {
    return ahora - Date.parse(fila.usado_at) > ESPERA_DEL_PAGO_MS
  }
  return false
}

/**
 * Por que NO se puede usar (texto para el cliente), o '' si se puede.
 * fila: la fila de codigos_descuento. pedido: el pedido donde se uso, si ya se uso.
 */
export function motivoCodigoNoAplica(fila, { pedido = null, comida = 0, ahora = Date.now() } = {}) {
  if (!fila) return 'Ese código no existe.'
  const vence = Date.parse(fila.vence_at)
  if (!Number.isFinite(vence) || vence < ahora) return 'Ese código ya venció.'
  if (fila.usado_at && !seLibero(fila, pedido, ahora)) return 'Ese código ya se usó.'
  if (!(Number(comida) > 0)) return 'Agregá productos para usar el código.'
  return ''
}

// ---------------------------------------------------------------- que regala el codigo
//
// Los de reactivacion y post-compra son un % (columna porcentaje). Los del circuito de ventas traen
// ademas `beneficio`: { tipo, valor, minimo, productos: [{ id, nombre }] }. Gemelo de lo que arma el
// panel: Dashboard-agentcore/frontend/lib/beneficios.ts. Todo lo paga el local.

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const pesos = (n) => `$${Math.round(n).toLocaleString('es-AR')}`

/** El beneficio de una fila, siempre con la misma forma. */
export function beneficioDelCodigo(fila) {
  const b = fila?.beneficio && typeof fila.beneficio === 'object' ? fila.beneficio : null
  if (!b) return { tipo: 'porcentaje', valor: num(fila?.porcentaje), minimo: 0, productos: [] }
  return {
    tipo: String(b.tipo || ''),
    valor: Math.max(0, num(b.valor)),
    minimo: Math.max(0, num(b.minimo)),
    productos: (Array.isArray(b.productos) ? b.productos : []).filter((p) => p?.id),
  }
}

/** Los precios de cada unidad del pedido que es de los productos del beneficio, del mas barato al mas caro. */
function unidadesDe(productos, items) {
  const ids = new Set(productos.map((p) => String(p.id)))
  return (Array.isArray(items) ? items : [])
    .filter((i) => ids.has(String(i?.productId || '')) && num(i.unitPrice) > 0)
    .flatMap((i) => Array(Math.min(2, Math.max(0, Math.floor(num(i.quantity))))).fill(num(i.unitPrice)))
    .sort((a, b) => a - b)
}

const nombres = (productos) => productos.map((p) => p.nombre).join(' o ')

/** Que le falta al pedido para usar este beneficio (texto para el cliente), o '' si esta. */
export function faltaParaElBeneficio(fila, { comida = 0, envio = 0, items = [] } = {}) {
  const b = beneficioDelCodigo(fila)
  if (num(comida) < b.minimo) return `Sumá ${pesos(b.minimo - num(comida))} más: vale en compras desde ${pesos(b.minimo)}.`
  if (b.tipo === 'envio_gratis' && !(num(envio) > 0)) return 'Es de envío gratis: elegí envío a domicilio y completá tu dirección.'
  const unidades = unidadesDe(b.productos, items)
  if (b.tipo === '2x1' && unidades.length < 2) return `Es un 2x1: agregá dos de ${nombres(b.productos)}.`
  if (b.tipo === 'producto') {
    if (!unidades.length) return `Agregá ${nombres(b.productos)} al pedido y te sale gratis.`
    if (!(num(comida) > unidades[0])) return 'Sumá algo más al pedido para llevarte el regalo.'
  }
  return ''
}

/** Cuanta plata descuenta. El % y el monto son sobre la comida; el envio gratis, sobre el envio. */
export function descuentoDelCodigo(fila, comida, { envio = 0, items = [] } = {}) {
  const b = beneficioDelCodigo(fila)
  const base = Math.max(0, num(comida))
  if (faltaParaElBeneficio(fila, { comida: base, envio, items })) return 0
  if (b.tipo === 'porcentaje') return Math.min(base, Math.round((base * Math.min(b.valor, 100)) / 100))
  if (b.tipo === 'monto') return Math.min(base, Math.round(b.valor))
  if (b.tipo === 'envio_gratis') return Math.max(0, num(envio))
  // 2x1 y producto de regalo: UNA unidad, la mas barata de las que entran.
  if (b.tipo === '2x1' || b.tipo === 'producto') return Math.min(base, unidadesDe(b.productos, items)[0] || 0)
  return 0
}

/** "10% de descuento", "Envío gratis", "2x1 en Muzzarella o Napolitana", "Flan gratis". */
export function tituloDelCodigo(fila) {
  const b = beneficioDelCodigo(fila)
  if (b.tipo === 'monto') return `${pesos(b.valor)} de descuento`
  if (b.tipo === 'envio_gratis') return 'Envío gratis'
  if (b.tipo === '2x1') return `2x1 en ${nombres(b.productos)}`
  if (b.tipo === 'producto') return `${nombres(b.productos)} gratis`
  return `${b.valor}% de descuento`
}

/** Lo que se lee en el pedido del local: "Código ABCD2345 (10%)", "Código ABCD2345 (Envío gratis)". */
export function etiquetaDelCodigo(fila) {
  const b = beneficioDelCodigo(fila)
  return `Código ${fila.codigo} (${b.tipo === 'porcentaje' ? `${b.valor}%` : tituloDelCodigo(fila)})`
}

/** Los codigos del circuito de ventas son del menu del restaurante: en capta.ar no valen. */
export function soloEnElMenuDelLocal(fila) {
  return String(fila?.origen || '').startsWith('circuito_')
}
