// "Envio a cargo del local": hay locales con Capta que le regalan el envio al cliente y lo pagan
// ellos. Se prende desde el panel de Capta (horarios._settings.captaEnvioPagaElLocal).
//
// El cliente ve y paga $0 de envio (pedidos.delivery_fee) y el precio de la zona queda aparte, en
// pedidos.envio_a_cargo_local: de ahi Capta cobra el viaje, descontandoselo al local.

export function envioLoPagaElLocal(ajustes) {
  return ajustes?.deliveryCapta === true && ajustes?.captaEnvioPagaElLocal === true && !(montoEnvioGratis(ajustes) > 0)
}

/**
 * Desde que monto de comida el envio lo paga el local (horarios._settings.captaEnvioGratisDesde).
 * 0 = sin minimo. Con minimo manda el monto, aunque este prendido "lo paga siempre el local":
 * debajo paga el cliente (14/12: Milkey regalaba el envio a pedidos de $8000). Gemelo de la base
 * (pedidos_envio_a_cargo_local / pedidos_envio_capta_obligatorio) y de lib/envioDelLocal.ts del panel.
 */
export function montoEnvioGratis(ajustes) {
  const n = Math.round(Number(ajustes?.captaEnvioGratisDesde))
  return ajustes?.deliveryCapta === true && Number.isFinite(n) && n > 0 ? n : 0
}

/** Si en ESTE pedido el envio lo paga el local. `comida`: subtotal de los productos. */
export function localPagaElEnvio(ajustes, comida) {
  const desde = montoEnvioGratis(ajustes)
  if (desde > 0) return (Number(comida) || 0) >= desde
  return envioLoPagaElLocal(ajustes)
}

/** La cotizacion como la ve el cliente: la misma zona y las mismas opciones, sin costo. */
export function cotizacionSinCosto(cotizacion) {
  if (!cotizacion || typeof cotizacion !== 'object') return cotizacion
  const gratis = (x) => (x && typeof x === 'object' ? { ...x, ...(x.fee === undefined ? {} : { fee: 0 }) } : x)
  const salida = gratis(cotizacion)
  if (salida.zone) salida.zone = gratis(salida.zone)
  if (Array.isArray(salida.candidates)) {
    salida.candidates = salida.candidates.map((c) => ({ ...gratis(c), ...(c?.zone ? { zone: gratis(c.zone) } : {}) }))
  }
  if (Array.isArray(salida.posibles)) salida.posibles = salida.posibles.map(gratis)
  // El aviso de "hay dos zonas posibles" habla de precios que el cliente no paga.
  if (salida.posibles) delete salida.aviso
  return salida
}
