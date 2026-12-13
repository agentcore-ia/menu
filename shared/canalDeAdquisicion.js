// De donde vino una visita al menu: el canal de adquisicion del embudo de conversion.
//
// Lo decide el navegador al abrir la pagina (con la URL, el referrer y el navegador) y lo vuelve a
// limpiar el servidor (canalValido). Orden: lo que dice el link (utm / ?src=) le gana a todo, despues
// las marcas de los anuncios (fbclid, gclid), despues capta.ar y el QR de la mesa, despues de que sitio
// venia, y por ultimo el navegador de Instagram/Facebook. Nada de eso = "directo".
//
// Para medir un anuncio o un posteo con precision, el link tiene que llevar utm_source (por ejemplo
// ?utm_source=meta&utm_campaign=promo-diciembre): WhatsApp e Instagram muchas veces no mandan referrer.
//
//   node --test shared/canalDeAdquisicion.test.mjs

export const CANALES = {
  meta_ads: 'Anuncios de Meta',
  google_ads: 'Anuncios de Google',
  instagram: 'Instagram',
  facebook: 'Facebook',
  whatsapp: 'WhatsApp',
  google: 'Google',
  tiktok: 'TikTok',
  capta: 'capta.ar',
  qr_mesa: 'QR de la mesa',
  campania: 'Otra campaña',
  otro_sitio: 'Otro sitio',
  directo: 'Directo',
}

const PAGOS = /^(cpc|ppc|paid|paid_social|ads?|cpm|display|paidsocial|pago)$/i

/** utm_source (o ?src=) a un canal. */
function canalDeLaFuente(fuente, medio) {
  const f = String(fuente || '').toLowerCase().trim()
  const pago = PAGOS.test(String(medio || '').trim())
  if (!f) return null
  if (/^(meta|fb_ads|facebook_ads|ig_ads|instagram_ads|meta_ads)$/.test(f)) return 'meta_ads'
  if (/^(ig|instagram)/.test(f)) return pago ? 'meta_ads' : 'instagram'
  if (/^(fb|facebook)/.test(f)) return pago ? 'meta_ads' : 'facebook'
  if (/^(wa|whatsapp|wpp)/.test(f)) return 'whatsapp'
  if (/^(google|adwords|gads)/.test(f)) return pago || f !== 'google' ? 'google_ads' : 'google'
  if (/^tiktok/.test(f)) return 'tiktok'
  if (/^(qr|mesa)/.test(f)) return 'qr_mesa'
  if (/^capta/.test(f)) return 'capta'
  return 'campania'
}

function canalDelSitio(host) {
  const h = String(host || '').toLowerCase().replace(/^www\./, '')
  if (!h) return null
  if (/(^|\.)instagram\.com$/.test(h)) return 'instagram'
  if (/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/.test(h)) return 'facebook'
  if (/(^|\.)(whatsapp\.com|wa\.me)$/.test(h)) return 'whatsapp'
  if (/(^|\.)google\.[a-z.]+$/.test(h)) return 'google'
  if (/(^|\.)tiktok\.com$/.test(h)) return 'tiktok'
  if (/(^|\.)capta\.ar$/.test(h)) return 'capta'
  return 'otro_sitio'
}

const hostDe = (url) => {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

/**
 * @param {{ search?: string, referrer?: string, userAgent?: string, hostPropio?: string,
 *           desdeCapta?: boolean, mesa?: boolean }} datos
 * @returns {{ canal: string, campania: string | null }}
 */
export function canalDeLaVisita(datos = {}) {
  const q = new URLSearchParams(String(datos.search || '').replace(/^\?/, ''))
  const campania = (q.get('utm_campaign') || '').trim().slice(0, 80) || null
  const porLink = canalDeLaFuente(q.get('utm_source') || q.get('src'), q.get('utm_medium'))
  if (porLink) return { canal: porLink, campania }
  if (q.get('fbclid')) return { canal: 'meta_ads', campania }
  if (q.get('gclid') || q.get('gbraid') || q.get('wbraid')) return { canal: 'google_ads', campania }
  if (datos.desdeCapta) return { canal: 'capta', campania }
  if (datos.mesa) return { canal: 'qr_mesa', campania }
  const host = hostDe(datos.referrer)
  // Moverse dentro del mismo sitio no es venir de otro lado.
  const propio = String(datos.hostPropio || '').toLowerCase().replace(/^www\./, '')
  if (host && host.toLowerCase().replace(/^www\./, '') !== propio) {
    const sitio = canalDelSitio(host)
    if (sitio) return { canal: sitio, campania }
  }
  const ua = String(datos.userAgent || '')
  if (/Instagram/i.test(ua)) return { canal: 'instagram', campania }
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)) return { canal: 'facebook', campania }
  return { canal: 'directo', campania }
}

/**
 * El canal de una sesion "directa" es el ultimo canal no directo del mismo visitante si fue hace menos
 * de 7 dias (lo habitual: vio el anuncio, cerro, volvio a entrar escribiendo la direccion).
 */
export const DIAS_DE_RECUERDO = 7
export function canalConRecuerdo(actual, recordado, ahora = Date.now()) {
  if (actual.canal !== 'directo') return actual
  if (!recordado || !recordado.canal || recordado.canal === 'directo') return actual
  if (!(ahora - Number(recordado.at || 0) < DIAS_DE_RECUERDO * 86400000)) return actual
  return { canal: recordado.canal, campania: recordado.campania || null }
}

/** Lo que manda el navegador, limpio: nunca un canal inventado. */
export function canalValido(canal) {
  return Object.prototype.hasOwnProperty.call(CANALES, canal) ? canal : 'directo'
}
