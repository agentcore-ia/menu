// Medidor de la landing para restaurantes (somos.capta.ar). Entra por POST /api/embudo con
// `sitio: 'landing'`: la landing es estatica y no tiene base propia.
//
// El navegador manda la URL y el sitio del que vino; el canal lo decide ESTE servidor con las mismas
// reglas del embudo (shared/canalDeAdquisicion.js). Lo lee el panel en Plataforma > Landing.
//
//   node --test server/medidorLanding.test.mjs
import { canalConRecuerdo, canalDeLaVisita } from '../shared/canalDeAdquisicion.js'

const HOST = 'somos.capta.ar'
const PASOS = new Set(['visita', 'circuito', 'formulario', 'enviado'])
const ID = /^[a-f0-9]{16,40}$/
const ROBOT = /bot\b|bot\/|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|monitor/i

const texto = (v, largo) => String(v ?? '').replace(/\p{Cc}/gu, ' ').trim().slice(0, largo)
const canalDe = (llegada, userAgent) =>
  canalDeLaVisita({ search: texto(llegada?.q, 500), referrer: texto(llegada?.ref, 200), userAgent, hostPropio: HOST })

/** La fila a guardar, o null si no hay que contarla (robot, otro sitio o datos raros). */
export function filaDeLanding(cuerpo, { origen, userAgent }, ahora = Date.now()) {
  if (origen !== `https://${HOST}` || !userAgent || ROBOT.test(userAgent)) return null
  if (!PASOS.has(cuerpo?.evento) || !ID.test(String(cuerpo?.sesion || ''))) return null
  const antes = cuerpo.antes ? { ...canalDe(cuerpo.antes, ''), at: cuerpo.antes.at } : null
  const { canal, campania } = canalConRecuerdo(canalDe(cuerpo.llegada, userAgent), antes, ahora)
  const pagina = texto(cuerpo.pagina, 80)
  return {
    evento: cuerpo.evento,
    sesion: cuerpo.sesion,
    visitante: ID.test(String(cuerpo.visitante || '')) ? cuerpo.visitante : null,
    canal,
    campania: campania ? texto(campania, 80) || null : null,
    dispositivo: /iPad|Tablet/i.test(userAgent) ? 'tablet' : /Mobi|Android|iPhone/i.test(userAgent) ? 'celular' : 'computadora',
    pagina: /^\/[a-z0-9/_.-]*$/i.test(pagina) ? pagina : '/',
    interes: ['demo', 'circuito'].includes(cuerpo.interes) ? cuerpo.interes : null,
  }
}
