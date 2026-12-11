export const PANTALLAS_TRAFICO = ['inicio','negocios','busqueda','beneficios','negocio','producto','carrito','checkout','seguimiento','pedidos','guardados','perfil','registro','puntos','mandado']
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

export function limpiarVisita(body) {
  if (!body || ![body.id, body.sesion, body.visitante].every((v) => typeof v === 'string' && UUID.test(v))) return null
  if (!PANTALLAS_TRAFICO.includes(body.pantalla) || !['celular','computadora','app'].includes(body.dispositivo)) return null
  const negocio = body.negocio || ''
  if (typeof negocio !== 'string' || (negocio && !/^[a-z0-9][a-z0-9-]{0,99}$/.test(negocio))) return null
  if (!Number.isInteger(body.segundos) || body.segundos < 0 || body.segundos > 86400 || typeof body.activo !== 'boolean') return null
  return { p_id: body.id, p_sesion: body.sesion, p_visitante: body.visitante, p_pantalla: body.pantalla, p_negocio: negocio, p_dispositivo: body.dispositivo, p_segundos: body.segundos, p_activo: body.activo }
}

/** Cuenta únicamente el tiempo en que la pantalla está visible. */
export function contadorVisible(ahora = () => performance.now()) {
  let desde = null
  let acumulado = 0
  return {
    iniciar() { if (desde === null) desde = ahora() },
    pausar() { if (desde !== null) { acumulado += Math.max(0, ahora() - desde); desde = null } },
    segundos() { return Math.min(86400, Math.floor((acumulado + (desde === null ? 0 : Math.max(0, ahora() - desde))) / 1000)) },
  }
}
