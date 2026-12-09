const DEFAULT_COUNTRY = 'Argentina'
const EARTH_RADIUS_KM = 6371

import { direccionDeGoogle, direccionDeNominatim, esElCentroPorDefecto, puntoValido } from '../shared/ubicacionCliente.js'
import { nombreDeCalleDeEtiqueta, puertasDeLaCalle, puertasDeLaCalleEscrita, ubicarAltura } from '../shared/alturaOverpass.js'
import { conNombreDelMapa } from '../shared/callesConOtroNombre.js'
import { CALIDAD_MANUAL, calleConNombre, claveDireccion, laMasCercana, partirCalleYAltura } from '../shared/direccionesAprendidas.js'
import { getServerConfig } from './config.js'
import { puntoDelLocal } from '../shared/ubicacionLocal.js'
import {
  RADIO_CALLE_M,
  alturaEscrita,
  avisoDeZonaDudosa,
  coherenciaConLaCalle,
  radioDeAlturaUbicada,
  radioPorDiferencia,
  verificarPuertas,
  zonaConDuda,
} from '../shared/precisionDireccion.js'
import {
  alturasVecinas,
  conLaAltura,
  direccionConAltura,
  coincideConLoEscrito,
  esPuerta,
  palabrasDeCalle,
  esPuntoAproximado,
  soloLaCalleEscrita,
} from '../shared/direccionCandidatos.js'

export function normalizeDeliveryZones(value) {
  if (!Array.isArray(value)) return []

  return value
    .map((zone, index) => {
      const polygon = Array.isArray(zone?.polygon)
        ? zone.polygon
            .map((point) => ({
              lat: Number(point?.lat),
              lng: Number(point?.lng),
            }))
            .filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng))
        : []

      return {
        id: String(zone?.id || `zone-${index + 1}`),
        name: String(zone?.name || `Zona ${index + 1}`).trim(),
        fee: Math.max(0, Number(zone?.fee || 0)),
        active: zone?.active !== false,
        color: String(zone?.color || '#f97316'),
        polygon,
      }
    })
    .filter((zone) => zone.name && zone.polygon.length >= 3)
}

export function getDeliveryZoneSettings(horarios) {
  const settings = horarios && typeof horarios === 'object' ? horarios._settings : null
  const zones = normalizeDeliveryZones(settings?.deliveryZones)

  return {
    enabled: settings?.deliveryZonesEnabled === true && zones.some((zone) => zone.active),
    zones,
  }
}

export function pointInPolygon(point, polygon) {
  if (!point || !Array.isArray(polygon) || polygon.length < 3) return false

  const x = Number(point.lng)
  const y = Number(point.lat)
  let inside = false

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = Number(polygon[i].lng)
    const yi = Number(polygon[i].lat)
    const xj = Number(polygon[j].lng)
    const yj = Number(polygon[j].lat)
    const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi

    if (intersects) inside = !inside
  }

  return inside
}

export function findDeliveryZone(point, zones) {
  return normalizeDeliveryZones(zones).find((zone) => zone.active && pointInPolygon(point, zone.polygon)) ?? null
}

export function normalizeBusinessLocation(horarios) {
  const settings = horarios && typeof horarios === 'object' ? horarios._settings : null
  const location = settings?.businessLocation || {}
  // Solo un punto de Argentina (shared/ubicacionLocal.js): sin ubicacion cargada
  // quedaba el (0,0), y Photon y Mapbox buscaban alrededor de ese punto del mar.
  const punto = puntoDelLocal(location)
  const coordinates = punto ? { ...punto, label: location.label || '' } : null

  return {
    province: String(location.province || '').trim(),
    coordinates,
  }
}

function getDistanceKm(a, b) {
  const pointA = normalizeCoordinates(a)
  const pointB = normalizeCoordinates(b)
  if (!pointA || !pointB) return Number.POSITIVE_INFINITY

  const toRadians = (value) => (Number(value) * Math.PI) / 180
  const dLat = toRadians(pointB.lat - pointA.lat)
  const dLng = toRadians(pointB.lng - pointA.lng)
  const lat1 = toRadians(pointA.lat)
  const lat2 = toRadians(pointB.lat)
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h))
}

