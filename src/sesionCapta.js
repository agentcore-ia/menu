// La sesion del cliente en Capta Delivery: el token que devolvio el dashboard
// al verificar el codigo de WhatsApp, guardado en ESTE telefono. El token es
// la llave de la cuenta; el resto (nombre, celular) es para mostrar sin
// esperar al servidor.
import { almacenDelNavegador, guardarDatos } from '../shared/datosDelCliente.js'
import { origenParaRegistro } from './embudo.js'

// Las acciones que pueden crear una cuenta: viajan con el origen de la visita (Plataforma > Usuarios).
const ACCIONES_DE_REGISTRO = new Set(['verificar', 'registrar_sin_codigo', 'oauth_registrar_celular'])

const CLAVE = 'capta-sesion'
const CLAVE_BENEFICIO = 'capta-beneficio-elegido'

export function leerBeneficioElegido() {
  try {
    return almacenDelNavegador()?.getItem(CLAVE_BENEFICIO) || ''
  } catch {
    return ''
  }
}

export function guardarBeneficioElegido(codigo) {
  try {
    if (codigo) almacenDelNavegador()?.setItem(CLAVE_BENEFICIO, codigo)
    else almacenDelNavegador()?.removeItem(CLAVE_BENEFICIO)
  } catch {
    // La selección sigue disponible en la pantalla actual.
  }
}

export function leerSesion() {
  try {
    const s = JSON.parse(almacenDelNavegador()?.getItem(CLAVE) || 'null')
    return s && /^[a-f0-9]{64}$/.test(String(s.token)) ? s : null
  } catch {
    return null
  }
}

const CLAVE_BIENVENIDA = 'capta-bienvenida-pendiente'

/** Lo que se le regalo a una cuenta NUEVA: se muestra una vez y se olvida. */
export function guardarBienvenida(lista) {
  try {
    window.sessionStorage?.setItem(CLAVE_BIENVENIDA, JSON.stringify(lista))
  } catch {
    // sin almacenamiento: simplemente no se muestra el aviso
  }
}

export function tomarBienvenida() {
  try {
    const crudo = window.sessionStorage?.getItem(CLAVE_BIENVENIDA)
    if (!crudo) return []
    window.sessionStorage?.removeItem(CLAVE_BIENVENIDA)
    const lista = JSON.parse(crudo)
    return Array.isArray(lista) ? lista : []
  } catch {
    return []
  }
}

export function guardarSesion(sesion) {
  try {
    almacenDelNavegador()?.setItem(CLAVE, JSON.stringify(sesion))
  } catch {
    // Sin almacenamiento (modo privado): la cuenta dura lo que dure la pagina.
  }
  // Su nombre y su celular quedan para completar el pedido en cualquier menu.
  // esMesa: no toca la direccion que ya tenia guardada en este telefono.
  const c = sesion?.cliente
  if (c?.telefono) {
    guardarDatos(almacenDelNavegador(), { name: c.nombre || '', phone: c.telefono }, { esMesa: true })
  }
  // La app de las tiendas escucha esto para anotar el celular en la cuenta (src/avisosApp.js).
  try {
    window.dispatchEvent(new Event('capta-sesion-guardada'))
  } catch {
    // sin ventana (tests)
  }
}

export function borrarSesion() {
  try {
    almacenDelNavegador()?.removeItem(CLAVE)
  } catch {
    // nada que borrar
  }
}

/** Actualiza los permisos temporales del servidor sin cambiar de cuenta ni pedir códigos. */
export async function refrescarSesionGuardada(token) {
  const datos = await pedirCuenta('GET', null, token)
  if (!datos?.cliente || leerSesion()?.token !== token) return null
  const sesion = { token, cliente: datos.cliente }
  if (JSON.stringify(leerSesion()?.cliente) !== JSON.stringify(datos.cliente)) guardarSesion(sesion)
  return sesion
}

/** Habla con /api/delivery/cuenta. Devuelve los datos o tira el mensaje para el cliente. */
export async function pedirCuenta(metodo, cuerpo, token) {
  if (cuerpo && ACCIONES_DE_REGISTRO.has(cuerpo.accion)) cuerpo = { ...cuerpo, origen: origenParaRegistro() }
  const respuesta = await fetch('/api/delivery/cuenta', {
    method: metodo,
    headers: {
      ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
    cache: 'no-store',
  })
  const datos = await respuesta.json().catch(() => ({}))
  if (!respuesta.ok) {
    const error = new Error(datos?.message || 'No pudimos completar. Probá de nuevo.')
    error.status = respuesta.status
    error.esperarSegundos = datos?.esperarSegundos ?? null
    throw error
  }
  return datos
}

/** "5492346587122" -> "2346 58-7122" para mostrar. */
export function celularLindo(telefono) {
  const t = String(telefono || '').replace(/\D/g, '').replace(/^549/, '')
  if (t.length !== 10) return telefono || ''
  const cod = t.startsWith('11') ? 2 : t.startsWith('2') || t.startsWith('3') ? 4 : 3
  const resto = t.slice(cod)
  return `${t.slice(0, cod)} ${resto.slice(0, resto.length - 4)}-${resto.slice(-4)}`
}
