import { momentoDelInicio } from './inicioDinamico.js'
import { UUID_PRODUCTO } from './slidersCapta.js'

export const RUTA_AGENDA_OFERTAS = '/capta_ajustes?clave=eq.oferta_dia_semanal&select=valor'

export function leerAgendaOferta(valor) {
  if (!Array.isArray(valor) || valor.length !== 7) return null
  return Array.from(valor, entrada => {
    const productoId = typeof entrada === 'string' ? entrada : entrada?.productoId
    if (typeof productoId !== 'string' || !UUID_PRODUCTO.test(productoId)) return null
    const precio = typeof entrada === 'string' ? null : entrada.precio
    if (precio !== null && (!Number.isInteger(precio) || precio <= 0 || precio > 100000000)) return null
    return { productoId: productoId.toLowerCase(), precio }
  })
}

export function ofertaDiariaVigente(agenda, ahora = new Date()) {
  const { dia } = momentoDelInicio(ahora)
  const indice = (((dia + 3) % 7) + 7) % 7
  const oferta = agenda?.[indice]
  return oferta?.precio > 0 ? { ...oferta, dia } : null
}