function normalizeCoordinates(value) {
  const rawLat = value?.lat
  const rawLng = value?.lng ?? value?.lon
  // null o "" NO son 0: Number(null) da 0 y el punto terminaba en el (0,0).
  if (rawLat === null || rawLat === undefined || rawLat === '' || rawLng === null || rawLng === undefined || rawLng === '') return null
  const lat = Number(rawLat)
  const lng = Number(rawLng)

  // El (0,0) es el medio del Atlantico: nunca es una direccion.
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
    return null
  }

  // `radio`: metros de duda del punto (shared/precisionDireccion.js). Viaja con
  // la opcion que elige el cliente, asi el pedido se cobra con la misma duda.
  const radio = Number(value?.radio)
  return {
    lat,
    lng,
    label: value?.label || '',
    ...(Number.isFinite(radio) && radio > 0 ? { radio: Math.round(radio) } : {}),
  }
}

function mapGeocodeCandidate(result, fallbackLabel) {
  const coordinates = normalizeCoordinates({
    lat: result?.lat,
    lng: result?.lon,
    label: result?.display_name || fallbackLabel,
  })

  if (!coordinates) return null

  return {
    id: String(result?.place_id || `${coordinates.lat},${coordinates.lng}`),
    lat: coordinates.lat,
    lng: coordinates.lng,
    label: coordinates.label,
    // "house" es una puerta; "residential" es la calle entera.
    calidad: String(result?.type || result?.class || ''),
    // El numero de esa puerta, para compararlo con el que escribio el cliente.
    numero: result?.address?.house_number ?? null,
  }
}

// Nominatim pide una consulta por segundo. Si contesta con error o no responde
// se pregunta a Photon (otro buscador sobre los mismos datos) en vez de decirle
// al cliente que la direccion no existe.
async function buscarEnPhoton(texto, origin, limit) {
  const url = new URL('https://photon.komoot.io/api/')
  url.searchParams.set('q', texto)
  url.searchParams.set('limit', String(limit))
  if (origin) {
    url.searchParams.set('lat', String(origin.lat))
    url.searchParams.set('lon', String(origin.lng))
    // Solo los alrededores del local: sin esto traia la misma calle de otras ciudades.
    url.searchParams.set('bbox', `${origin.lng - 0.35},${origin.lat - 0.35},${origin.lng + 0.35},${origin.lat + 0.35}`)
  }
  const res = await fetch(url, {
    headers: { 'User-Agent': 'capta-menu-delivery-zones/1.0', Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) return []
  const json = await res.json().catch(() => null)
  return (json?.features || [])
    .filter((f) => String(f?.properties?.countrycode || '').toUpperCase() === 'AR')
    .map((f) => {
      const [lng, lat] = f?.geometry?.coordinates || []
      const pr = f?.properties || {}
      const calle = String(pr.street || pr.name || '').trim()
      const label = [pr.housenumber ? String(pr.housenumber) : null, calle, pr.city, pr.county, pr.state]
        .filter(Boolean)
        .join(', ')
      if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng)) || !calle) return null
      return {
        id: String(pr.osm_id || `${lat},${lng}`),
        lat: Number(lat),
        lng: Number(lng),
        label,
        engine: 'photon',
        calidad: pr.housenumber ? 'house' : String(pr.osm_value || 'street'),
        // Photon contesta con la puerta mas parecida que tenga, aunque sea otro
        // numero ("Padre Zacarias 1400" -> la 400): se compara con lo escrito.
        numero: pr.housenumber ? String(pr.housenumber) : null,
        distanceKm: origin ? getDistanceKm({ lat: Number(lat), lng: Number(lng) }, origin) : null,
      }
    })
    .filter(Boolean)
    .sort((a, b) => (a.distanceKm ?? Number.POSITIVE_INFINITY) - (b.distanceKm ?? Number.POSITIVE_INFINITY))
}

