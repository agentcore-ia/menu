import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canalConRecuerdo, canalDeLaVisita, canalValido } from './canalDeAdquisicion.js'

const c = (d) => canalDeLaVisita(d).canal

test('el link manda: utm_source y medio pago', () => {
  assert.equal(c({ search: '?utm_source=meta&utm_campaign=promo' }), 'meta_ads')
  assert.equal(c({ search: '?utm_source=instagram&utm_medium=paid' }), 'meta_ads')
  assert.equal(c({ search: '?utm_source=instagram&utm_medium=bio' }), 'instagram')
  assert.equal(c({ search: '?utm_source=whatsapp', referrer: 'https://www.google.com/' }), 'whatsapp')
  assert.equal(c({ search: '?src=qr' }), 'qr_mesa')
  assert.equal(c({ search: '?utm_source=diario-local' }), 'campania')
  assert.equal(canalDeLaVisita({ search: '?utm_source=meta&utm_campaign=promo-dic' }).campania, 'promo-dic')
})

test('marcas de anuncios sin utm', () => {
  assert.equal(c({ search: '?fbclid=abc', referrer: 'https://l.instagram.com/' }), 'meta_ads')
  assert.equal(c({ search: '?gclid=x' }), 'google_ads')
})

test('capta.ar y mesa, despues el sitio de origen y el navegador', () => {
  assert.equal(c({ desdeCapta: true, referrer: 'https://capta.ar/' }), 'capta')
  assert.equal(c({ mesa: true }), 'qr_mesa')
  assert.equal(c({ referrer: 'https://l.instagram.com/' }), 'instagram')
  assert.equal(c({ referrer: 'https://lm.facebook.com/' }), 'facebook')
  assert.equal(c({ referrer: 'https://www.google.com.ar/' }), 'google')
  assert.equal(c({ referrer: 'https://menu.net.ar/babson', hostPropio: 'menu.net.ar' }), 'directo')
  assert.equal(c({ userAgent: 'Mozilla/5.0 ... Instagram 300.0' }), 'instagram')
  assert.equal(c({ userAgent: 'Mozilla/5.0 [FBAN/FB4A;FBAV/400]' }), 'facebook')
  assert.equal(c({}), 'directo')
})

test('una visita directa hereda el ultimo canal de los ultimos 7 dias', () => {
  const ahora = Date.parse('2026-12-13T12:00:00Z')
  const rec = { canal: 'meta_ads', campania: 'promo', at: ahora - 2 * 86400000 }
  assert.deepEqual(canalConRecuerdo({ canal: 'directo', campania: null }, rec, ahora), { canal: 'meta_ads', campania: 'promo' })
  assert.equal(canalConRecuerdo({ canal: 'directo', campania: null }, { ...rec, at: ahora - 8 * 86400000 }, ahora).canal, 'directo')
  assert.equal(canalConRecuerdo({ canal: 'google', campania: null }, rec, ahora).canal, 'google')
})

test('el servidor no acepta canales inventados', () => {
  assert.equal(canalValido('meta_ads'), 'meta_ads')
  assert.equal(canalValido('hackeo'), 'directo')
  assert.equal(canalValido('__proto__'), 'directo')
})
