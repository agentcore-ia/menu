// La cuenta del cliente de Capta Delivery (/api/delivery/cuenta). El menu no
// guarda nada: le pasa el pedido al dashboard (/api/public/cuenta), que manda
// el codigo por WhatsApp, verifica y lleva las sesiones.
//
//   POST { accion: "pedir_codigo", telefono }
//   POST { accion: "verificar", telefono, codigo, invitacion? }   -> { token, cliente, invitacion }
//   POST { accion: "invitacion", codigo }   -> lo que ofrece un link de invitacion
//   GET  (Authorization: Bearer <token>)              -> { cliente, pedidos }
//   POST { accion: "actualizar" | "salir" } (con token)
//   POST { accion: "ruleta" | "girar" } (con token)  -> la ruleta de bienvenida
//   POST { accion: "ruleta_publica" }                 -> que se puede ganar, para invitar a registrarse
//   POST { accion: "proveedores" }                    -> que botones de Google/Facebook mostrar
//   POST { accion: "oauth_canjear", vale }            -> canjea la vuelta de Google/Facebook
//   GET  ?oauth=google|facebook&volver=<pagina>       -> manda a la red (pasando por el dashboard)
//   POST { accion: "registrar_dispositivo", dispositivo, plataforma, pedidoId?, trackingToken? } -> avisos de la app
//   POST { accion: "eliminar_cuenta", confirmo: "ELIMINAR" } (con token) -> borra la cuenta
//   POST { accion: "solicitud", tipo, nombre, telefono, ciudad, ... } -> sumar un negocio / ser repartidor
import { getServerConfig } from './config.js'
import { celularValido, MENSAJE_CELULAR_INVALIDO } from '../shared/celular.js'
import { cuentaPuedeUsarBeneficios } from '../shared/beneficiosCuenta.js'
import { pedirCuentaUpstream } from './cuentaUpstream.js'

const ACCIONES = new Set([
  'pedir_codigo', 'verificar', 'invitacion', 'actualizar', 'salir', 'ruleta', 'girar', 'ruleta_publica', 'proveedores', 'oauth_canjear',
  'registrar_dispositivo', 'eliminar_cuenta', 'solicitud', 'girar_anonimo', 'canjear_vale', 'oauth_registrar_celular', 'registrar_sin_codigo',
])

