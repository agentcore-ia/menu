import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SupabaseOrderRepository } from '../server/repositories/supabaseOrderRepository.js'

function repositorio(cupones, locales = []) {
  const repo = Object.create(SupabaseOrderRepository.prototype)
  repo.consultas = []
  repo.request = async (ruta) => {
    repo.consultas.push(ruta)
    if (ruta.startsWith('/capta_cupones?')) return cupones
    if (ruta.startsWith('/restaurants?')) return locales
    throw new Error(`Consulta inesperada: ${ruta}`)
  }
  return repo
}

const cupon = (codigo, ids) => ({ codigo, activo: true, tipo: 'porcentaje', valor: 10, restaurant_ids: ids })

test('un beneficio exclusivo apunta al menú del comercio correcto, sin exponer IDs internos', async () => {
  const repo = repositorio([cupon('BRUDER10', ['r1']), cupon('VARIOS', ['r2', 'r1'])], [
    { id: 'r1', slug: 'bruderpizza', name: 'Bruder' },
    { id: 'r2', slug: 'ipplis', name: 'Ipplis' },
  ])
  const { ofertas, billetera } = await repo.cuponesParaLaApp({})
  assert.deepEqual(ofertas[0].locales, [{ slug: 'bruderpizza', nombre: 'Bruder' }])
  assert.deepEqual(ofertas[1].locales, [{ slug: 'ipplis', nombre: 'Ipplis' }, { slug: 'bruderpizza', nombre: 'Bruder' }])
  assert.equal('restaurant_ids' in ofertas[0], false)
  assert.equal(repo.consultas.filter((c) => c.startsWith('/restaurants?')).length, 1)
  assert.deepEqual(billetera, [])
})

test('un beneficio general no redirige ni consulta comercios', async () => {
  const repo = repositorio([cupon('BIENVENIDO', [])])
  const { ofertas } = await repo.cuponesParaLaApp({})
  assert.deepEqual(ofertas[0].locales, [])
  assert.equal(repo.consultas.length, 1)
})

test('no inventa un destino para un comercio eliminado ni publica premios exclusivos', async () => {
  const repo = repositorio([cupon('SINLOCAL', ['eliminado']), { ...cupon('PREMIO', ['r1']), exclusivo: true }])
  const { ofertas } = await repo.cuponesParaLaApp({})
  assert.equal(ofertas.length, 1)
  assert.equal(ofertas[0].codigo, 'SINLOCAL')
  assert.deepEqual(ofertas[0].locales, [])
})