async function geocodeDeliveryCandidatesOsm({ address, neighborhood, city, province, originCoordinates, limit = 5 }) {
  const parts = [address, neighborhood, city, province, DEFAULT_COUNTRY]
    .map((part) => String(part || '').trim())
    .filter(Boolean)

  if (!parts.length || String(address || '').trim().length < 4) {
    return []
  }

  const queryLabel = parts.join(', ')
  const origin = normalizeCoordinates(originCoordinates)

  const buscarEnNominatim = async (texto) => {
    const url = new URL('https://nominatim.openstreetmap.org/search')
    url.searchParams.set('format', 'jsonv2')
    url.searchParams.set('limit', String(Math.min(Math.max(Number(limit) || 5, 1), 8)))
    url.searchParams.set('addressdetails', '1')
    url.searchParams.set('countrycodes', 'ar')
    url.searchParams.set('q', texto)

    if (origin) {
      const delta = 0.35
      url.searchParams.set(
        'viewbox',
        `${origin.lng - delta},${origin.lat + delta},${origin.lng + delta},${origin.lat - delta}`,
      )
    }

    let response = null
    try {
      response = await fetch(url, {
        headers: {
          'User-Agent': 'capta-menu-delivery-zones/1.0',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      })
    } catch {
      response = null
    }

    // Nominatim caido, limitado o lento: Photon, no "no existe".
    if (!response || !response.ok) {
      return buscarEnPhoton(texto, origin, Math.min(Math.max(Number(limit) || 5, 1), 8)).catch(() => [])
    }

    const results = await response.json().catch(() => null)

    if (!Array.isArray(results)) return []

    return results
      .map((result) => {
        const mapped = mapGeocodeCandidate(result, texto)
        if (!mapped) return null
        return { ...mapped, engine: 'nominatim' }
      })
      .filter(Boolean)
      .map((candidate) => ({
        ...candidate,
        distanceKm: origin ? getDistanceKm(candidate, origin) : null,
      }))
      .sort((a, b) => (a.distanceKm ?? Number.POSITIVE_INFINITY) - (b.distanceKm ?? Number.POSITIVE_INFINITY))
  }

  // Las puertas de OTRA altura se descartan y las de la misma cuadra quedan
  // como aproximadas, cada una con su radio de duda.
  const crudos = await buscarEnNominatim(queryLabel)
  const exactos = verificarPuertas(crudos, address)

  // Con una puerta encontrada, solo las que nombran la calle que escribio el
  // cliente: "jose leon suarez 927" mostraba tambien "Acceso Eva Duarte de
  // Peron" y le pedia que eligiera.
  const delaCalle = soloLaCalleEscrita(exactos, address)
  if (delaCalle.some((c) => esPuerta(c.calidad) && c.precision === 'exacta')) {
    return delaCalle
  }
  // Puertas de la misma cuadra (950 por 955): sirven, pero antes se prueba si
  // las puertas de la calle dan un punto mas seguro.
  const cercanas = delaCalle.filter((c) => esPuerta(c.calidad))
  const dudaCercanas = cercanas.length ? Math.min(...cercanas.map((c) => c.radioM)) : Number.POSITIVE_INFINITY

  // El mapa no tiene ESA altura (OpenStreetMap carga solo algunas puertas de
  // cada calle) y devuelve la calle entera, con un punto en el medio que puede
  // caer en otra zona de envio. Se usa la puerta vecina mas cercana y se
  // conserva la altura que escribio el cliente.
  const altura = alturaEscrita(address)
  if (altura) {
    // Primero, las puertas conocidas de ESA calle (una sola consulta): la 1600
    // cae entre la 1550 y la 1650, o siguiendo la calle mas alla de la ultima.
    // Una puerta descartada (la 400 por la 1400) igual dice que la calle existe
    // y donde esta: sirve para traer sus puertas.
    const tramo = delaCalle.find((c) => Number.isFinite(c.lat))
      || soloLaCalleEscrita(crudos, address).find((c) => Number.isFinite(c.lat) && coincideConLoEscrito(c.label, address))
    const nombreCalle = tramo ? nombreDeCalleDeEtiqueta(tramo.label) : null
    // En una calle numerada ("Calle 88 275") el 88 es parte del nombre: si el
    // tramo que devolvio el mapa es otra ("Calle 94"), sus puertas no valen.
    const numerosDelNombre = (String(address || '').match(/\d+/g) || []).filter((n) => Number(n) !== altura)
    const tramoEsLaEscrita = !tramo || numerosDelNombre.every((n) => new RegExp(`(^|[^0-9])${n}([^0-9]|$)`).test(tramo.label))
    if (tramo && nombreCalle && tramoEsLaEscrita) {
      const puertas = await puertasDeLaCalle(nombreCalle, { lat: tramo.lat, lng: tramo.lng })
      const punto = ubicarAltura(altura, puertas)
      if (punto) {
        const radioM = radioDeAlturaUbicada(punto.tipo, punto.brecha)
        if (radioM >= dudaCercanas) return cercanas
        return [{
          id: `${punto.lat},${punto.lng}`,
          lat: punto.lat,
          lng: punto.lng,
          label: `${altura}, ${tramo.label}`,
          engine: 'overpass-altura',
          calidad: 'house',
          distanceKm: origin ? getDistanceKm(punto, origin) : null,
          radioM,
          precision: punto.tipo,
        }]
      }
    }
    if (cercanas.length) return cercanas
    for (const oleada of alturasVecinas(altura)) {
      const hallados = await Promise.all(
        oleada.slice(0, 2).map(async (vecina) => {
          const texto = [direccionConAltura(String(address || '').trim(), altura, vecina), neighborhood, city, province, DEFAULT_COUNTRY]
            .map((part) => String(part || '').trim())
            .filter(Boolean)
            .join(', ')
          const lista = await buscarEnNominatim(texto).catch(() => [])
          // La vecina tiene que ser ESA vecina: el buscador tambien puede contestar con otra puerta.
          const deEsaAltura = verificarPuertas(lista, direccionConAltura(String(address || '').trim(), altura, vecina))
            .filter((c) => esPuerta(c.calidad) && c.precision === 'exacta')
          return { vecina, lista: soloLaCalleEscrita(deEsaAltura, address) }
        }),
      )
      const conResultado = hallados
        .filter((h) => h.lista.length)
        .sort((a, b) => Math.abs(a.vecina - altura) - Math.abs(b.vecina - altura))
      if (conResultado.length) {
        const mejor = conResultado[0]
        return mejor.lista.map((c) => ({
          ...c,
          label: conLaAltura(c.label, mejor.vecina, altura),
          engine: 'nominatim-altura-cercana',
          radioM: radioPorDiferencia(mejor.vecina - altura),
          precision: 'cercana',
        }))
      }
    }
  }

  return cercanas.length ? cercanas : delaCalle
}

// Cuando OpenStreetMap no encuentra la puerta se prueba, en este orden, con los
// proveedores que tengan clave cargada: Google Maps, HERE y Mapbox. Cada uno se
// cobra o tiene cupo, asi que solo se consulta si el anterior no dio una puerta.
// Sin ninguna clave queda el resultado de OSM.
const esPuertaDeMapa = (c) =>
  ['house', 'building', 'place', 'yes'].includes(String(c?.calidad || '').toLowerCase())

async function buscarEnGoogle(queryLabel, address, origin) {
  const key = process.env.GOOGLE_MAPS_API_KEY
  if (!key) return []
  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json')
  url.searchParams.set('address', queryLabel)
  url.searchParams.set('key', key)
  url.searchParams.set('components', 'country:AR')
  if (origin) {
    url.searchParams.set('location', `${origin.lat},${origin.lng}`)
    url.searchParams.set('radius', '20000')
  }
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) })
  if (!response.ok) return []
  const data = await response.json()
  if (data.status !== 'OK' || !Array.isArray(data.results)) return []
  return data.results
    .map((r) => {
      const location = r.geometry?.location
      const label = String(r.formatted_address || queryLabel)
      if (/\d/.test(String(address)) && !/\d/.test(label)) return null
      const coords = normalizeCoordinates({ lat: location?.lat, lng: location?.lng, label })
      if (!coords) return null
      // Google contesta la calle entera (GEOMETRIC_CENTER) o el pueblo
      // (APPROXIMATE) cuando no tiene la altura: eso no es la puerta.
      const numero = (r.address_components || []).find((c) => c.types?.includes('street_number'))?.long_name ?? null
      const tipo = String(r.geometry?.location_type || '')
      return {
        id: String(r.place_id || `${coords.lat},${coords.lng}`),
        lat: coords.lat,
        lng: coords.lng,
        label: coords.label,
        engine: 'google',
        calidad: numero && (tipo === 'ROOFTOP' || tipo === 'RANGE_INTERPOLATED') ? 'house' : 'street',
        numero,
        interpolada: tipo === 'RANGE_INTERPOLATED',
        distanceKm: origin ? getDistanceKm(coords, origin) : null,
      }
    })
    .filter(Boolean)
}

