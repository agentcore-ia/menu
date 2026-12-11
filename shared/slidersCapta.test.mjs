import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizarSliders, preciosDeSliders, precioConOferta, aplicarOfertasAlMenu, validarLineasDeOferta, productosSinComisionDeSliders, comisionDeOfertas } from './slidersCapta.js'
import { aplicarConfigVitrina, seccionVitrina } from './vitrinaCapta.js'

const id = '12345678-1234-1234-1234-123456789abc'
const producto = { id, name: 'Hamburguesa', unitPrice: 10000, price: '10.000', availableForOrder: true, optionGroups: [] }
const menu = { categories: [{ items: [producto] }], cartBeverageItems: [producto] }
const sliders = [{ id: 'lanzamiento', titulo: 'OFERTAS DE LANZAMIENTO', activo: true, productos: [{ productoId: id, precio: 8000 }] }]
const linea = { productId: id, name: 'Hamburguesa', quantity: 1, unitPrice: 8000, ofertaCapta: { precio: 8000 } }
const cambiado = (fn) => assert.throws(fn, (e) => e.code === 'CAPTA_OFFER_CHANGED' && e.statusCode === 409)

test('el slider de lanzamiento empieza vacío; eliminar todos es válido', () => {
  assert.equal(normalizarSliders(null)[0].titulo, 'OFERTAS DE LANZAMIENTO')
  assert.deepEqual(normalizarSliders([]), [])
  assert.equal(normalizarSliders([null, {}, { id: 'malo', titulo: 'Título', productos: [{ productoId: 'inyeccion', precio: 5 }] }])[0].productos.length, 0)
})
test('normaliza límites, duplicados y precios inválidos', () => {
  const lista = [{ productoId: id, precio: 8000 }, { productoId: id, precio: 7000 }]
  assert.equal(normalizarSliders([{ ...sliders[0], productos: lista }])[0].productos.length, 1)
  for (const precio of [-1, 0, 0.5, Infinity, 'texto']) {
    assert.equal(normalizarSliders([{ ...sliders[0], productos: [{ productoId: id, precio }] }])[0].productos.length, 0)
  }
  assert.equal(normalizarSliders(Array.from({ length: 15 }, (_, i) => ({ ...sliders[0], id: `slider-${i}` }))).length, 12)
})
test('precio de app sin modificar el catálogo original ni el menú del día', () => {
  const app = aplicarOfertasAlMenu(menu, sliders)
  assert.equal(app.categories[0].items[0].unitPrice, 8000)
  assert.equal(app.categories[0].items[0].ofertaCapta.habitual, 10000)
  assert.equal(app.cartBeverageItems[0].unitPrice, 8000)
  assert.equal(menu.categories[0].items[0].unitPrice, 10000)
  const diario = aplicarOfertasAlMenu({ categories: [{ items: [{ ...producto, isDailyMenu: true }] }] }, sliders)
  assert.equal(diario.categories[0].items[0].unitPrice, 10000)
})
test('ocultar o quitar slider deja de aplicar su descuento; no sube un precio habitual menor', () => {
  assert.equal(aplicarOfertasAlMenu(menu, [{ ...sliders[0], activo: false }]).categories[0].items[0].unitPrice, 10000)
  assert.equal(aplicarOfertasAlMenu({ categories: [{ items: [{ ...producto, unitPrice: 7000 }] }] }, sliders).categories[0].items[0].unitPrice, 7000)
  assert.equal(preciosDeSliders([]).size, 0)
})
test('dos sliders no pueden definir precios activos distintos para un producto', () => {
  assert.throws(() => preciosDeSliders([...sliders, { ...sliders[0], id: 'otra', productos: [{ productoId: id, precio: 7000 }] }]))
})
test('el servidor comprueba el importe vigente de una oferta y la cantidad', () => {
  assert.equal(validarLineasDeOferta([linea], menu, sliders)[0].unitPrice, 8000)
  cambiado(() => validarLineasDeOferta([{ ...linea, unitPrice: 1 }], menu, sliders))
  cambiado(() => validarLineasDeOferta([{ ...linea, quantity: 0.5 }], menu, sliders))
  cambiado(() => validarLineasDeOferta([linea], menu, []))
  cambiado(() => validarLineasDeOferta([linea], { categories: [] }, sliders))
  cambiado(() => validarLineasDeOferta([linea], { categories: [{ items: [{ ...producto, availableForOrder: false }] }] }, sliders))
})
test('opciones del catálogo: cobra extras, rechaza elecciones inventadas y repeticiones', () => {
  const opcional = { ...producto, optionGroups: [{ id: 'extra', title: 'Extra', selection: 'single', required: true, options: [{ value: 'queso', price: 1000 }, { value: 'junior', price: -2000 }] }] }
  const menuOpcional = { categories: [{ items: [opcional] }] }
  assert.equal(validarLineasDeOferta([{ ...linea, unitPrice: 9000, seleccionesCapta: { extra: 'queso' } }], menuOpcional, sliders)[0].unitPrice, 9000)
  assert.equal(validarLineasDeOferta([{ ...linea, unitPrice: 6000, seleccionesCapta: { extra: 'junior' } }], menuOpcional, sliders)[0].unitPrice, 6000)
  cambiado(() => validarLineasDeOferta([linea], menuOpcional, sliders))
  cambiado(() => validarLineasDeOferta([{ ...linea, seleccionesCapta: { extra: 'inventado' } }], menuOpcional, sliders))
  cambiado(() => validarLineasDeOferta([{ ...linea, unitPrice: 10000, seleccionesCapta: { extra: ['queso', 'queso'] } }], menuOpcional, sliders))
})
test('puede ocultar Explorá, banners, beneficios y las demás tiras sin perder datos', () => {
  const config = aplicarConfigVitrina({ sliders, secciones: { explora: false, banners: false, beneficios: false, repetir: false, promosHoy: false } })
  assert.equal(config.sliders[0].productos[0].precio, 8000)
  for (const clave of ['explora', 'banners', 'beneficios', 'repetir', 'promosHoy']) assert.equal(seccionVitrina(clave), false)
  aplicarConfigVitrina(null)
})