export async function cuenta(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  const config = getServerConfig()
  const base = String(config.dashboardUrl || '').replace(/\/+$/, '')
  if (!base) {
    res.status(503).json({ message: 'Las cuentas no están disponibles en este momento.' })
    return
  }

  // Entrar con Google o Facebook: el dashboard hace todo el ida y vuelta con la red.
  if (req.method === 'GET') {
    const q = new URL(req.url || '/', 'http://local').searchParams
    const red = q.get('oauth')
    if (red === 'google' || red === 'facebook') {
      res.setHeader('Location', `${base}/api/public/cuenta/oauth/${red}?${new URLSearchParams({ volver: q.get('volver') || '' })}`)
      res.status(302).end()
      return
    }
  }

  const autorizacion = String(req.headers?.authorization || '')
  const token = /^Bearer\s+[a-f0-9]{64}$/i.test(autorizacion) ? autorizacion : ''

  let cuerpo
  if (req.method === 'POST') {
    const b = req.body ?? {}
    if (!ACCIONES.has(b.accion)) {
      res.status(400).json({ message: 'Acción desconocida.' })
      return
    }
    if (b.accion === 'girar_anonimo' && (!celularValido(b.telefono) || String(b.nombre || '').trim().length < 2)) {
      res.status(400).json({ message: !celularValido(b.telefono) ? MENSAJE_CELULAR_INVALIDO : 'Completá tu nombre para registrarte y jugar.' })
      return
    }
    // Solo lo que corresponde a cada accion: nada mas viaja al dashboard.
    cuerpo = {
      accion: b.accion,
      telefono: b.telefono,
      codigo: b.codigo,
      ...(b.accion === 'verificar' ? { invitacion: b.invitacion, vinculo: b.vinculo } : {}),
      // Por donde llego (src/embudo.js): el dashboard lo guarda en la cuenta y lo valida.
      ...(['verificar', 'registrar_sin_codigo', 'oauth_registrar_celular'].includes(b.accion) && b.origen && typeof b.origen === 'object'
        ? { origen: { canal: String(b.origen.canal || '').slice(0, 30), campania: b.origen.campania ? String(b.origen.campania).slice(0, 80) : null } }
        : {}),
      ...(b.accion === 'oauth_canjear' ? { vale: b.vale } : {}),
      ...(b.accion === 'oauth_registrar_celular' ? { vinculo: b.vinculo } : {}),
      ...(b.accion === 'canjear_vale' ? { valeRuleta: b.valeRuleta } : {}),
      ...(b.accion === 'girar_anonimo' ? { nombre: String(b.nombre).trim().slice(0, 100) } : {}),
      ...(b.accion === 'registrar_sin_codigo' ? { nombre: String(b.nombre || '').trim().slice(0, 80) } : {}),
      ...(b.accion === 'registrar_dispositivo'
        ? { dispositivo: b.dispositivo, plataforma: b.plataforma, pedidoId: b.pedidoId, trackingToken: b.trackingToken }
        : {}),
      ...(b.accion === 'salir' && b.dispositivo ? { dispositivo: b.dispositivo } : {}),
      ...(b.accion === 'eliminar_cuenta' ? { confirmo: b.confirmo } : {}),
      // "Quiero sumar mi negocio" / "Quiero ser repartidor" (Perfil).
      ...(b.accion === 'solicitud'
        ? Object.fromEntries(['tipo', 'nombre', 'ciudad', 'negocio', 'rubro', 'vehiculo', 'mensaje'].filter((k) => k in b).map((k) => [k, b[k]]))
        : {}),
      ...(b.accion === 'actualizar'
        ? Object.fromEntries(['nombre', 'direccion', 'barrio', 'ciudad'].filter((k) => k in b).map((k) => [k, b[k]]))
        : {}),
    }
  } else if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST')
    res.status(405).json({ message: 'Método no permitido.' })
    return
  }

  try {
    const respuesta = await pedirCuentaUpstream(base, {
      method: req.method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: token } : {}),
        ...(cuerpo?.accion === 'girar_anonimo'
          ? { 'x-capta-ip': String(req.headers?.['x-vercel-forwarded-for'] || req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim().slice(0, 64) }
          : {}),
      },
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      signal: AbortSignal.timeout(15000),
    })
    const texto = await respuesta.text()
    let datos = {}
    try {
      datos = texto ? JSON.parse(texto) : {}
    } catch {
      datos = {}
    }
    res.status(respuesta.status).json(datos)
  } catch {
    res.status(502).json({ message: 'No pudimos conectar. Probá de nuevo en un rato.' })
  }
}

/**
 * El celular verificado de una sesion (lo confirma el dashboard), o null si
 * el token no vale. Lo usa la creacion del pedido para dejar usar puntos.
 */
export async function celularDeLaSesion(token) {
  const t = String(token || '')
  if (!/^[a-f0-9]{64}$/i.test(t)) return null
  const base = String(getServerConfig().dashboardUrl || '').replace(/\/+$/, '')
  if (!base) return null
  try {
    const respuesta = await pedirCuentaUpstream(base, {
      headers: { Authorization: `Bearer ${t}` },
      signal: AbortSignal.timeout(8000),
    })
    if (!respuesta.ok) return null
    const datos = await respuesta.json()
    return datos?.cliente?.telefono && cuentaPuedeUsarBeneficios(datos.cliente) ? String(datos.cliente.telefono) : null
  } catch {
    return null
  }
}
