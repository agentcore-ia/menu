const horaArgentina = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
})

export const FRANJAS_INICIO = {
  almuerzo: { texto: 'Almuerzo', patron: /mila|ensalada|pollo|tarta|pasta|tostado|sandwich|bife|menu/ },
  merienda: { texto: 'Merienda', patron: /cafe|capuccino|capuchino|latte|chipa|cookie|medialuna|factura|torta|alfajor|helad|frappe|licuado|kilo|\bkg\b/ },
  cena: { texto: 'Cena', patron: /pizza|muzz|mozz|napolit|calabres|hambur|burger|empanad|sushi|lomito|picada/ },
}

export function momentoDelInicio(ahora = new Date()) {
  const partes = Object.fromEntries(horaArgentina.formatToParts(ahora).map(({ type, value }) => [type, value]))
  const dia = Date.UTC(+partes.year, +partes.month - 1, +partes.day) / 86400000
  const hora = +partes.hour
  return { dia, franja: hora >= 19 || hora < 5 ? 'cena' : hora >= 15 ? 'merienda' : 'almuerzo' }
}

const comprable = (p) => p?.local?.slug && (p.local.abierto || p.local.programable) && Number(p.precio) > 0 && !p.agotado
const foto = (p) => p.foto && p.foto !== p.local.logo
const normal = (p) => String(p.nombre ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

function rotar(productos, indice) {
  const lista = [...productos].sort((a, b) => String(a.id).localeCompare(String(b.id)))
  if (!lista.length) return lista
  const inicio = ((indice % lista.length) + lista.length) % lista.length
  return [...lista.slice(inicio), ...lista.slice(0, inicio)]
}

export function seleccionarInicio({ productos, sliders, dia, franja, agendaOferta = null, ofertaProgramada = null, destacadoId = null }) {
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
  const candidatos = productos.filter(p => comprable(p) && foto(p) && !idsPromocionados.has(String(p.id)))
  const patron = FRANJAS_INICIO[franja]?.patron
  const preferidos = candidatos.filter(p => patron?.test(normal(p)))
  const otros = candidatos.filter(p => !patron?.test(normal(p)))
  const indice = dia + Math.max(0, Object.keys(FRANJAS_INICIO).indexOf(franja))
  const ordenados = [...rotar(preferidos, indice), ...rotar(otros, indice)]
  // El que fijó el admin (primero de Plataforma > Destacados) le gana a la rotación, no a la oferta del día.
  const fijado = destacadoId ? productos.find(p => String(p.id) === String(destacadoId) && comprable(p)) : null
  const destacado = oferta || fijado || ordenados[0] || null
  const locales = new Set()
  const recomendaciones = []
  for (const p of ordenados) {
    if (String(p.id) === String(destacado?.id) || locales.has(p.local.slug)) continue
    locales.add(p.local.slug)
    recomendaciones.push(p)
    if (recomendaciones.length === 5) break
  }
  return { oferta: Boolean(oferta), destacado, recomendaciones }
}
