// Los productos que el cliente marco con el corazon.
//
// Viven en SU telefono y por cuenta (capta:favoritos:<cuenta> -> lista de ids): marcar un pan en la
// panaderia no tiene por que aparecer en la pizzeria de al lado. "Guardados" de capta.ar junta los de
// todos los locales y le pide al servidor el nombre, la foto y el precio de HOY: aca solo van los ids,
// asi nunca se muestra un precio viejo.
//
//   node --test shared/favoritosProductos.test.mjs

const PREFIJO = 'capta:favoritos:'
const ID_DE_PRODUCTO = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
export const TOPE_GUARDADOS = 60

export function leerFavoritos(almacen, cuenta) {
  try {
    const lista = JSON.parse(almacen?.getItem(PREFIJO + cuenta) || '[]')
    return Array.isArray(lista) ? [...new Set(lista.filter(Boolean).map(String))] : []
  } catch {
    return []
  }
}

export function guardarFavoritos(almacen, cuenta, lista) {
  try {
    if (lista.length) almacen?.setItem(PREFIJO + cuenta, JSON.stringify(lista))
    else almacen?.removeItem(PREFIJO + cuenta)
  } catch {
    // Navegacion privada o almacenamiento bloqueado: los favoritos duran lo
    // que la visita, que es mejor que romper el menu.
  }
}

function cuentasConFavoritos(almacen) {
  try {
    return Array.from({ length: almacen?.length ?? 0 }, (_, i) => almacen.key(i))
      .filter((clave) => clave?.startsWith(PREFIJO))
      .map((clave) => clave.slice(PREFIJO.length))
      .sort()
  } catch {
    return []
  }
}

/** Solo lo que parece el id de un producto, sin repetir y con tope (es lo que se manda al servidor). */
export function idsDeProductos(lista) {
  return [...new Set((lista ?? []).map((id) => String(id).trim().toLowerCase()).filter((id) => ID_DE_PRODUCTO.test(id)))].slice(0, TOPE_GUARDADOS)
}

/** Los productos marcados en todos los locales, los ultimos de cada local primero. */
export function todosLosFavoritos(almacen) {
  return idsDeProductos(cuentasConFavoritos(almacen).flatMap((cuenta) => leerFavoritos(almacen, cuenta).reverse()))
}

/** Saca esos productos, sean del local que sean. */
export function quitarFavoritos(almacen, ids) {
  const fuera = new Set(ids.map((id) => String(id).toLowerCase()))
  for (const cuenta of cuentasConFavoritos(almacen)) {
    const antes = leerFavoritos(almacen, cuenta)
    const quedan = antes.filter((id) => !fuera.has(id.toLowerCase()))
    if (quedan.length !== antes.length) guardarFavoritos(almacen, cuenta, quedan)
  }
}
