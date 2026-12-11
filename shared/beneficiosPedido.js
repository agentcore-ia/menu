export const MENSAJE_BENEFICIOS_NO_ACUMULABLES = 'Los beneficios no son acumulables. Elegí uno por pedido.'

/** Un cupón, código, canje de puntos o premio por pedido de Capta. */
export function validarBeneficiosDelPedido(payload, deLaApp = payload.desdeVitrina === true) {
  if (!deLaApp) return
  const codigos = [payload.cuponCapta, payload.codigoDescuento]
  const codigosInvalidos = codigos.some((c) => c != null && typeof c !== 'string')
  const premios = (Array.isArray(payload.redemptions) ? payload.redemptions : [])
    .reduce((total, r) => total + Math.max(1, Number.parseInt(r?.quantity, 10) || 1), 0)
  const cantidad = codigos.filter((c) => typeof c === 'string' && c.trim()).length
    + (Number(payload.puntosCapta) > 0 ? 1 : 0) + premios
  if (codigosInvalidos || cantidad > 1) {
    const error = new Error(MENSAJE_BENEFICIOS_NO_ACUMULABLES)
    error.code = 'BENEFICIO_NO_ACUMULABLE'
    error.statusCode = 422
    throw error
  }
}
