import test from 'node:test'
import assert from 'node:assert/strict'
import { cuentaPuedeUsarBeneficios } from './beneficiosCuenta.js'

test('sin cuenta no habilita beneficios; la contingencia exige autorización explícita del servidor', () => {
  assert.equal(cuentaPuedeUsarBeneficios(null), false)
  assert.equal(cuentaPuedeUsarBeneficios({ telefonoVerificado: false }), false)
  assert.equal(cuentaPuedeUsarBeneficios({ telefonoVerificado: false, beneficiosHabilitados: true }), true)
  assert.equal(cuentaPuedeUsarBeneficios({ telefonoVerificado: false, beneficiosHabilitados: 'true' }), false)
  assert.equal(cuentaPuedeUsarBeneficios({ telefonoVerificado: true }), true)
})
