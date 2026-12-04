import { test } from 'node:test'
import assert from 'node:assert/strict'
import { borrarGiroSinCuenta, guardarGiroSinCuenta, leerGiroSinCuenta, prepararGiroSinCuenta, guardarRegistroRuleta, leerRegistroRuleta } from './ruletaSinRegistro.js'

const resultado = { ok: true, indice: 1, gajos: [{ etiqueta: '10% OFF' }, { etiqueta: 'Envío gratis' }], premio: { texto: 'Envío gratis' }, vale: 'a'.repeat(48), valeDias: 7 }
const memoria = () => { const datos = new Map(); return { getItem: (k) => datos.get(k), setItem: (k, v) => datos.set(k, v), removeItem: (k) => datos.delete(k) } }

test('el registro pendiente se conserva sin crear una sesión verificada', () => {
  const almacen = memoria()
  const registro = { nombre: 'Prueba', telefono: '5492346000000', codigoEnviadoAt: 1000 }
  guardarRegistroRuleta(almacen, registro)
  assert.deepEqual(leerRegistroRuleta(almacen), registro)
  assert.equal(almacen.getItem('capta-sesion'), undefined)
  borrarGiroSinCuenta(almacen)
  assert.equal(leerRegistroRuleta(almacen), null)
})

test('el mismo premio y vale siguen disponibles al recargar, sin otro sorteo', () => {
  const almacen = memoria()
  const giro = prepararGiroSinCuenta(resultado, 1000)
  guardarGiroSinCuenta(almacen, giro)
  assert.deepEqual(leerGiroSinCuenta(almacen, 2000), giro)
  assert.equal(leerGiroSinCuenta(almacen, giro.venceAt), null)
  borrarGiroSinCuenta(almacen)
  assert.equal(leerGiroSinCuenta(almacen, 2000), null)
})

test('no acepta resultados sin vale, inválidos ni premios inventados sin servidor', () => {
  for (const malo of [null, {}, { ...resultado, ok: false }, { ...resultado, vale: 'inventado' }, { ...resultado, indice: -1 }, { ...resultado, indice: 2 }, { ...resultado, gajos: [] }]) {
    assert.equal(prepararGiroSinCuenta(malo), null)
  }
})

test('un giro sin premio también se conserva para no ofrecer otro giro', () => {
  const giro = prepararGiroSinCuenta({ ...resultado, premio: null, vale: null }, 1000)
  assert.equal(giro.premio, null)
  const almacen = memoria()
  guardarGiroSinCuenta(almacen, giro)
  assert.deepEqual(leerGiroSinCuenta(almacen, 2000), giro)
})

test('sin almacenamiento o con datos dañados no rompe el registro', () => {
  const roto = { getItem() { throw new Error('bloqueado') }, setItem() { throw new Error('bloqueado') }, removeItem() { throw new Error('bloqueado') } }
  assert.equal(leerGiroSinCuenta(roto), null)
  assert.doesNotThrow(() => guardarGiroSinCuenta(roto, resultado))
  assert.doesNotThrow(() => borrarGiroSinCuenta(roto))
  assert.equal(leerGiroSinCuenta({ getItem: () => 'no es JSON' }), null)
})
