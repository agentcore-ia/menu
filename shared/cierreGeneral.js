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
  // Año Nuevo: hoy no trabajan. Mañana a la mañana vuelven solos a su horario de siempre.
  ...[
    'babson', 'barrilete', 'boutique-cian', 'chicha', 'copetin-sandwich', 'craft-burguer', 'dallys',
    'delivery-de-kiosco', 'dolce', 'grupo-lea', 'ipplis', 'la-cabana', 'la-chacha', 'moli-express',
    'mr-pasteleria', 'panacea', 'pronto', 'racing', 'roll-y-va', 'sabor-a-pampa', 'todo-empanadas', 'yo-helados',
  ].map((cuenta) => ({
    cuenta,
    desde: Date.parse('2027-01-01T18:00:00-03:00'),
    hasta: Date.parse('2027-01-02T06:00:00-03:00'),
    titulo: 'Cerrado por Año Nuevo',
    mensaje: 'Podés ver el menú y los precios. Hoy no tomamos pedidos. ¡Feliz Año Nuevo!',
  })),
  {
    cuenta: 'milkey-helados',
    desde: Date.parse('2027-01-01T14:00:00-03:00'),
    hasta: Date.parse('2027-01-01T18:00:00-03:00'),
    titulo: 'Cerrado hasta las 18:00',
    mensaje: 'Podés ver el menú y los precios. Hoy volvemos a tomar pedidos a las 18:00.',
  },
]

export function cierreDelLocal(ahora = Date.now(), cuenta) {
  const t = typeof ahora === 'number' ? ahora : new Date(ahora).getTime()
  return CIERRES_DE_UN_LOCAL.find((p) => p.cuenta === cuenta && t >= p.desde && t < p.hasta) ?? null
}

export function pausaGeneral(ahora = Date.now(), cuenta) {
  const t = typeof ahora === 'number' ? ahora : new Date(ahora).getTime()
  return cierreDelLocal(t, cuenta) ?? PAUSAS_GENERALES.find((p) => t >= p.desde && t < p.hasta) ?? null
}
