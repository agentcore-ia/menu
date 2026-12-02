// Las notificaciones de la APP de Capta Delivery (Play Store / App Store).
//
// La app es capta.ar adentro de Capacitor: cuando corre ahi, `window.Capacitor` trae los plugins nativos
// (no hace falta importarlos). En el navegador comun todo esto no hace nada.
//
// Que hace:
//   * al abrir la app pide permiso para avisar y consigue el token del celular (Firebase);
//   * lo anota en el panel: con la cuenta abierta, para todos sus pedidos; sin cuenta, al hacer un pedido,
//     solo para ESE pedido (mostrando su codigo de seguimiento);
//   * al tocar un aviso abre el seguimiento del pedido.
// Ver lib/server/pushApp.ts en el panel.
import { leerSesion } from './sesionCapta.js'

const capacitor = () => (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.() ? window.Capacitor : null)

/** Si capta.ar esta corriendo adentro de la app de las tiendas. */
export function enLaApp() {
  return Boolean(capacitor())
}

let tokenDelCelular = ''
let esperando = null
const pendientes = []

async function anotar(extra = {}) {
  if (!tokenDelCelular) {
    pendientes.push(extra)
    return
  }
  const sesion = leerSesion()
  try {
    await fetch('/api/delivery/cuenta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(sesion?.token ? { Authorization: `Bearer ${sesion.token}` } : {}) },
      body: JSON.stringify({ accion: 'registrar_dispositivo', dispositivo: tokenDelCelular, plataforma: capacitor()?.getPlatform?.() || 'android', ...extra }),
    })
  } catch {
    // Sin red: se vuelve a anotar la proxima vez que se abra la app.
  }
}

let escuchandoRedes = false

/** Lleva el vale de Google/Facebook a la vitrina, donde VueltaDeRedes lo canjea (como en la web). */
function abrirVueltaDeRed(url) {
  const m = String(url || '').match(/^ar\.capta\.delivery:\/\/oauth\/?\?(capta_oauth(?:_error)?=[\w-]{2,80})$/)
  if (!m) return
  // Un mismo link una sola vez (el link de arranque sigue ahi despues de recargar).
  try {
    if (window.sessionStorage.getItem('capta_vuelta_red') === m[1]) return
    window.sessionStorage.setItem('capta_vuelta_red', m[1])
  } catch {
    // sin almacenamiento: sigue igual
  }
  window.Capacitor?.Plugins?.Browser?.close?.()?.catch?.(() => {})
  const enLaVitrina = Boolean(document.querySelector('.cd-barra-inferior')) || /^\/(pedi)?$/.test(window.location.pathname)
  const base = enLaVitrina ? `${window.location.pathname}${window.location.search}` : '/pedi'
  window.location.replace(`${base}#${m[1]}`)
  // Si solo cambio el "#" el navegador no recarga: VueltaDeRedes lee el vale al montar.
  if (enLaVitrina) window.location.reload()
}

/** "Continuar con Google/Facebook" en la app: se entra en el navegador del celular y vuelve por aca. */
function escucharVueltaDeRedes(cap) {
  const app = cap?.Plugins?.App
  if (!app || escuchandoRedes) return
  escuchandoRedes = true
  app.addListener?.('appUrlOpen', (e) => abrirVueltaDeRed(e?.url))?.catch?.(() => {})
  // Si Android cerro la app mientras estaba en el navegador, vuelve abriendola con el link.
  app.getLaunchUrl?.()?.then?.((r) => abrirVueltaDeRed(r?.url))?.catch?.(() => {})
}

let escuchandoAtras = false

/**
 * El boton "atras" de Android: primero cierra lo que este abierto encima (los carteles cierran con Escape),
 * despues vuelve una pagina, y en la primera pagina deja la app en segundo plano (como las demas apps).
 */
function escucharAtras(cap) {
  const app = cap?.Plugins?.App
  if (!app || escuchandoAtras || cap.getPlatform?.() !== 'android') return
  escuchandoAtras = true
  const abierto = () => document.querySelector('[role="dialog"][aria-modal="true"]')
  app.addListener?.('backButton', (e) => {
    const cartel = abierto()
    if (cartel) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      // Si el cartel no cierra con Escape, se prueba con el historial.
      window.setTimeout(() => {
        if (abierto() === cartel && e?.canGoBack) window.history.back()
      }, 250)
      return
    }
    if (e?.canGoBack) window.history.back()
    else app.minimizeApp?.()?.catch?.(() => {})
  })?.catch?.(() => {})
}

/** Arranca una sola vez, al abrir la app: permiso, token y que hacer al tocar un aviso. */
export function iniciarAvisosDeLaApp() {
  const cap = capacitor()
  escucharVueltaDeRedes(cap)
  escucharAtras(cap)
  const push = cap?.Plugins?.PushNotifications
  if (!push || esperando) return esperando
  esperando = (async () => {
    try {
      await push.addListener('registration', (r) => {
        tokenDelCelular = String(r?.value || '')
        void anotar()
        while (pendientes.length) void anotar(pendientes.shift())
      })
      await push.addListener('registrationError', () => {})
      // Tocar el aviso: abre el seguimiento del pedido.
      await push.addListener('pushNotificationActionPerformed', (accion) => {
        const url = String(accion?.notification?.data?.url || '')
        // El seguimiento se abre en el visor de la vitrina, asi la barra de abajo sigue a la vista.
        const seguimiento = url.match(/^https:\/\/seguimiento\.capta\.ar\/seguimiento\/([a-f0-9-]{36})/i)
        if (seguimiento) window.location.href = `https://capta.ar/pedi?vista=pedidos&seguir=${seguimiento[1]}`
        else if (/^https:\/\/capta\.ar\//.test(url)) window.location.href = url
      })
      if (cap.getPlatform?.() === 'android') {
        await push.createChannel?.({ id: 'pedidos', name: 'Tus pedidos', description: 'Cuándo lo preparan, cuándo va en camino y cuándo llega', importance: 5, sound: 'default', vibration: true }).catch(() => {})
      }
      let permiso = await push.checkPermissions()
      if (permiso.receive === 'prompt' || permiso.receive === 'prompt-with-rationale') permiso = await push.requestPermissions()
      if (permiso.receive !== 'granted') return
      await push.register()
    } catch {
      // Sin Firebase o sin permiso: la app anda igual, sin avisos.
    }
  })()
  return esperando
}

/** Despues de entrar a la cuenta: el celular recibe los avisos de todos sus pedidos. */
export function avisarAlEntrar() {
  if (enLaApp()) void anotar()
}

if (typeof window !== 'undefined') window.addEventListener('capta-sesion-guardada', avisarAlEntrar)

/** Despues de hacer un pedido: el celular recibe los avisos de ESE pedido (con o sin cuenta). */
export function avisarDelPedido(pedidoId, trackingToken) {
  if (!enLaApp() || !pedidoId || !trackingToken) return
  void anotar({ pedidoId: String(pedidoId), trackingToken: String(trackingToken) })
}

/** El token del celular, para que al cerrar sesion deje de recibir los avisos de la cuenta. */
export function tokenDeAvisos() {
  return tokenDelCelular || ''
}
