import { MockMenuRepository } from './mockMenuRepository.js'
import { SqlMenuRepository } from './sqlMenuRepository.js'
import { SupabaseMenuRepository } from './supabaseMenuRepository.js'
import { aplicarOfertasAlMenu, aplicarCuposAlMenu } from '../../shared/slidersCapta.js'
import { ofertaDiariaVigente } from '../../shared/ofertaDiaria.js'
import { enrichMenu } from '../presentation/enrichMenu.js'

export function createMenuRepository(config) {
  let repository

  if (config.dataProvider === 'supabase') {
    repository = new SupabaseMenuRepository(config)
  } else if (config.dataProvider === 'sql') {
    repository = new SqlMenuRepository(config)
  } else {
    repository = new MockMenuRepository()
  }

  return {
    async getMenuByAccountId(accountId, { app = false, preciosHabituales = false } = {}) {
      const menu = await repository.getMenuByAccountId(accountId, { app })
      if (!menu) return null
      const completo = enrichMenu(menu)
      if (!app || preciosHabituales || typeof repository.cargarConfigVitrina !== 'function') return completo
      const [config, agenda] = await Promise.all([repository.cargarConfigVitrina(), repository.cargarAgendaOferta()])
      const cupos = await repository.cargarCuposLanzamiento(config.sliders)
      return aplicarCuposAlMenu(aplicarOfertasAlMenu(completo, config.sliders, ofertaDiariaVigente(agenda)), cupos)
    },

    async slidersVitrina(ciudad) {
      if (typeof repository.slidersVitrina !== 'function') return { sliders: [] }
      return repository.slidersVitrina(ciudad)
    },

    // La vitrina de Capta Delivery. Solo la sabe armar Supabase: con datos de
    // prueba (mock/sql) la pantalla queda vacia en vez de romperse.
    async listarVitrinaCapta() {
      if (typeof repository.listarVitrinaCapta !== 'function') {
        return { locales: [], ciudades: [] }
      }
      return repository.listarVitrinaCapta()
    },

    // Los productos marcados con el corazon, y la busqueda en todos los locales de la vitrina.
    async productosGuardados(ids) {
      if (typeof repository.productosGuardados !== 'function') return { productos: [] }
      return repository.productosGuardados(ids)
    },
    async buscarEnVitrina(q, ciudad) {
      if (typeof repository.buscarEnVitrina !== 'function') return { productos: [] }
      return repository.buscarEnVitrina(q, ciudad)
    },

    // "Explora": productos con foto de distintos comercios para el slider.
    async explorarVitrina(ciudad) {
      if (typeof repository.explorarVitrina !== 'function') return { productos: [] }
      return repository.explorarVitrina(ciudad)
    },
  }
}