async function buscarEnHere(queryLabel, origin) {
  const key = process.env.HERE_API_KEY
  if (!key) return []
  const url = new URL('https://geocode.search.hereapi.com/v1/geocode')
  url.searchParams.set('q', queryLabel)
  url.searchParams.set('in', 'countryCode:ARG')
  url.searchParams.set('limit', '5')
  url.searchParams.set('lang', 'es')
  url.searchParams.set('apiKey', key)
  if (origin) url.searchParams.set('at', `${origin.lat},${origin.lng}`)
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) })
  if (!response.ok) return []
  const data = await response.json().catch(() => null)
  return (data?.items || [])
    .map((it) => {
      const lat = Number(it?.position?.lat)
      const lng = Number(it?.position?.lng)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
      return {
        id: String(it?.id || `${lat},${lng}`),
        lat,
        lng,
        label: String(it?.address?.label || it?.title || queryLabel),
        engine: 'here',
        // houseNumber = puerta (puntual o interpolada); street/locality = solo la calle o la zona.
        calidad: it?.resultType === 'houseNumber' ? 'house' : String(it?.resultType || 'street'),
        numero: it?.address?.houseNumber ? String(it.address.houseNumber) : null,
        interpolada: it?.houseNumberType === 'interpolated',
        distanceKm: origin ? getDistanceKm({ lat, lng }, origin) : null,
      }
    })
    .filter(Boolean)
}

