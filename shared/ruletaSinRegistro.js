// El navegador conserva el vale; el premio real y su canje los valida el servidor.
export const CLAVE_GIRO_SIN_CUENTA = 'capta-ruleta-sin-cuenta'
export const CLAVE_REGISTRO_RULETA = 'capta-registro-ruleta-pendiente'

export function guardarRegistroRuleta(almacen, registro) {
  try { almacen?.setItem(CLAVE_REGISTRO_RULETA, JSON.stringify(registro)) } catch { /* Sigue en esta pantalla. */ }
}

export function leerRegistroRuleta(almacen) {
  try {
    const registro = JSON.parse(almacen?.getItem(CLAVE_REGISTRO_RULETA) || 'null')
    return String(registro?.nombre || '').trim().length >= 2 && /^549\d{10}$/.test(registro?.telefono || '') ? registro : null
  } catch { return null }
}

export function prepararGiroSinCuenta(resultado, ahora = Date.now()) {
  if (resultado?.ok !== true || !Array.isArray(resultado.gajos) || resultado.gajos.length < 2) return null
  if (!Number.isInteger(resultado.indice) || resultado.indice < 0 || resultado.indice >= resultado.gajos.length) return null
  if (resultado.premio && !/^[a-f0-9]{48}$/.test(String(resultado.vale || ''))) return null
  return {
    ...resultado,
    venceAt: ahora + Math.max(1, Math.min(30, Number(resultado.valeDias) || 7)) * 86400000,
  }
}

export function leerGiroSinCuenta(almacen, ahora = Date.now()) {
  try {
    const giro = JSON.parse(almacen?.getItem(CLAVE_GIRO_SIN_CUENTA) || 'null')
    if (!giro || !Number.isFinite(giro.venceAt) || giro.venceAt <= ahora) return null
    return prepararGiroSinCuenta(giro, ahora) ? giro : null
  } catch {
    return null
  }
}

export function guardarGiroSinCuenta(almacen, giro) {
  try { almacen?.setItem(CLAVE_GIRO_SIN_CUENTA, JSON.stringify(giro)) } catch { /* Sigue disponible en esta pantalla. */ }
}

export function borrarGiroSinCuenta(almacen) {
  try {
    almacen?.removeItem(CLAVE_GIRO_SIN_CUENTA)
    almacen?.removeItem(CLAVE_REGISTRO_RULETA)
  } catch { /* La cuenta ya tiene el premio. */ }
}
