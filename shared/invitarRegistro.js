// Cuando mostrarle el popup "creá tu cuenta y girá la ruleta" a alguien que entra a capta.ar sin cuenta.
//
// Aparece solo en el inicio, un ratito despues de entrar, y si dijo "Ahora no" no vuelve a saltar por
// unos dias (le queda la tarjeta del inicio para abrirlo cuando quiera).
//
//   node --test shared/invitarRegistro.test.js

export const CLAVE_INVITAR = 'capta-invitar-registro'
/** Despues de "Ahora no", cuanto tarda en volver a aparecer solo. */
export const DIAS_SIN_INVITAR = 3
/** Cuanto espera desde que abre la app: primero tiene que ver los comercios. */
export const ESPERA_MS = 2500

/** Si ya se puede volver a mostrar solo, segun cuando lo cerro por ultima vez (ms o null). */
export function puedeInvitar(cerradoAt, ahora = Date.now()) {
  const t = Number(cerradoAt)
  if (!Number.isFinite(t) || t <= 0) return true
  if (t > ahora) return true // un reloj que estaba adelantado no lo bloquea para siempre
  return ahora - t >= DIAS_SIN_INVITAR * 24 * 3600 * 1000
}

/** El icono de cada premio, por como se lee en la rueda. */
export function iconoDePremio(etiqueta) {
  const t = String(etiqueta || '').toLowerCase()
  if (/env[ií]o/.test(t)) return 'local_shipping'
  if (/%|off|descuento|desc\./.test(t)) return 'percent'
  if (/punto/.test(t)) return 'stars'
  return 'redeem'
}

/** Los premios distintos de la rueda (sin los gajos vacios), para las fichas del popup. */
export function premiosDeLaRueda(gajos) {
  const vistos = new Set()
  const salida = []
  for (const g of Array.isArray(gajos) ? gajos : []) {
    const etiqueta = String(g?.etiqueta || '').trim()
    if (!g?.premio || !etiqueta || vistos.has(etiqueta.toLowerCase())) continue
    vistos.add(etiqueta.toLowerCase())
    salida.push({ etiqueta, icono: iconoDePremio(etiqueta) })
  }
  return salida
}

export function leerCierreInvitacion(almacen) {
  try {
    return Number(almacen?.getItem(CLAVE_INVITAR)) || null
  } catch {
    return null
  }
}

export function guardarCierreInvitacion(almacen, ahora = Date.now()) {
  try {
    almacen?.setItem(CLAVE_INVITAR, String(ahora))
  } catch {
    // sin almacenamiento: vuelve a aparecer la proxima vez, nada mas
  }
}