async function buscarEnMapbox(queryLabel, origin) {
  const key = process.env.MAPBOX_TOKEN
  if (!key) return []
  const url = new URL('https://api.mapbox.com/search/geocode/v6/forward')
  url.searchParams.set('q', queryLabel)
  url.searchParams.set('country', 'ar')
  url.searchParams.set('limit', '5')
  url.searchParams.set('language', 'es')
  url.searchParams.set('access_token', key)
  if (origin) {
    url.searchParams.set('proximity', `${origin.lng},${origin.lat}`)
    // Solo los alrededores del local: "Pellegrini 1600" devolvia la de Bragado.
    url.searchParams.set('bbox', `${origin.lng - 0.35},${origin.lat - 0.35},${origin.lng + 0.35},${origin.lat + 0.35}`)
  }
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) })
  if (!response.ok) return []
  const data = await response.json().catch(() => null)
  return (data?.features || [])
    .map((f) => {
      const [lng, lat] = f?.geometry?.coordinates || []
      if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return null
      const pr = f?.properties || {}
      return {
        id: String(f?.id || `${lat},${lng}`),
        lat: Number(lat),
        lng: Number(lng),
        label: String(pr.full_address || pr.name || queryLabel),
        engine: 'mapbox',
        calidad: pr.feature_type === 'address' ? 'house' : String(pr.feature_type || 'street'),
        // Mapbox, si no tiene esa altura, devuelve OTRA puerta de la calle
        // (match_code "unmatched"): el numero real se compara con lo escrito.
        numero: pr.context?.address?.address_number
          ? String(pr.context.address.address_number)
          : pr.address_number ? String(pr.address_number) : null,
        interpolada: ['inferred', 'plausible'].includes(String(pr.match_code?.address_number || '')),
        distanceKm: origin ? getDistanceKm({ lat: Number(lat), lng: Number(lng) }, origin) : null,
      }
    })
    .filter(Boolean)
}

/**
 * Un punto de un proveedor pago contra las puertas que OpenStreetMap conoce de
 * esa calle (shared/precisionDireccion.js). Sin altura escrita, sin puertas o si
 * Overpass no contesta a tiempo, no hay con que decir que esta mal.
 */
async function revisarConLaCalle(punto, direccion) {
  const altura = alturaEscrita(direccion)
  if (!altura) return { coherente: true, esperado: null, motivo: null }
  const puertas = await Promise.race([
    puertasDeLaCalleEscrita(palabrasDeCalle(direccion), punto).catch(() => []),
    new Promise((resolve) => setTimeout(() => resolve([]), 9000)),
  ])
  return coherenciaConLaCalle(punto, altura, puertas, ubicarAltura)
}

