import { vinoDeLaVitrina } from './vitrinaDelCliente.js'
import { almacenDelNavegador } from '../shared/datosDelCliente.js'

const CLAVE = 'capta-pedidos-seguimiento'
const VIGENCIA = 14 * 24 * 60 * 60 * 1000
const CLAVE_PAGO = 'capta:seguimiento-pago'
const TOKEN_PEDIDO = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

function leerSeguimientosDePago(almacen) {
  const lista = JSON.parse(almacen?.getItem(CLAVE_PAGO) || '[]')
  return Array.isArray(lista) ? lista.filter((p) => Date.now() - p?.at < VIGENCIA) : []
}

// Mercado Pago puede volver en otra pestaña, sin la sessionStorage del carrito.
export function guardarSeguimientoDePago(id, token) {
  if (!id || !TOKEN_PEDIDO.test(token)) return
  try {
    const almacen = almacenDelNavegador()
    const otros = leerSeguimientosDePago(almacen).filter((p) => p.id !== id)
    almacen?.setItem(CLAVE_PAGO, JSON.stringify([{ id, token, at: Date.now() }, ...otros].slice(0, 5)))
  } catch {
    // Si no hay almacenamiento, queda el pedido guardado en la pestaña original.
  }
}

export function abrirSeguimientoDelPedido({ id, trackingToken } = {}) {
  let token = trackingToken
  try {
    const almacen = almacenDelNavegador()
    const pagos = leerSeguimientosDePago(almacen)
    const pago = pagos.find((p) => p.id === id)
    if (pago) {
      if (!TOKEN_PEDIDO.test(token)) token = pago.token
      almacen?.setItem(CLAVE_PAGO, JSON.stringify(pagos.filter((p) => p.id !== id)))
    }
  } catch {
    // Todavía se puede usar el enlace que devolvió el pedido.
  }
  guardarSeguimientoPedido(token)
  // Si el pedido se hizo desde capta.ar (web o app), el seguimiento se abre ADENTRO de la vitrina (visor), con
  // la barra de abajo a la vista: no se manda al cliente a otra pagina. Solo el menu propio del local (sin
  // vitrina) va a la pagina de seguimiento.
  const enLaApp = Boolean(window.Capacitor?.isNativePlatform?.())
  const vitrina = vinoDeLaVitrina() && !enLaApp && /^https:/.test(window.location.origin) ? `${window.location.origin}/pedi` : 'https://capta.ar/pedi'
  window.location.replace(TOKEN_PEDIDO.test(token)
    ? (vinoDeLaVitrina() ? `${vitrina}?vista=pedidos&seguir=${token}` : `https://seguimiento.capta.ar/seguimiento/${token}`)
    : `${vitrina}?vista=pedidos`)
}

function leerPedidosGuardados() {
  try {
    const lista = JSON.parse(almacenDelNavegador()?.getItem(CLAVE) || '[]')
    return Array.isArray(lista)
      ? lista.filter((p) => TOKEN_PEDIDO.test(String(p?.token || '')) && Date.now() - p.at < VIGENCIA)
      : []
  } catch {
    return []
  }
}

function escribirPedidosGuardados(lista) {
  try {
    almacenDelNavegador()?.setItem(CLAVE, JSON.stringify(lista))
  } catch {
    // El seguimiento que llega por WhatsApp sigue disponible.
  }
}

export function guardarSeguimientoPedido(token, resumen = null) {
  if (!TOKEN_PEDIDO.test(String(token || ''))) return
  const lista = leerPedidosGuardados()
  const anterior = lista.find((p) => p.token === token)
  const pedido = resumen || anterior?.pedido || null
  escribirPedidosGuardados([{ token, at: anterior?.at || Date.now(), pedido }, ...lista.filter((p) => p.token !== token)].slice(0, 5))
  try { window.dispatchEvent(new Event('capta-pedido-guardado')) } catch { /* sin ventana */ }
}

export function resumenesDePedidosGuardados() {
  return leerPedidosGuardados().flatMap((p) => p.pedido && !p.pedido.terminado ? [p.pedido] : [])
}

export async function consultarPedidosGuardados() {
  const resultados = await Promise.all(leerPedidosGuardados().map(async (guardado) => {
    const { token } = guardado
    try {
      const respuesta = await fetch(`/api/delivery/pedido-activo?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
      if (respuesta.status === 404) return { token, terminado: true }
      if (!respuesta.ok) return { token, pedido: guardado.pedido }
      const pedido = await respuesta.json()
      return { token, terminado: pedido?.terminado === true, pedido }
    } catch { return { token, pedido: guardado.pedido } }
  }))
  const terminados = new Set(resultados.filter((p) => p.terminado).map((p) => p.token))
  const actualizados = new Map(resultados.filter((p) => p.pedido && !p.terminado).map((p) => [p.token, p.pedido]))
  escribirPedidosGuardados(leerPedidosGuardados().filter((p) => !terminados.has(p.token)).map((p) => ({ ...p, pedido: actualizados.get(p.token) || p.pedido })))
  return [...actualizados.values()]
}

export async function consultarPedidoGuardado() {
  return (await consultarPedidosGuardados())[0] || null
}

export function unirPedidosDeCuentaYDispositivo(cuenta, dispositivo) {
  const vistos = new Set()
  return [...(cuenta || []), ...(dispositivo || [])].filter((p) => {
    const clave = p.seguimiento || `${p.local || ''}:${p.numero}`
    if (vistos.has(clave)) return false
    vistos.add(clave)
    return true
  }).sort((a, b) => (Date.parse(b.fecha) || 0) - (Date.parse(a.fecha) || 0))
}

export function actualizarPedidos(consultar, { repetir = true } = {}) {
  let consultando = false
  const actualizar = async () => {
    if (consultando || document.hidden) return
    consultando = true
    try {
      await consultar()
    } finally {
      consultando = false
    }
  }

  void actualizar()
  const intervalo = repetir ? window.setInterval(actualizar, 30000) : null
  document.addEventListener('visibilitychange', actualizar)
  window.addEventListener('pageshow', actualizar)
  window.addEventListener('capta-pedido-guardado', actualizar)
  return () => {
    window.clearInterval(intervalo)
    document.removeEventListener('visibilitychange', actualizar)
    window.removeEventListener('pageshow', actualizar)
    window.removeEventListener('capta-pedido-guardado', actualizar)
  }
}
