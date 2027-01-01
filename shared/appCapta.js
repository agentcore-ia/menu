import { cierreDelLocal } from './cierreGeneral.js'

// capta.ar (la app Capta Delivery) y sus pedidos: se pueden cerrar hasta que el dueño la lance.
//
// Quedan CERRADOS mientras capta_ajustes, clave 'app_pedidos', no diga { habilitado: true }
// (se prende desde el panel: Capta Delivery > Vitrina capta.ar). Sin esa fila, cerrados.
// Aunque el panel los habilite antes, la apertura es el 11 de diciembre de 2026 en Argentina.
//
// Solo toca lo que entra por la app: los pedidos que vienen de la vitrina, los hechos en sus
// direcciones y los mandados. El menu propio de cada local (menu.net.ar/<local>,
// dolce.capta.ar, el QR de la mesa) sigue tomando pedidos como siempre.

export const CLAVE_AJUSTE_APP = 'app_pedidos'
export const APERTURA_PEDIDOS_CAPTA = Date.parse('2026-12-11T00:00:00-03:00')

export function appEnPrelanzamiento(ahora = Date.now()) {
  return ahora < APERTURA_PEDIDOS_CAPTA
}

// Cierres programados de la app (feriados). Durante la ventana capta.ar no toma pedidos ni
// mandados; el menu propio de cada local no cambia. Las cuentas de prueba siguen andando.
export const PAUSAS_APP = [
  // { desde: Date.parse('AAAA-MM-DDTHH:MM:00-03:00'), hasta: ..., titulo: '...', mensaje: '...' },
  {
    desde: Date.parse('2026-12-31T20:00:00-03:00'),
    hasta: Date.parse('2027-01-01T06:00:00-03:00'),
    titulo: 'Cerrado por Año Nuevo',
    mensaje: 'Podés ver el menú y los precios. Por ahora no se pueden hacer pedidos. ¡Feliz Año Nuevo!',
  },
]

export const cierreParcial = {
  desde: Date.parse('2027-01-01T06:00:00-03:00'),
  hasta: Date.parse('2027-01-01T18:00:00-03:00'),
  titulo: 'Cerrado por Año Nuevo',
  mensaje: 'Podés ver el menú y los precios. Desde las 18:00 vuelven a regir los horarios habituales.',
}

export function pausaDeLaApp(ahora = Date.now(), cuenta) {
  const propio = cierreDelLocal(ahora, cuenta)
  if (propio) return propio
  if (cuenta && ahora >= cierreParcial.desde && ahora < cierreParcial.hasta &&
      !['milkey-helados', 'troka', 'kiosco-9-de-julio'].includes(cuenta)) return cierreParcial
  return PAUSAS_APP.find((p) => ahora >= p.desde && ahora < p.hasta) ?? null
}

export const MENSAJE_APP_SIN_LANZAR =
  'Los pedidos se habilitan el viernes 11 de diciembre. Mientras tanto, registrate y accedé a beneficios exclusivos antes del lanzamiento.'

// Las direcciones de la app. Los subdominios de un local (dolce.capta.ar) no son la app.
const DOMINIOS_DE_LA_APP = new Set(['capta.ar', 'www.capta.ar', 'delivery.capta.ar', 'pedi.menu.net.ar'])

export function esDominioDeLaApp(host) {
  const limpio = String(host ?? '').trim().toLowerCase().split(':')[0].replace(/\.$/, '')
  return DOMINIOS_DE_LA_APP.has(limpio)
}

/** Si este pedido entra por la app: vino de la vitrina, o se hizo en una direccion de la app. */
export function esPedidoDeLaApp({ host, desdeVitrina, mesa } = {}) {
  if (desdeVitrina === true) return true
  return !mesa && esDominioDeLaApp(host)
}

/** Hace falta habilitar desde el panel y haber llegado a la fecha de apertura. */
export function appHabilitada(valor, ahora = Date.now()) {
  return valor?.habilitado === true && !appEnPrelanzamiento(ahora) && !pausaDeLaApp(ahora)
}

/** Lo que se le muestra al cliente cuando la app no toma pedidos. */
export function mensajeAppCerrada(ahora = Date.now(), cuenta) {
  return pausaDeLaApp(ahora, cuenta)?.mensaje ?? MENSAJE_APP_SIN_LANZAR
}

export function tituloAppCerrada(ahora = Date.now(), cuenta) {
  return pausaDeLaApp(ahora, cuenta)?.titulo ?? 'Muy pronto'
}

// Excepción explícita administrada en la base para cuentas de prueba. El servidor
// compara el slug del restaurante leído, nunca un indicador enviado en el pedido.
export function cuentaDePruebaHabilitada(valor, cuenta, ahora = Date.now()) {
  return !pausaDeLaApp(ahora) && !appEnPrelanzamiento(ahora) && typeof cuenta === 'string'
    && /^[a-z0-9][a-z0-9-]{0,99}$/.test(cuenta)
    && Array.isArray(valor?.cuentasDePrueba) && valor.cuentasDePrueba.includes(cuenta)
}