export async function geocodeDeliveryCandidates(entrada) {
  // La calle con el nombre que tiene en el mapa: "Pintos 372" en Chivilcoy es "General Pinto 372"
  // (shared/callesConOtroNombre.js). Lo marcado a mano en el panel se busca antes, como lo escribieron.
  const input = entrada?.address ? { ...entrada, address: conNombreDelMapa(entrada.address, entrada.city) } : entrada
  // Lo que queda sin radio (la calle entera) se califica aca.
  const osm = (await geocodeDeliveryCandidatesOsm(input)).map((c) =>
    c.radioM === undefined ? verificarPuertas([c], input.address)[0] || c : c,
  )
  // Solo la puerta EXACTA evita preguntarle a Google: la "altura vecina" o la
  // interpolada por la calle es una aproximacion y puede caer en otra zona
  // (Padre Zacarias 1908: OpenStreetMap no tiene esa altura, Google si).
  if (osm.some((c) => esPuertaDeMapa(c) && c.precision === 'exacta' && !String(c.engine || '').includes('altura'))) return osm

  const { address, neighborhood, city, province, originCoordinates } = input
  const tieneClave = Boolean(process.env.GOOGLE_MAPS_API_KEY || process.env.HERE_API_KEY || process.env.MAPBOX_TOKEN)
  if (!tieneClave || String(address || '').trim().length < 4) return osm

  const queryLabel = [address, neighborhood, city, province, DEFAULT_COUNTRY]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(', ')
  const origin = normalizeCoordinates(originCoordinates)

  // Si ninguno tiene la puerta exacta, gana la aproximacion con menos duda.
  const duda = (lista) =>
    lista.length ? Math.min(...lista.map((c) => (c.radioM === undefined ? Number.POSITIVE_INFINITY : c.radioM))) : Number.POSITIVE_INFINITY
  let mejor = osm
  for (const buscar of [
    () => buscarEnGoogle(queryLabel, address, origin),
    () => buscarEnHere(queryLabel, origin),
    () => buscarEnMapbox(queryLabel, origin),
  ]) {
    try {
      // Solo la calle escrita y solo con ESE numero: si el proveedor no tiene
      // la altura, devuelve otra puerta de la calle.
      const lista = verificarPuertas(
        (await buscar()).filter((c) => coincideConLoEscrito(c.label, address)).sort(
          (a, b) => (a.distanceKm ?? Number.POSITIVE_INFINITY) - (b.distanceKm ?? Number.POSITIVE_INFINITY),
        ),
        address,
      )
      const puerta = lista.find((c) => esPuertaDeMapa(c) && (c.precision === 'exacta' || c.precision === 'interpolada'))
      if (puerta) {
        // El numero coincide, pero ¿el PUNTO cuadra con las puertas que se
        // conocen de la calle? "Lavalle 1338" venia con el numero justo y el
        // punto de la 400 (rangos de numeros mal cargados en el proveedor).
        const revision = await revisarConLaCalle(puerta, address)
        if (revision.coherente) return lista
        console.warn(`menu: "${address}": ${puerta.engine} ${revision.motivo}; no se usa`)
        if (revision.esperado) {
          const segunLaCalle = {
            id: `${revision.esperado.lat},${revision.esperado.lng}`,
            lat: revision.esperado.lat,
            lng: revision.esperado.lng,
            label: puerta.label,
            engine: 'overpass-altura',
            calidad: 'house',
            radioM: revision.esperado.radioM,
            precision: revision.esperado.radioM === 0 ? 'exacta' : 'interpolada',
            distanceKm: origin ? getDistanceKm(revision.esperado, origin) : null,
          }
          if (duda([segunLaCalle]) < duda(mejor)) mejor = [segunLaCalle]
        }
        continue
      }
      if (duda(lista) < duda(mejor)) mejor = lista
    } catch (err) {
      console.warn('menu: proveedor de mapas fallo, se sigue con el siguiente', err)
    }
  }
  return mejor
}

export async function geocodeDeliveryAddress(input) {
  const [candidate] = await geocodeDeliveryCandidates({ ...input, limit: 1 })
  return candidate ?? null
}

/**
 * La direccion aproximada de un punto: lo que se le muestra al cliente cuando
 * marca su puerta en el mapa del menu. Google si hay clave, OpenStreetMap si
 * no. Nunca tira: sin direccion, el punto igual sirve.
 */
export async function reverseGeocodeDelivery(coordinates) {
  const punto = puntoValido(coordinates)
  if (!punto) return null

  const googleApiKey = process.env.GOOGLE_MAPS_API_KEY
  if (googleApiKey) {
    try {
      const googleUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json')
      googleUrl.searchParams.set('latlng', `${punto.lat},${punto.lng}`)
      googleUrl.searchParams.set('language', 'es')
      googleUrl.searchParams.set('key', googleApiKey)
      const response = await fetch(googleUrl, { headers: { Accept: 'application/json' } })
      if (response.ok) {
        const data = await response.json()
        if (data.status === 'OK' && Array.isArray(data.results) && data.results.length) {
          // El primero a veces es la manzana o el barrio: se prefiere uno con calle.
          const conCalle = data.results.find((r) => direccionDeGoogle(r).direccion) || data.results[0]
          return { ...punto, ...direccionDeGoogle(conCalle), engine: 'google' }
        }
      }
    } catch (err) {
      console.warn('menu: Google reverse geocoding failed, falling back to Nominatim', err)
    }
  }

  try {
    const url = new URL('https://nominatim.openstreetmap.org/reverse')
    url.searchParams.set('format', 'jsonv2')
    url.searchParams.set('lat', String(punto.lat))
    url.searchParams.set('lon', String(punto.lng))
    url.searchParams.set('zoom', '18')
    url.searchParams.set('addressdetails', '1')
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'capta-menu-delivery-zones/1.0',
        Accept: 'application/json',
        'Accept-Language': 'es',
      },
    })
    if (!response.ok) return { ...punto, direccion: '', etiqueta: '', engine: 'nominatim' }
    const data = await response.json()
    return { ...punto, ...direccionDeNominatim(data), engine: 'nominatim' }
  } catch {
    return { ...punto, direccion: '', etiqueta: '', engine: 'ninguno' }
  }
}