test('porcentaje sobre precio vigente, con redondeo a pesos y sin modificar catálogo habitual', () => {
  const porcentaje = [{ ...sliders[0], productos: [{ productoId: id, precio: null, porcentaje: 20 }] }]
  const app = aplicarOfertasAlMenu(menu, porcentaje)
  assert.equal(app.categories[0].items[0].unitPrice, 8000)
  assert.equal(menu.categories[0].items[0].unitPrice, 10000)
  assert.equal(precioConOferta(8100, { porcentaje: 20 }), 6480)
  assert.equal(precioConOferta(8100, { porcentaje: 12.5 }), 7088)
  assert.equal(precioConOferta(1, { porcentaje: 99 }), 1)
  assert.equal(precioConOferta(8100, undefined), 8100)
  assert.equal(precioConOferta(8100, { porcentaje: 100 }), 8100)
  const actualizado = aplicarOfertasAlMenu({ categories: [{ items: [{ ...producto, unitPrice: 12000 }] }] }, porcentaje)
  assert.equal(actualizado.categories[0].items[0].unitPrice, 9600)
})

test('valida porcentajes, exclusión mutua y conflictos; admite la misma regla repetida', () => {
  for (const porcentaje of [-1, 0, 100, 99.999, Infinity, 'texto']) {
    const s = normalizarSliders([{ ...sliders[0], productos: [{ productoId: id, precio: null, porcentaje }] }])
    assert.equal(s[0].productos.length, 0)
  }
  assert.equal(normalizarSliders([{ ...sliders[0], productos: [{ productoId: id, precio: 8000, porcentaje: 20 }] }])[0].productos.length, 0)
  const a = { ...sliders[0], productos: [{ productoId: id, precio: null, porcentaje: 20 }] }
  assert.equal(preciosDeSliders([a, { ...a, id: 'otro' }]).size, 1)
  assert.throws(() => preciosDeSliders([a, { ...a, id: 'otro', productos: [{ productoId: id, precio: null, porcentaje: 30 }] }]))
})

