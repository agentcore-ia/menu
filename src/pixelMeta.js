// Pixel de Meta en capta.ar (13/12/2026): para que la campana "ruleta" de Meta Ads optimice por
// registros y pedidos, no por visitas. Solo corre en capta.ar (no en menu.net.ar ni en los dominios
// propios de cada local). Eventos: PageView al entrar, CompleteRegistration al dejar los datos para
// girar la ruleta / crear la cuenta, Lead al girar, Purchase al confirmar un pedido.
// El ID del conjunto de datos lo crea el usuario en el Administrador de eventos (cuenta Monexa).
export const META_PIXEL_ID = '2396921607727958'

const HOSTS = new Set(['capta.ar', 'www.capta.ar'])
let iniciado = false

function habilitado() {
  if (typeof window === 'undefined' || !META_PIXEL_ID) return false
  return HOSTS.has(window.location.hostname)
}

function iniciar() {
  if (iniciado) return true
  if (!habilitado()) return false
  iniciado = true
  !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
  n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
  document,'script','https://connect.facebook.net/en_US/fbevents.js');
  window.fbq('init', META_PIXEL_ID)
  window.fbq('track', 'PageView')
  return true
}

/** Llamar una vez al abrir capta.ar o un menu dentro de capta.ar. */
export function iniciarPixelMeta() {
  try { iniciar() } catch { /* el pixel nunca puede romper la pantalla */ }
}

/** Evento estandar de Meta. `idEvento` evita contar dos veces el mismo (p. ej. el id del pedido). */
export function eventoMeta(nombre, datos = {}, idEvento) {
  try {
    if (!iniciar()) return
    window.fbq('track', nombre, datos, idEvento ? { eventID: String(idEvento) } : undefined)
  } catch { /* nada */ }
}