// `aproximada`: el mapa no encontro la direccion y devolvio el pueblo o el
// barrio. La zona y el envio se calculan igual, pero ese punto no es donde vive
// el cliente y no se guarda como su ubicacion.
function buildQuoteForCoordinates({ coordinates, settings, aproximada = false }) {
  // Con duda (el punto no es la puerta exacta): si en el radio entran dos
  // zonas se cobra la mas cara y se avisa (shared/precisionDireccion.js). El
  // cliente que marca su puerta en el mapa paga la zona justa.
  const radio = Number(coordinates?.radio) || 0
  const conDuda = zonaConDuda(coordinates, radio, (p) => findDeliveryZone(p, settings.zones))
  const zone = conDuda.zona
  const zonaDudosa = conDuda.dudosa
    ? {
        posibles: conDuda.posibles.map((z) => ({ id: z.id, name: z.name, fee: z.fee })),
        aviso: avisoDeZonaDudosa(conDuda.posibles, zone),
      }
    : null
  // `aproximada` (no se guarda como la ubicacion del cliente) sigue siendo el
  // pueblo, el barrio o el medio de la calle; un punto a una cuadra sirve igual.
  aproximada = aproximada || radio >= RADIO_CALLE_M

  if (!zone) {
    return {
      enabled: true,
      allowed: false,
      fee: 0,
      zone: null,
      coordinates,
      ...(aproximada ? { aproximada: true } : {}),
      message: 'La dirección está fuera del área de entrega del local.',
    }
  }

  return {
    enabled: true,
    allowed: true,
    fee: zone.fee,
    zone: {
      id: zone.id,
      name: zone.name,
      fee: zone.fee,
    },
    coordinates,
    ...(aproximada ? { aproximada: true } : {}),
    ...(zonaDudosa ? { zonaDudosa } : {}),
    message: `Zona de entrega: ${zone.name}.`,
  }
}

// La direccion marcada a mano en el panel (o una de la misma cuadra). Null si
// no hay o si no se puede consultar: ahi sigue la busqueda de siempre.
async function buscarDireccionAprendida(address, city) {
  const dir = String(address || '').trim()
  if (dir.length < 4) return null
  const config = getServerConfig()
  const key = config.supabaseWriteApiKey || config.supabaseApiKey
  if (!config.supabaseUrl || !key) return null
  const pedir = async (filtro) => {
    const url = `${config.supabaseUrl}/rest/v1/geocodificaciones?select=lat,lng,direccion,clave&calidad=eq.${CALIDAD_MANUAL}&${filtro}`
    const res = await fetch(url, { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(4000) })
    if (!res.ok) return []
    const filas = await res.json().catch(() => [])
    return Array.isArray(filas) ? filas.filter((f) => f && f.lat !== null && f.lng !== null) : []
  }
  try {
    const [exacta] = await pedir(`clave=eq.${encodeURIComponent(claveDireccion(dir, city))}&limit=1`)
    if (exacta) return { lat: Number(exacta.lat), lng: Number(exacta.lng), direccion: String(exacta.direccion || dir), exacta: true }

    const { calle, altura } = partirCalleYAltura(dir)
    if (altura === null || !calleConNombre(calle)) return null
    const ciudadClave = claveDireccion('', city)
    const patron = ciudadClave ? `${calle} *|${ciudadClave}` : `${calle} *`
    const deLaCalle = (await pedir(`clave=like.${encodeURIComponent(patron)}&limit=50`))
      .filter((f) => (ciudadClave ? true : !String(f.clave).includes('|')) && partirCalleYAltura(String(f.direccion || '')).calle === calle)
    const cercana = laMasCercana(deLaCalle, altura)
    return cercana ? { lat: Number(cercana.lat), lng: Number(cercana.lng), direccion: String(cercana.direccion), exacta: false } : null
  } catch {
    return null
  }
}

