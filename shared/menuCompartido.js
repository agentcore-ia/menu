import { esDominioDeLaApp } from './appCapta.js'

const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/
const RESERVADAS = new Set(['pedi', 'demo', 'admin', 'api', 'assets', 'dishes', 'capta', 'menu', 'privacidad', 'eliminar-datos'])

export function enlaceMenuCapta(slug) {
  return typeof slug === 'string' && SLUG.test(slug) && !RESERVADAS.has(slug) ? `https://capta.ar/${slug}` : ''
}

/** Esta ruta abre la carta; no habilita pedidos ni cambia las reglas del servidor. */
export function cuentaMenuCompartido(host, pathname) {
  if (!esDominioDeLaApp(host)) return null
  const match = /^\/([^/]+)\/?$/.exec(String(pathname || ''))
  if (!match) return null
  try {
    const slug = decodeURIComponent(match[1])
    return SLUG.test(slug) && !RESERVADAS.has(slug) ? slug : null
  } catch {
    return null
  }
}

/** Solo los comercios publicados en la app tienen un enlace de carta en Capta. */
export function menuPublicadoEnCapta(menu) {
  const st = menu?.businessHours?._settings
  return Boolean(
    menu && st?.captaVitrina !== false && !menu.presentation?.isDeleted
    && (st?.deliveryCapta === true || menu.captaSoloApp === true)
    && menu.categories?.some(c => c.items?.length > 0),
  )
}
