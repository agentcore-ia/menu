// Embudo de conversion (visita -> carrito -> checkout -> pedido), lo que hace el servidor del menu.
//
// El navegador manda cada paso UNA vez por sesion (src/embudo.js) a POST /api/embudo; aca se valida,
// se pasa del slug del local a su id y se guarda en embudo_eventos (tabla cerrada: solo la clave de
// servicio). El paso "pedido" lo anota el servidor al crear el pedido (registrarPedidoEnEmbudo), no el
// navegador: asi no se puede inventar ni se pierde si el cliente cierra la pestaña.
//
// Nunca rompe nada: si falla, el menu y el pedido siguen como siempre. Lo lee el panel de Capta
// (Dashboard-agentcore /api/admin/conversion).
import { canalValido } from '../shared/canalDeAdquisicion.js'
import { filaDeLanding } from './medidorLanding.js'

const PASOS = new Set(['visita', 'carrito', 'checkout'])
const ID = /^[A-Za-z0-9_-]{8,64}$/
const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const texto = (v, largo) => {
  const t = String(v ?? '').replace(/\p{Cc}/gu, ' ').trim()
  return t ? t.slice(0, largo) : null
}

function slugDe(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function cabeceras(config) {
  const clave = config.supabaseWriteApiKey || config.supabaseApiKey
  return { apikey: clave, Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' }
}

// El id de cada local, por instancia: una visita no tiene que costar una consulta mas.
const idsPorSlug = new Map()
async function idDelLocal(config, cuenta) {
  const slug = slugDe(cuenta)
  if (!slug) return null
  const guardado = idsPorSlug.get(slug)
  if (guardado && Date.now() - guardado.at < 30 * 60 * 1000) return guardado.id
  const res = await fetch(`${config.supabaseUrl}/rest/v1/restaurants?slug=ilike.${encodeURIComponent(slug)}&select=id&limit=1`, { headers: cabeceras(config) })
  if (!res.ok) return null
  const filas = await res.json()
  const id = filas?.[0]?.id || null
  if (idsPorSlug.size > 500) idsPorSlug.clear()
  idsPorSlug.set(slug, { id, at: Date.now() })
  return id
}

async function insertar(config, fila, tabla = 'embudo_eventos') {
  // Repetido (mismo paso en la misma sesion): la base lo rechaza con 409 y se ignora.
  const res = await fetch(`${config.supabaseUrl}/rest/v1/${tabla}`, {
    method: 'POST',
    headers: { ...cabeceras(config), Prefer: 'return=minimal' },
    body: JSON.stringify(fila),
  })
  if (!res.ok && res.status !== 409) throw new Error(`embudo ${res.status}`)
}

/** Lo que el navegador dice de la sesion, limpio. null si no sirve. */
export function atribucionLimpia(a) {
  if (!a || typeof a !== 'object') return null
  const sesion = String(a.sesion || '')
  if (!ID.test(sesion)) return null
  const visitante = ID.test(String(a.visitante || '')) ? String(a.visitante) : null
  const dispositivo = ['celular', 'computadora', 'tablet'].includes(a.dispositivo) ? a.dispositivo : null
  return { sesion, visitante, canal: canalValido(a.canal), campania: texto(a.campania, 80), dispositivo }
}

/** POST /api/embudo — { cuenta, evento, atribucion, desdeVitrina }. Responde siempre 204. */
export async function embudo(req, res, config) {
  try {
    let cuerpo = req.body
    // sendBeacon/keepalive pueden llegar como texto.
    if (typeof cuerpo === 'string') cuerpo = JSON.parse(cuerpo || '{}')
    // La landing para restaurantes (somos.capta.ar) usa la misma puerta, con su tabla.
    if (cuerpo?.sitio === 'landing') {
      const fila = req.method === 'POST' ? filaDeLanding(cuerpo, { origen: req.headers?.origin, userAgent: String(req.headers?.['user-agent'] || '') }) : null
      if (fila) await insertar(config, fila, 'landing_eventos')
      res.status(204).end()
      return
    }
    const evento = String(cuerpo?.evento || '')
    const a = atribucionLimpia(cuerpo?.atribucion)
    if (req.method === 'POST' && PASOS.has(evento) && a) {
      const restaurantId = await idDelLocal(config, cuerpo?.cuenta)
      if (restaurantId) {
        await insertar(config, {
          restaurant_id: restaurantId,
          evento,
          sesion: a.sesion,
          visitante: a.visitante,
          canal: a.canal,
          campania: a.campania,
          dispositivo: a.dispositivo,
          desde_vitrina: cuerpo?.desdeVitrina === true,
        })
      }
    }
  } catch {
    // el embudo nunca rompe nada
  }
  res.status(204).end()
}

/** El paso "pedido", desde la creacion del pedido. Nunca tira. */
export async function registrarPedidoEnEmbudo(config, { restaurantId, pedidoId, atribucion, desdeVitrina }) {
  try {
    const a = atribucionLimpia(atribucion)
    if (!a || !ES_UUID.test(String(restaurantId || '')) || !ES_UUID.test(String(pedidoId || ''))) return
    await insertar(config, {
      restaurant_id: restaurantId,
      evento: 'pedido',
      sesion: a.sesion,
      visitante: a.visitante,
      canal: a.canal,
      campania: a.campania,
      dispositivo: a.dispositivo,
      desde_vitrina: desdeVitrina === true,
      pedido_id: pedidoId,
    })
  } catch {
    // el pedido ya se creo: el embudo no lo puede romper
  }
}