export async function resolveDeliveryQuote({
  horarios,
  fallbackFee,
  address,
  neighborhood,
  city,
  province,
  originCoordinates,
  coordinates,
  confirmed = false,
}) {
  const settings = getDeliveryZoneSettings(horarios)
  const businessLocation = normalizeBusinessLocation(horarios)
  const effectiveProvince = province || businessLocation.province
  const effectiveOrigin = originCoordinates || businessLocation.coordinates

  if (!settings.enabled) {
    return {
      enabled: false,
      allowed: true,
      fee: Math.max(0, Number(fallbackFee || 0)),
      zone: null,
      coordinates: null,
      message: '',
    }
  }

  // El punto de arranque del mapa no es la puerta de nadie: llega cuando el
  // cliente confirma el pin sin moverlo. Se ignora y se busca la direccion
  // escrita, que es lo unico que dijo de verdad.
  const selectedCoordinates = esElCentroPorDefecto(coordinates) ? null : normalizeCoordinates(coordinates)

  if (selectedCoordinates) {
    return buildQuoteForCoordinates({ coordinates: selectedCoordinates, settings })
  }

  // Una calle que ningun mapa conoce y el local ya marco en el panel.
  const aprendida = await buscarDireccionAprendida(address, city)
  if (aprendida) {
    // Marcada para otra altura de la cuadra: el punto tiene duda.
    const diferencia = aprendida.exacta
      ? 0
      : Math.abs((alturaEscrita(aprendida.direccion) ?? 0) - (alturaEscrita(String(address || '')) ?? 0))
    const punto = normalizeCoordinates({ lat: aprendida.lat, lng: aprendida.lng, label: address, radio: radioPorDiferencia(diferencia) })
    if (punto) return { ...buildQuoteForCoordinates({ coordinates: punto, settings }), aprendida }
  }

  const candidates = await geocodeDeliveryCandidates({
    address,
    neighborhood,
    city,
    province: effectiveProvince,
    originCoordinates: effectiveOrigin,
    limit: 5,
  })

  if (!candidates.length) {
    return {
      enabled: true,
      allowed: false,
      fee: 0,
      zone: null,
      coordinates: null,
      candidates: [],
      needsConfirmation: false,
      message: 'No pudimos ubicar esa dirección. Probá escribir calle y altura, sin ciudad.',
    }
  }

  const candidatesWithZones = candidates.map((candidate) => {
    // El radio de duda viaja con el punto: si el cliente elige esta opcion, el
    // pedido se cobra con la misma duda.
    const radio = Math.max(0, Math.round(Number(candidate.radioM) || 0))
    const coordinates = { lat: candidate.lat, lng: candidate.lng, label: candidate.label, ...(radio > 0 ? { radio } : {}) }
    const conDuda = zonaConDuda(coordinates, radio, (p) => findDeliveryZone(p, settings.zones))
    const zone = conDuda.zona
    return {
      id: candidate.id,
      label: candidate.label,
      distanceKm: candidate.distanceKm,
      engine: candidate.engine || 'unknown',
      coordinates,
      aproximada: radio >= RADIO_CALLE_M || esPuntoAproximado(candidate.calidad),
      zonaDudosa: conDuda.dudosa
        ? { posibles: conDuda.posibles.map((z) => ({ id: z.id, name: z.name, fee: z.fee })), aviso: avisoDeZonaDudosa(conDuda.posibles, zone) }
        : null,
      allowed: Boolean(zone),
      fee: zone?.fee ?? 0,
      zone: zone
        ? {
            id: zone.id,
            name: zone.name,
            fee: zone.fee,
          }
        : null,
    }
  })

  // Una sola direccion, o varias que cuestan lo mismo y estan todas adentro:
  // no hay nada que decidir, y pedirle al cliente que "confirme" su propia
  // direccion es una vuelta de mas.
  const todasPermitidas = candidatesWithZones.every((c) => c.allowed)
  const mismoEnvio = candidatesWithZones.every((c) => Math.round(c.fee) === Math.round(candidatesWithZones[0].fee))
  if (!confirmed && (candidatesWithZones.length === 1 || (todasPermitidas && mismoEnvio))) {
    return {
      ...buildQuoteForCoordinates({
        coordinates: candidatesWithZones[0].coordinates,
        settings,
        aproximada: esPuntoAproximado(candidates[0].calidad),
      }),
      candidates: [],
      needsConfirmation: false,
    }
  }

  if (!confirmed) {
    return {
      enabled: true,
      allowed: false,
      fee: 0,
      zone: null,
      coordinates: null,
      candidates: candidatesWithZones,
      needsConfirmation: true,
      message: 'Confirma cual de estas direcciones es la correcta.',
    }
  }

  return buildQuoteForCoordinates({
    coordinates: candidatesWithZones[0].coordinates,
    settings,
    aproximada: esPuntoAproximado(candidates[0].calidad),
  })
}
