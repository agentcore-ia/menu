import assert from 'node:assert/strict'
import { test } from 'node:test'
import { momentoDelInicio, seleccionarInicio } from './inicioDinamico.js'

const producto = (id, nombre, cambios = {}) => ({
  id, nombre, precio: 1000, foto: '/producto.webp',
  local: { slug: id, abierto: true }, ...cambios,
})

test('la fecha y las franjas siguen la hora argentina', () => {
  const anterior = momentoDelInicio(new Date('2026-12-18T02:59:00Z'))
  const siguiente = momentoDelInicio(new Date('2026-12-18T03:00:00Z'))
  assert.equal(siguiente.dia, anterior.dia + 1)
  assert.equal(anterior.franja, 'cena')
  assert.equal(momentoDelInicio(new Date('2026-12-18T18:00:00Z')).franja, 'merienda')
})

test('la oferta rota entre descuentos disponibles y omite agotados', () => {
  const a = producto('a', 'Muzzarella', { precioHabitual: 2000 })
  const b = producto('b', 'Helado', { precioHabitual: 3000 })
  const agotado = producto('c', 'Empanadas', { precioHabitual: 3000, agotado: true })
  const entrada = { productos: [], sliders: [{ productos: [agotado, b, a] }], franja: 'cena' }
  assert.equal(seleccionarInicio({ ...entrada, dia: 10 }).destacado, a)
  assert.equal(seleccionarInicio({ ...entrada, dia: 11 }).destacado, b)
})

test('sin descuento hay un destacado regular y las recomendaciones respetan categoría y comercio', () => {
  const cafe = producto('a', 'Café', { local: { slug: 'panaderia', abierto: true } })
  const chipa = producto('b', 'Chipá', { local: cafe.local })
  const helado = producto('c', 'Helado')
  const pizza = producto('d', 'Pizza')
  const cerrado = producto('e', 'Medialuna', { local: { slug: 'cerrado', abierto: false } })
  const resultado = seleccionarInicio({ productos: [pizza, cerrado, helado, chipa, cafe], sliders: [], dia: 11, franja: 'merienda' })
  assert.equal(resultado.oferta, false)
  assert.equal(resultado.destacado, cafe)
  assert.deepEqual(resultado.recomendaciones, [chipa, helado, pizza])
})

test('la agenda elige el producto del día local y deja los días vacíos sin oferta', () => {
  const lunes = momentoDelInicio(new Date('2026-12-21T23:00:00Z'))
  const promo = producto('a', 'Muzzarella', { precioHabitual: 2000, ofertaAgendable: true })
  const agotada = producto('b', 'Empanadas', { precioHabitual: 2000, ofertaAgendable: true, agotado: true })
  const regular = producto('c', 'Helado')
  const entrada = { productos: [regular], sliders: [{ productos: [promo, agotada] }], franja: lunes.franja, agendaOferta: ['b', null, 'a', null, null, null, null] }
  const oferta = seleccionarInicio({ ...entrada, dia: lunes.dia })
  assert.equal(oferta.destacado, agotada)
  assert.equal(oferta.oferta, true)
  assert.equal(seleccionarInicio({ ...entrada, dia: lunes.dia + 7 }).destacado, agotada)
  assert.equal(seleccionarInicio({ ...entrada, dia: lunes.dia + 1 }).destacado, regular)
  assert.equal(seleccionarInicio({ ...entrada, dia: lunes.dia + 1 }).oferta, false)
  assert.equal(seleccionarInicio({ ...entrada, dia: lunes.dia + 2, sliders: [] }).destacado, regular)
})
