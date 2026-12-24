// La vista previa de un menu al compartir el link (WhatsApp, Facebook, Instagram...).
//
// Los robots no ejecutan JS: leen el HTML que se sirve. Antes, toda cuenta sin un html propio
// caia en host.html y se compartia como "HOST". Ahora vercel.json manda a los robots aca: si la
// cuenta tiene su html propio (troka.html, con su imagen armada), se devuelve ese; si no, el
// html generico con el nombre y la imagen del local sacados de la base.
import { cuentaDeLaDireccion } from '../shared/aliasCuenta.js'
import { subdominioDeLocal } from '../shared/subdominioLocal.js'

const ORIGEN = 'https://www.menu.net.ar'
const IMAGEN_DE_FABRICA = `${ORIGEN}/capta/marca/compartir.png`
const RESERVADAS = new Set(['pedi', 'demo', 'admin', 'api', 'assets', 'dishes', 'capta', 'menu', 'privacidad', 'eliminar-datos'])

const escapar = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// WhatsApp no siempre dibuja webp: se prefiere una imagen que si.
const sirve = (url) => typeof url === 'string' && /^https:\/\//.test(url) && !/\.webp(\?|$)/i.test(url)

/** El titulo que hay en un html (para saber si es el generico). */
function ogTitle(html) {
  return /property="og:title"\s+content="([^"]*)"/.exec(html)?.[1] ?? ''
}

async function traer(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4000) })
    return r.ok ? await r.text() : null
  } catch {
    return null
  }
}

/** Pone los datos del local en el html generico. */
export function conDatosDelLocal(html, { nombre, imagen, url }) {
  const titulo = `${nombre} | Menú digital`
  const descripcion = `Mirá el menú de ${nombre} y hacé tu pedido.`
  const meta = (attr, clave, valor) => {
    const re = new RegExp(`<meta ${attr}="${clave}" content="[^"]*"\\s*/?>`)
    const tag = `<meta ${attr}="${clave}" content="${escapar(valor)}" />`
    return (h) => (re.test(h) ? h.replace(re, tag) : h.replace('</head>', `    ${tag}\n  </head>`))
  }
  const pasos = [
    meta('name', 'description', descripcion),
    meta('property', 'og:title', titulo),
    meta('property', 'og:description', descripcion),
    meta('property', 'og:image', imagen),
    meta('property', 'og:site_name', nombre),
    meta('property', 'og:url', url),
    meta('name', 'twitter:title', titulo),
    meta('name', 'twitter:description', descripcion),
    meta('name', 'twitter:image', imagen),
  ]
  let out = pasos.reduce((h, paso) => paso(h), html)
  out = out.replace(/<title>[^<]*<\/title>/, `<title>${escapar(titulo)}</title>`)
  return out
}

/**
 * El html para el robot. `repository` es el del menu (getMenuByAccountId).
 * Devuelve null si la direccion no es de un local: se sirve lo de siempre.
 */
export async function paginaParaCompartir({ host, ruta, repository }) {
  const pathname = `/${String(ruta ?? '').replace(/^\/+/, '')}`
  const cuenta = cuentaDeLaDireccion({ host, pathname, subdominio: subdominioDeLocal(host) })
  if (!cuenta || RESERVADAS.has(cuenta) || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(cuenta)) return null

  const generico = await traer(`${ORIGEN}/host.html`)
  if (!generico) return null

  // Html propio de la cuenta: si existe, ya trae su imagen armada a mano.
  const propio = await traer(`${ORIGEN}/${cuenta}.html`)
  if (propio && ogTitle(propio) && ogTitle(propio) !== ogTitle(generico)) return propio

  let menu = null
  try {
    menu = await repository.getMenuByAccountId(cuenta)
  } catch {
    menu = null
  }
  if (!menu?.accountName) return null

  const branding = menu.presentation?.branding || {}
  const hero = menu.presentation?.hero || {}
  const imagen = [hero.image, branding.logo].find(sirve) || IMAGEN_DE_FABRICA
  const url = `https://${String(host || 'www.menu.net.ar').split(':')[0]}${pathname === '/' ? '' : pathname}`
  return conDatosDelLocal(generico, { nombre: menu.accountName, imagen, url })
}
