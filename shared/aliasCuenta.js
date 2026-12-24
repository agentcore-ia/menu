// El nombre que se escribe en el subdominio o la ruta y la cuenta real en la base.
// Lo usan el menu (src/MenuApp.jsx) y la vista previa al compartir (server/compartirMenu.js).
// Dominios propios de una cuenta (fuera de menu.net.ar): el dominio ES la cuenta.
export const CUENTA_POR_DOMINIO = {
  'deliverykiosco.capta.ar': 'delivery-de-kiosco',
  'ambrosia.capta.ar': 'ambrosia',
  'florian.capta.ar': 'florian',
  'dolce.capta.ar': 'dolce',
  'rollyva.capta.ar': 'roll-y-va',
  'mrpasteleria.capta.ar': 'mr-pasteleria',
  'milkeyhelados.capta.ar': 'milkey-helados',
  'papparella.capta.ar': 'papparella',
}

function slugify(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function normalizeAccountAlias(accountId) {
  const key = slugify(accountId ?? '')

  if (key === 'saborapampa') {
    return 'sabor-a-pampa'
  }

  // El subdominio pedido (lodetoto.menu.net.ar) se escribe distinto al
  // slug real de la cuenta en la base (lo-de-totto).
  if (key === 'lodetoto') {
    return 'lo-de-totto'
  }

  // cian-boutique.menu.net.ar: el local lo pidio al reves de su slug
  // (boutique-cian).
  if (key === 'cian-boutique') {
    return 'boutique-cian'
  }

  // craftburguer.menu.net.ar: un subdominio no puede llevar guion en el medio
  // sin que se lo escriban, y el slug de la cuenta si lo tiene.
  if (key === 'craftburguer') {
    return 'craft-burguer'
  }

  // Las cuentas nuevas: el subdominio va sin guiones (laargenta.menu.net.ar) y el
  // slug de la cuenta en la base los lleva.
  if (key === 'laargenta') return 'la-argenta'
  if (key === 'mayoristahelado') return 'grupo-lea'
  if (key === 'copetinsandwich') return 'copetin-sandwich'
  if (key === 'elcopetinensandwich') return 'copetin-sandwich'
  if (key === 'kiosco9') return 'kiosco-9-de-julio'
  if (key === 'deliverykiosco') return 'delivery-de-kiosco'
  if (key === 'moliexpress') return 'moli-express'
  if (key === 'puntowaffle') return 'punto-waffle'
  if (key === 'todoempanadas') return 'todo-empanadas'
  if (key === 'yohelados') return 'yo-helados'

  return accountId
}

/**
 * La cuenta que abre una direccion, igual que la decide el menu en el navegador:
 * dominio propio, subdominio (<local>.capta.ar / <local>.menu.net.ar) o la ruta (menu.net.ar/<local>).
 * `subdominio` es el de shared/subdominioLocal.js (se pasa para no atar este archivo a ese).
 */
export function cuentaDeLaDireccion({ host, pathname, subdominio }) {
  const limpio = String(host ?? '').trim().toLowerCase().split(':')[0]
  if (CUENTA_POR_DOMINIO[limpio]) return CUENTA_POR_DOMINIO[limpio]
  if (subdominio) return subdominio === 'bruder' ? 'bruderpizza' : normalizeAccountAlias(subdominio)
  const primera = String(pathname ?? '').split('/').filter(Boolean)[0]
  if (!primera) return null
  try {
    return normalizeAccountAlias(decodeURIComponent(primera))
  } catch {
    return null
  }
}
