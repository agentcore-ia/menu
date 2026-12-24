// Cierres de los menus digitales de los locales con Capta Delivery (deliveryCapta) en
// feriados: en la ventana esos menus no toman pedidos,
// ni por delivery ni para retirar, y tampoco se puede programar uno para adentro de la
// ventana. Las mesas (QR en el salon) siguen: el cliente ya esta sentado en el local.
// capta.ar tiene ademas su propio cierre en shared/appCapta.js (PAUSAS_APP).

export const PAUSAS_GENERALES = [
  {
    desde: Date.parse('2026-12-24T20:00:00-03:00'),
    hasta: Date.parse('2026-12-25T15:00:00-03:00'),
    titulo: 'Cerrado por Nochebuena',
    mensaje: '¡Feliz Navidad! Por Nochebuena no tomamos pedidos desde hoy a las 20 hs. Volvemos mañana 25 de diciembre a las 15 hs.',
  },
]

export function pausaGeneral(ahora = Date.now()) {
  const t = typeof ahora === 'number' ? ahora : new Date(ahora).getTime()
  return PAUSAS_GENERALES.find((p) => t >= p.desde && t < p.hasta) ?? null
}
