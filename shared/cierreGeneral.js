// Cierres de los menus digitales de los locales con Capta Delivery (deliveryCapta) en
// feriados: en la ventana esos menus no toman pedidos,
// ni por delivery ni para retirar, y tampoco se puede programar uno para adentro de la
// ventana. Las mesas (QR en el salon) siguen: el cliente ya esta sentado en el local.
// capta.ar tiene ademas su propio cierre en shared/appCapta.js (PAUSAS_APP).

export const PAUSAS_GENERALES = [
  // { desde: Date.parse('AAAA-MM-DDTHH:MM:00-03:00'), hasta: ..., titulo: '...', mensaje: '...' },
  // Nochebuena 2026 (24/12 20 hs a 25/12 15 hs): se levanto antes, a pedido.
]

export function pausaGeneral(ahora = Date.now()) {
  const t = typeof ahora === 'number' ? ahora : new Date(ahora).getTime()
  return PAUSAS_GENERALES.find((p) => t >= p.desde && t < p.hasta) ?? null
}
