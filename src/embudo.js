// Embudo de conversion, del lado del navegador: visita -> carrito -> checkout (el pedido lo anota el
// servidor). Cada paso se manda UNA vez por sesion y por local. Sin datos personales: el visitante y
// la sesion son ids al azar.
//
// Sesion = una visita a un local en esta pestaña; despues de 30 minutos sin moverse empieza otra.
// El canal se decide al empezar la sesion (shared/canalDeAdquisicion.js) y viaja con cada paso y con
// el pedido. Nunca rompe nada: sin almacenamiento o sin red, simplemente no mide.
import { canalConRecuerdo, canalDeLaVisita } from '../shared/canalDeAdquisicion.js'

const INACTIVIDAD_MS = 30 * 60 * 1000
const CLAVE_VISITANTE = 'capta_visitante'
const CLAVE_RECUERDO = 'capta_ultimo_canal'
const claveSesion = (cuenta) => `capta_embudo_${String(cuenta || '').toLowerCase()}`

function idAlAzar() {
  try {
    const bytes = new Uint8Array(12)
    crypto.getRandomValues(bytes)
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`
  }
}

function leer(almacen, clave) {
  try {
    return JSON.parse(almacen.getItem(clave) || 'null')
  } catch {
    return null
  }
}
function guardar(almacen, clave, valor) {
  try {
    almacen.setItem(clave, JSON.stringify(valor))
  } catch {
    // modo privado o sin espacio: no se mide
  }
}

function visitante() {
  try {
    let v = localStorage.getItem(CLAVE_VISITANTE)
    if (!v) {
      v = idAlAzar()
      localStorage.setItem(CLAVE_VISITANTE, v)
    }
    return v
  } catch {
    return null
  }
}

function dispositivo() {
  const ua = navigator.userAgent || ''
  if (/iPad|Tablet/i.test(ua)) return 'tablet'
  if (/Mobi|Android|iPhone/i.test(ua)) return 'celular'
  return 'computadora'
}

/** La sesion de este local (la crea si no hay o si vencio). */
function sesionDe(cuenta, { desdeVitrina = false, mesa = false } = {}) {
  if (typeof window === 'undefined' || !cuenta) return null
  const ahora = Date.now()
  const clave = claveSesion(cuenta)
  let s = leer(sessionStorage, clave)
  if (!s || !s.sesion || ahora - Number(s.ultima || 0) > INACTIVIDAD_MS) {
    const visto = canalDeLaVisita({
      search: window.location.search,
      referrer: document.referrer,
      userAgent: navigator.userAgent,
      hostPropio: window.location.hostname,
      desdeCapta: desdeVitrina,
      mesa,
    })
    const recuerdo = leer(localStorage, CLAVE_RECUERDO)
    const final = canalConRecuerdo(visto, recuerdo, ahora)
    if (visto.canal !== 'directo') guardar(localStorage, CLAVE_RECUERDO, { ...visto, at: ahora })
    s = { sesion: idAlAzar(), canal: final.canal, campania: final.campania, pasos: [] }
  }
  s.ultima = ahora
  guardar(sessionStorage, clave, s)
  return s
}

/** Lo que va con el pedido para saber de que visita salio. */
export function atribucionDelPedido(cuenta, opciones) {
  const s = sesionDe(cuenta, opciones)
  if (!s) return undefined
  return { sesion: s.sesion, visitante: visitante(), canal: s.canal, campania: s.campania, dispositivo: dispositivo() }
}

/** Anota un paso del embudo (visita, carrito o checkout), una sola vez por sesion. */
export function registrarPaso(cuenta, evento, opciones = {}) {
  try {
    const s = sesionDe(cuenta, opciones)
    if (!s || s.pasos.includes(evento)) return
    s.pasos.push(evento)
    guardar(sessionStorage, claveSesion(cuenta), s)
    void fetch('/api/embudo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        cuenta,
        evento,
        desdeVitrina: opciones.desdeVitrina === true,
        atribucion: { sesion: s.sesion, visitante: visitante(), canal: s.canal, campania: s.campania, dispositivo: dispositivo() },
      }),
    }).catch(() => {})
  } catch {
    // el embudo nunca rompe el menu
  }
}

// ---- De donde llego la persona, para guardarlo en su cuenta al registrarse ----
// Aparte del recuerdo del embudo: ese lo pisa "capta.ar" cuando se entra a un local desde la vitrina,
// y aca importa por donde llego a la app (el anuncio, Instagram...). Gana la ultima llegada de afuera
// de los ultimos DIAS_DE_RECUERDO dias. Se anota al cargar, cuando la URL todavia tiene el fbclid/utm.
const CLAVE_ORIGEN = 'capta_origen_llegada'

export function anotarOrigenDeLlegada() {
  try {
    if (typeof window === 'undefined') return
    const visto = canalDeLaVisita({
      search: window.location.search,
      referrer: document.referrer,
      userAgent: navigator.userAgent,
      hostPropio: window.location.hostname,
    })
    if (visto.canal !== 'directo' && visto.canal !== 'capta') guardar(localStorage, CLAVE_ORIGEN, { ...visto, at: Date.now() })
  } catch {
    // sin almacenamiento no se mide
  }
}

/** { canal, campania } para mandar con el registro ("directo" si no llego de ningun lado medible). */
export function origenParaRegistro() {
  try {
    const ahora = Date.now()
    const propio = canalConRecuerdo({ canal: 'directo', campania: null }, leer(localStorage, CLAVE_ORIGEN), ahora)
    if (propio.canal !== 'directo') return propio
    const embudo = canalConRecuerdo({ canal: 'directo', campania: null }, leer(localStorage, CLAVE_RECUERDO), ahora)
    return embudo.canal === 'capta' ? { canal: 'directo', campania: null } : embudo
  } catch {
    return { canal: 'directo', campania: null }
  }
}

anotarOrigenDeLlegada()
