// El subdominio de un local: totta.capta.ar y totta.menu.net.ar abren la cuenta "totta".
//
// capta.ar tiene un comodin (*.capta.ar) apuntando al menu, igual que menu.net.ar. Los que
// son de otra cosa (la app, el panel, el seguimiento) no son un local.
const SUFIJOS = ['.capta.ar', '.menu.net.ar']
const RESERVADOS = new Set(['www', 'app', 'seguimiento', 'delivery', 'pedi', 'api', 'admin', 'menu', 'mail', 'send'])

/** El subdominio (sin el dominio) si es el de un local; si no, null. */
export function subdominioDeLocal(host) {
  const limpio = String(host ?? '').trim().toLowerCase().split(':')[0].replace(/\.$/, '')
  for (const sufijo of SUFIJOS) {
    if (!limpio.endsWith(sufijo)) continue
    const sub = limpio.slice(0, -sufijo.length).split('.').filter(Boolean).at(-1)
    return sub && !RESERVADOS.has(sub) ? sub : null
  }
  return null
}
