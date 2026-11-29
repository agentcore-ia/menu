// Entrar con Google o Facebook desde capta.ar: el lado del navegador. Todo el ida y vuelta con la red
// lo hace el dashboard (lib/server/ingresoSocial.ts); aca solo se arma la ida y se lee la vuelta.
//
//   node --test shared/ingresoRedes.test.js

/** A donde ir para entrar con una red, volviendo a esta misma pagina (sin el "#"). */
export function urlParaEntrarCon(red, aqui) {
  const volver = String(aqui || '').split('#')[0]
  return `/api/delivery/cuenta?${new URLSearchParams({ oauth: red, volver })}`
}

/** Lo que trae el "#" al volver: { vale } o { error }, o null si no es una vuelta de una red. */
export function leerVueltaDeRed(hash) {
  const q = new URLSearchParams(String(hash || '').replace(/^#/, ''))
  const vale = q.get('capta_oauth')
  if (vale && /^[\w-]{20,80}$/.test(vale)) return { vale }
  const error = q.get('capta_oauth_error')
  if (error) return { error: /^[a-z]{2,20}$/.test(error) ? error : 'fallo' }
  return null
}

const MENSAJES = {
  cancelado: 'No se completó el ingreso. Podés probar de nuevo o entrar con tu celular.',
  vencido: 'Se venció el ingreso. Probá de nuevo.',
  apagado: 'Ese ingreso no está disponible ahora. Entrá con tu celular.',
}

export function mensajeDeErrorDeRed(motivo) {
  return MENSAJES[motivo] || 'No pudimos entrar con esa cuenta. Probá de nuevo o entrá con tu celular.'
}
