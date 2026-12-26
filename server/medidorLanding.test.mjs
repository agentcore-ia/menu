import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filaDeLanding } from './medidorLanding.js'

const CEL = 'Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile'
const de = { origen: 'https://somos.capta.ar', userAgent: CEL }
const base = { evento: 'visita', sesion: 'a'.repeat(24), visitante: 'b'.repeat(24), pagina: '/', llegada: { q: '', ref: '' } }

test('un anuncio queda con su canal y su campaña', () => {
  const f = filaDeLanding({ ...base, llegada: { q: '?utm_source=meta&utm_campaign=calor', ref: '' } }, de)
  assert.equal(f.canal, 'meta_ads')
  assert.equal(f.campania, 'calor')
  assert.equal(f.dispositivo, 'celular')
})

test('Google, Instagram y directo', () => {
  assert.equal(filaDeLanding({ ...base, llegada: { ref: 'https://www.google.com' } }, de).canal, 'google')
  assert.equal(filaDeLanding(base, { ...de, userAgent: `${CEL} Instagram 300` }).canal, 'instagram')
  assert.equal(filaDeLanding({ ...base, llegada: { ref: 'https://somos.capta.ar' } }, de).canal, 'directo')
})

test('el que vuelve directo se cuenta por donde llego, hasta 7 dias', () => {
  const ahora = Date.now()
  const antes = (dias) => ({ q: '?fbclid=x', ref: '', at: ahora - dias * 86400000 })
  assert.equal(filaDeLanding({ ...base, antes: antes(2) }, de, ahora).canal, 'meta_ads')
  assert.equal(filaDeLanding({ ...base, antes: antes(8) }, de, ahora).canal, 'directo')
})

test('no cuenta robots, otros sitios ni datos inventados', () => {
  assert.equal(filaDeLanding(base, { ...de, userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1)' }), null)
  assert.equal(filaDeLanding(base, { ...de, origen: 'https://otro.com' }), null)
  assert.equal(filaDeLanding({ ...base, evento: 'compra' }, de), null)
  assert.equal(filaDeLanding({ ...base, sesion: 'x' }, de), null)
  const f = filaDeLanding({ ...base, pagina: '/<script>', interes: 'otra' }, de)
  assert.equal(f.pagina, '/')
  assert.equal(f.interes, null)
})
