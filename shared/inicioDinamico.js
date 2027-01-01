const horaArgentina = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
})

export const FRANJAS_INICIO = {
  almuerzo: { texto: 'Almuerzo', patron: /\bmila|ensalada|pollo|tarta|pasta|raviol|noqui|sorrentin|fideo|lasa[gn]|canelon|tostado|sandwich|sanguch|pebete|bife|menu|vianda|empanad/ },
  merienda: { texto: 'Merienda', patron: /\bcafe|capuccino|capuchino|cappuccino|latte|submarino|chipa|cookie|medialuna|factura|torta|budin|brownie|muffin|waffle|alfajor|helad|frappe|licuado|tostado/ },
  cena: { texto: 'Cena', patron: /pizza|muzz|mozz|napolit|calabres|hambur|burger|empanad|sushi|\blomo|lomito|picada/ },
}

// Lo que tambien sirve para almorzar o cenar, detras de lo tipico de cada momento.
const COMIDA = /\bmila|ensalada|pollo|tarta|pasta|raviol|noqui|sorrentin|fideo|lasa[gn]|canelon|sandwich|sanguch|pebete|bife|menu|vianda|empanad|pizza|muzz|hambur|burger|sushi|\blomo|lomito|picada|\bwok|guiso|\bcarnes?\b|asado|\bwrap|pancho|hot ?dog/
const BEBIDA = /\b(bebidas?|gaseosas?|agua|coca|pepsi|sprite|fanta|cervezas?|vinos?|jugos?|soda|energizantes?|monster|speed|tragos?)\b/
const SUELTO = /\b(extras?|adicional(es)?|aderezos?|guarnicion(es)?)\b/
// Postres y panes sueltos que comparten palabra con una comida: "tarta de coco", "pan hamburguesa".
const NO_ES_PLATO = /pasta ?frola|de frutas|frutilla|frutos rojos|\bcoco\b|dulce de leche|cheesecake|^pan(es)? /
// Venden insumos y paquetes ("tapas para empanadas", "caldo de pollo"), no platos.
const SIN_PLATOS = new Set(['super', 'licoreria', 'bebidas', 'farmacia', 'dietetica', 'mascotas'])

const sinAcentos = (texto) => String(texto ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/**
 * Si el producto va con ese momento del dia: 2 es lo tipico, 1 tambien sirve, 0 no va.
 * `rubro` es la categoria del comercio en la vitrina: una heladeria vende "1 Kilo", que
 * es una merienda pero nunca un almuerzo.
 */
export function vaConLaFranja({ nombre, categoria, rubro }, franja) {
  const suCategoria = sinAcentos(categoria)
  const texto = `${sinAcentos(nombre)} ${suCategoria}`
  if (SIN_PLATOS.has(rubro) || SUELTO.test(texto)) return 0
  if (franja === 'merienda') {
    if (rubro === 'heladeria') return BEBIDA.test(texto) ? 0 : 2
    if (rubro === 'kiosco' && !/alfajor|cafe|comida/.test(suCategoria)) return 0
    return !BEBIDA.test(sinAcentos(nombre)) && !/ensalada(?! de frutas)|salchi/.test(texto) && FRANJAS_INICIO.merienda.patron.test(texto) ? 2 : 0
  }
  if (rubro === 'heladeria' || BEBIDA.test(texto) || NO_ES_PLATO.test(sinAcentos(nombre))) return 0
  // En un kiosco, "papas sabor pollo" es un snack: comida es solo lo de su categoria Comida.
  if (rubro === 'kiosco' && !/comida|sandwich|empanad|hambur|pizza/.test(suCategoria)) return 0
  if (FRANJAS_INICIO[franja]?.patron.test(texto)) return 2
  return COMIDA.test(texto) ? 1 : 0
}

export function momentoDelInicio(ahora = new Date()) {
  const partes = Object.fromEntries(horaArgentina.formatToParts(ahora).map(({ type, value }) => [type, value]))
  const dia = Date.UTC(+partes.year, +partes.month - 1, +partes.day) / 86400000
  const hora = +partes.hour
  return { dia, franja: hora >= 19 || hora < 5 ? 'cena' : hora >= 15 ? 'merienda' : 'almuerzo' }
}

const comprable = (p) => p?.local?.slug && (p.local.abierto || p.local.programable) && Number(p.precio) > 0 && !p.agotado
const foto = (p) => p.foto && p.foto !== p.local.logo

function rotar(productos, indice) {
  const lista = [...productos].sort((a, b) => String(a.id).localeCompare(String(b.id)))
  if (!lista.length) return lista
  const inicio = ((indice % lista.length) + lista.length) % lista.length
  return [...lista.slice(inicio), ...lista.slice(0, inicio)]
}

/**
 * `paraHoy` es la lista del servidor para la franja, ya ordenada. Si no alcanza NO se rellena con
 * otra cosa: mejor pocas que un kilo de helado como almuerzo.
 */
export function seleccionarInicio({ productos, paraHoy = [], sliders, dia, franja, agendaOferta = null, ofertaProgramada = null, destacadoId = null }) {
  const ofertas = [...new Map(sliders.flatMap(s => s.productos)
    .filter(p => comprable(p) && Number(p.precioHabitual) > Number(p.precio))
    .map(p => [String(p.id), p])).values()]
  const conFoto = ofertas.filter(foto)
  const lunesPrimero = (((dia + 3) % 7) + 7) % 7
  const productoProgramado = Array.isArray(agendaOferta) ? agendaOferta[lunesPrimero] : null
  const programada = ofertaProgramada?.dia === dia && ofertaProgramada.producto?.id === productoProgramado
    ? ofertaProgramada.producto : null
  // Después de guardar una agenda, los días vacíos tienen un destacado regular.
  const oferta = Array.isArray(agendaOferta)
    ? (programada || sliders.flatMap(s => s.productos).find(p => p.id === productoProgramado && p.ofertaAgendable === true
        && !(ofertaProgramada?.producto?.id === p.id && ofertaProgramada.dia !== dia)))
    : rotar(conFoto.length ? conFoto : ofertas, dia)[0]
  const idsPromocionados = new Set(sliders.flatMap(s => s.productos.map(p => String(p.id))))
  const sirve = (p) => comprable(p) && foto(p) && !idsPromocionados.has(String(p.id))
  const delMomento = paraHoy.filter(sirve)
  const indice = dia + Math.max(0, Object.keys(FRANJAS_INICIO).indexOf(franja))
  const ordenados = [...delMomento, ...rotar(productos.filter(sirve), indice)]
  // El que fijó el admin (primero de Plataforma > Destacados) le gana a la rotación, no a la oferta del día.
  const fijado = destacadoId ? productos.find(p => String(p.id) === String(destacadoId) && comprable(p)) : null
  const destacado = oferta || fijado || ordenados[0] || null
  // Primero uno de cada comercio; si hay pocos abiertos, se completa con mas de los mismos.
  const locales = new Set()
  const primeros = []
  const repetidos = []
  for (const p of delMomento) {
    if (String(p.id) === String(destacado?.id)) continue
    if (locales.has(p.local.slug)) repetidos.push(p)
    else primeros.push(p)
    locales.add(p.local.slug)
  }
  const recomendaciones = [...primeros, ...repetidos].slice(0, 5)
  return { oferta: Boolean(oferta), destacado, recomendaciones }
}
