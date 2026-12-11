import { useEffect } from 'react'
import { contadorVisible } from '../shared/traficoCapta.js'

const selecciones = []
let visita = null
let detener = null
const uuid = () => window.crypto.randomUUID()
const leerId = (almacen, clave) => {
  const guardado = almacen.getItem(clave)
  if (/^[a-f0-9-]{36}$/i.test(guardado || '')) return guardado
  const id = uuid(); almacen.setItem(clave, id); return id
}
let visitanteMemoria
let sesionMemoria
function identidad() {
  try {
    const visitante = leerId(window.localStorage, 'capta-trafico-visitante')
    const ultima = Number(window.sessionStorage.getItem('capta-trafico-ultima'))
    if (Date.now() - ultima > 30 * 60000) window.sessionStorage.removeItem('capta-trafico-sesion')
    const sesion = leerId(window.sessionStorage, 'capta-trafico-sesion')
    window.sessionStorage.setItem('capta-trafico-ultima', String(Date.now()))
    return { visitante, sesion }
  } catch {
    visitanteMemoria ||= uuid(); sesionMemoria ||= uuid()
    return { visitante: visitanteMemoria, sesion: sesionMemoria }
  }
}

function actualizar() {
  const seleccion = selecciones.at(-1)
  const clave = seleccion ? `${seleccion.pantalla}:${seleccion.negocio}` : ''
  if (clave === visita?.clave) return
  detener?.(); detener = null; visita = null
  if (!seleccion) return
  const contador = contadorVisible()
  const datos = { id: uuid(), ...identidad(), pantalla: seleccion.pantalla, negocio: seleccion.negocio,
    dispositivo: window.Capacitor?.isNativePlatform?.() ? 'app' : window.matchMedia('(max-width: 767px)').matches ? 'celular' : 'computadora' }
  visita = { clave }
  let cerrado = false
  let visto = false
  const enviar = (activo, salida = false) => {
    if (!visto && !activo) return
    visto = true
    const body = JSON.stringify({ ...datos, segundos: contador.segundos(), activo })
    if (salida && navigator.sendBeacon?.('/api/delivery/trafico', new Blob([body], { type: 'application/json' }))) return
    void fetch('/api/delivery/trafico', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {})
  }
  const visibilidad = () => {
    if (document.hidden) { contador.pausar(); enviar(false, true) }
    else { contador.iniciar(); enviar(true) }
  }
  const salir = () => { contador.pausar(); enviar(false, true) }
  visibilidad()
  const intervalo = window.setInterval(() => {
    if (!document.hidden) {
      try { window.sessionStorage.setItem('capta-trafico-ultima', String(Date.now())) } catch { /* sin almacenamiento */ }
      enviar(true)
    }
  }, 20000)
  document.addEventListener('visibilitychange', visibilidad)
  window.addEventListener('pagehide', salir)
  window.addEventListener('pageshow', visibilidad)
  detener = () => {
    if (cerrado) return
    cerrado = true; salir(); window.clearInterval(intervalo)
    document.removeEventListener('visibilitychange', visibilidad)
    window.removeEventListener('pagehide', salir)
    window.removeEventListener('pageshow', visibilidad)
  }
}

export function useTrafico(pantalla, negocio = '', activo = true) {
  useEffect(() => {
    if (!activo) return undefined
    try {
      const seleccion = { pantalla, negocio }
      selecciones.push(seleccion); actualizar()
      return () => {
        selecciones.splice(selecciones.indexOf(seleccion), 1)
        actualizar()
      }
    } catch { return undefined } // La medición nunca debe impedir comprar.
  }, [pantalla, negocio, activo])
}