test('checkout calcula el porcentaje y suma extras del catálogo; rechaza importes viejos', () => {
  const porcentaje = [{ ...sliders[0], productos: [{ productoId: id, precio: null, porcentaje: 20 }] }]
  const conExtras = { categories: [{ items: [{ ...producto, optionGroups: [{ id: 'extra', title: 'Extra', options: [{ value: 'queso', price: 1000 }] }] }] }] }
  const resultado = validarLineasDeOferta([{ ...linea, quantity: 2, unitPrice: 9000, seleccionesCapta: { extra: 'queso' } }], conExtras, porcentaje)
  assert.equal(resultado[0].unitPrice, 9000)
  cambiado(() => validarLineasDeOferta([{ ...linea, unitPrice: 7500 }], menu, porcentaje))
  cambiado(() => validarLineasDeOferta([linea], { categories: [{ items: [{ ...producto, unitPrice: 12000 }] }] }, porcentaje))
})

test('sin comisión se configura por producto y solo admite el booleano verdadero', () => {
  for (const valor of [false, 'true', 1, null, undefined]) {
    const s = [{ ...sliders[0], productos: [{ productoId: id, precio: 8000, sinComision: valor }] }]
    assert.equal(productosSinComisionDeSliders(s).size, 0)
  }
  const s = [{ ...sliders[0], productos: [{ productoId: id, precio: 8000, sinComision: true }] }]
  assert.equal(normalizarSliders(s)[0].productos[0].sinComision, true)
  assert.equal(productosSinComisionDeSliders(s).has(id), true)
  assert.equal(productosSinComisionDeSliders([{ ...s[0], activo: false }]).size, 0)
  assert.throws(() => preciosDeSliders([...s, { ...sliders[0], id: 'otra' }]))
})

test('pedido mixto: congela solo el importe de las ofertas seleccionadas, con cantidades y descuentos', () => {
  const s = [{ ...sliders[0], productos: [{ productoId: id, precio: 8000, sinComision: true }] }]
  const items = [linea, { productId: 'otro', quantity: 1, unitPrice: 12000, sinComision: true }]
  assert.deepEqual(comisionDeOfertas(items, s, 20000), { version: 1, baseExenta: 8000, subtotalExento: 8000, subtotal: 20000 })
  assert.equal(comisionDeOfertas(items, s, 18000).baseExenta, 7200)
  assert.equal(comisionDeOfertas([{ ...linea, quantity: 2 }], s, 16000).baseExenta, 16000)
  const guardado = comisionDeOfertas(items, s, 20000)
  s[0].productos[0].sinComision = false
  assert.equal(guardado.baseExenta, 8000, 'el pedido anterior no depende de cambios posteriores del slider')
  assert.equal(comisionDeOfertas(items, s, 20000), null)
  assert.equal(comisionDeOfertas(items, [], 20000), null, 'el navegador no puede inventar una exención')
})

test('sin comisión sin descuento de precio también valida catálogo, cantidad y extras', () => {
  const s = [{ ...sliders[0], productos: [{ productoId: id, precio: null, sinComision: true }] }]
  const item = { ...linea, unitPrice: 10000, ofertaCapta: null }
  assert.equal(validarLineasDeOferta([item], menu, s)[0].unitPrice, 10000)
  cambiado(() => validarLineasDeOferta([{ ...item, unitPrice: 1 }], menu, s))
  cambiado(() => validarLineasDeOferta([{ ...item, quantity: -1 }], menu, s))
  cambiado(() => validarLineasDeOferta([item], { categories: [] }, s))
})
