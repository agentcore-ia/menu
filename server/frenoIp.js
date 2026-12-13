// Tope de pedidos por IP contra abuso: pedidos inventados, probar cupones o celulares al azar,
// mandar codigos de WhatsApp en cantidad (eso arriesga el numero de Capta).
//
// En memoria y por instancia de Vercel: no es exacto (cada instancia cuenta lo suyo y se
// reinicia), pero frena a un script que dispara desde una misma IP. Los topes son generosos
// porque en Argentina muchos celulares salen a internet por la misma IP (CGNAT).

const grupos = new Map()

export function ipDelCliente(req) {
  const h = req.headers || {}
  const primero = (v) => String(Array.isArray(v) ? v[0] : v || '').split(',')[0].trim()
  return primero(h['x-vercel-forwarded-for']) || primero(h['x-real-ip']) || primero(h['x-forwarded-for']) || req.socket?.remoteAddress || 'sin-ip'
}

/** Anota un uso. Devuelve 0 si puede seguir o los segundos que faltan para liberarse. */
export function anotarUso(grupo, clave, max, ventanaMs, ahora = Date.now()) {
  let usos = grupos.get(grupo)
  if (!usos) grupos.set(grupo, (usos = new Map()))
  if (usos.size > 2000) {
    for (const [k, v] of usos) if (ahora - v.desde >= ventanaMs) usos.delete(k)
  }
  const uso = usos.get(clave)
  if (!uso || ahora - uso.desde >= ventanaMs) {
    usos.set(clave, { desde: ahora, cuantos: 1 })
    return 0
  }
  uso.cuantos += 1
  return uso.cuantos > max ? Math.ceil((uso.desde + ventanaMs - ahora) / 1000) : 0
}

/** true si lo freno (y ya respondio 429). */
export function frenarPorIp(req, res, grupo, max, ventanaMs) {
  const espera = anotarUso(grupo, ipDelCliente(req), max, ventanaMs)
  if (!espera) return false
  res.setHeader('Retry-After', String(espera))
  res.status(429).json({
    error: 'DEMASIADOS_PEDIDOS',
    message: 'Hiciste muchos intentos seguidos. Esperá unos minutos y probá de nuevo.',
  })
  return true
}

const MIN = 60 * 1000

/** Los topes de cada cosa, en un solo lugar. */
export const TOPES = {
  pedido: [20, 10 * MIN],
  codigoWhatsapp: [10, 60 * MIN],
  cuenta: [150, 10 * MIN],
  cupones: [60, 10 * MIN],
  mandados: [60, 10 * MIN],
  zonaDeEnvio: [150, 10 * MIN],
  puntos: [60, 10 * MIN],
  // Pasos del embudo: hasta 3 por visita; muchos celulares comparten IP.
  embudo: [400, 10 * MIN],
}

/** Las acciones de la cuenta que mandan un WhatsApp o crean algo sin estar logueado. */
export const ACCIONES_QUE_MANDAN = new Set(['pedir_codigo', 'girar_anonimo', 'solicitud'])
