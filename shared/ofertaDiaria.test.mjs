import assert from 'node:assert/strict'
import test from 'node:test'
import { seleccionarInicio } from './inicioDinamico.js'
import { leerAgendaOferta, ofertaDiariaVigente } from './ofertaDiaria.js'
import { aplicarOfertasAlMenu, validarLineasDeOferta, idsDePromosLanzamiento } from './slidersCapta.js'

const productoId = '00112233-4455-4677-8899-aabbccddeeff'
const agenda = leerAgendaOferta([productoId, null, null, null, { productoId, precio: 7000 }, null, null])
const viernesEnArgentina = new Date('2026-12-19T02:59:59Z')
const sabadoEnArgentina = new Date('2026-12-19T03:00:00Z')

test('oferta del catálogo se aplica solo en el día argentino programado', () => {
  assert.deepEqual(agenda[0], { productoId, precio: null })
  const diaria = ofertaDiariaVigente(agenda, viernesEnArgentina)
  assert.equal(diaria.precio, 7000)
  assert.equal(ofertaDiariaVigente(agenda, sabadoEnArgentina), null)
  const menu = { categories: [{ items: [{ productId: productoId, name: 'Muzzarella', unitPrice: 9000 }] }] }
  const [producto] = aplicarOfertasAlMenu(menu, [], diaria).categories[0].items
  assert.equal(producto.unitPrice, 7000)
  assert.equal(producto.ofertaCapta.lanzamiento, undefined)
  const linea = { productId: productoId, unitPrice: 7000, quantity: 2, ofertaCapta: producto.ofertaCapta }
  assert.equal(validarLineasDeOferta([linea], menu, [], diaria)[0].unitPrice, 7000)
  assert.throws(() => validarLineasDeOferta([{ ...linea, unitPrice: 6000 }], menu, [], diaria), { code: 'CAPTA_OFFER_CHANGED' })
  assert.throws(() => validarLineasDeOferta([linea], menu, []), { code: 'CAPTA_OFFER_CHANGED' })
  assert.equal(aplicarOfertasAlMenu(menu, []).categories[0].items[0].unitPrice, 9000)
  assert.equal(idsDePromosLanzamiento([]).has(productoId), false)
})

test('el inicio muestra el producto programado sin incluirlo en un slider', () => {
  const { dia } = ofertaDiariaVigente(agenda, viernesEnArgentina)
  const producto = { id: productoId, precio: 7000, local: { slug: 'pizzeria', abierto: true } }
  const inicio = { productos: [], sliders: [], dia, franja: 'cena', agendaOferta: agenda.map(p => p?.productoId ?? null), ofertaProgramada: { producto, dia } }
  assert.equal(seleccionarInicio(inicio).destacado, producto)
  assert.equal(seleccionarInicio(inicio).oferta, true)
  assert.equal(seleccionarInicio({ ...inicio, dia: dia + 1 }).oferta, false)
})
