import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guardarFavoritos, idsDeProductos, leerFavoritos, quitarFavoritos, todosLosFavoritos, TOPE_GUARDADOS } from './favoritosProductos.js'

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
function almacenDePrueba(inicial = {}) {
  const m = new Map(Object.entries(inicial))
  return {
    get length() { return m.size },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, v),
    removeItem: (k) => m.delete(k),
  }
}

test('cada local tiene los suyos y Guardados junta todos, el ultimo marcado primero', () => {
  const a = almacenDePrueba({ 'capta-vitrina-favoritos': '["moli"]' })
  guardarFavoritos(a, 'kiosco', [id(1), id(2)])
  guardarFavoritos(a, 'moli', [id(3)])
  assert.deepEqual(leerFavoritos(a, 'kiosco'), [id(1), id(2)])
  assert.deepEqual(todosLosFavoritos(a), [id(2), id(1), id(3)])
})

test('sacar uno no toca el resto ni los comercios guardados', () => {
  const a = almacenDePrueba({ 'capta-vitrina-favoritos': '["moli"]' })
  guardarFavoritos(a, 'kiosco', [id(1), id(2)])
  guardarFavoritos(a, 'moli', [id(3)])
  quitarFavoritos(a, [id(3), id(1)])
  assert.deepEqual(todosLosFavoritos(a), [id(2)])
  assert.equal(a.getItem('capta:favoritos:moli'), null)
  assert.equal(a.getItem('capta-vitrina-favoritos'), '["moli"]')
})

test('lo que no es un id de producto no se manda, no se repite y hay tope', () => {
  assert.deepEqual(idsDeProductos(['menu-del-dia', `${id(1)}),name`, id(1), id(1), null]), [id(1)])
  assert.equal(idsDeProductos(Array.from({ length: 90 }, (_, i) => id(i))).length, TOPE_GUARDADOS)
})

test('sin almacenamiento o con datos rotos no rompe', () => {
  assert.deepEqual(todosLosFavoritos(null), [])
  assert.deepEqual(leerFavoritos(almacenDePrueba({ 'capta:favoritos:x': '{roto' }), 'x'), [])
  quitarFavoritos(null, [id(1)])
})
