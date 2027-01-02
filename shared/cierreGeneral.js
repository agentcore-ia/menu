// Cierres de los menus digitales de los locales con Capta Delivery (deliveryCapta) en
// feriados: en la ventana esos menus no toman pedidos,
// ni por delivery ni para retirar, y tampoco se puede programar uno para adentro de la
// ventana. Las mesas (QR en el salon) siguen: el cliente ya esta sentado en el local.
// capta.ar tiene ademas su propio cierre en shared/appCapta.js (PAUSAS_APP).

export const PAUSAS_GENERALES = [
  // { desde: Date.parse('AAAA-MM-DDTHH:MM:00-03:00'), hasta: ..., titulo: '...', mensaje: '...' },
  // Nochebuena 2026 (24/12 20 hs a 25/12 15 hs): se levanto antes, a pedido.
]

// Cierres de un solo local por un rato, sin tocar su horario de siempre. Valen en capta.ar y en
// su propio menu.
export const CIERRES_DE_UN_LOCAL = [
  // { cuenta: 'slug', desde: Date.parse('AAAA-MM-DDTHH:MM:00-03:00'), hasta: ..., titulo: '...', mensaje: '...' },
  // Año Nuevo 2027 (1/1 18 hs a 2/1 6 hs): se levanto antes, a pedido.
]

export function cierreDelLocal(ahora = Date.now(), cuenta) {
  const t = typeof ahora === 'number' ? ahora : new Date(ahora).getTime()
  return CIERRES_DE_UN_LOCAL.find((p) => p.cuenta === cuenta && t >= p.desde && t < p.hasta) ?? null
}

export function pausaGeneral(ahora = Date.now(), cuenta) {
  const t = typeof ahora === 'number' ? ahora : new Date(ahora).getTime()
  return cierreDelLocal(t, cuenta) ?? PAUSAS_GENERALES.find((p) => t >= p.desde && t < p.hasta) ?? null
}
