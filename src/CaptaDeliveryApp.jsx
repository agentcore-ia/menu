import { cuentaPuedeUsarBeneficios } from '../shared/beneficiosCuenta.js'
import { useTrafico } from './useTrafico.js'
// La vitrina de Capta Delivery: una sola pantalla con todos los locales que
// reparten con Capta, para que el cliente elija y entre a pedir.
//
// Lo que se muestra lo decide el servidor (/api/delivery/locales). Aca no hay
// ninguna lista de locales escrita a mano: si un local no viene en la respuesta,
// no existe para esta pantalla.
//
// Al elegir un local se va a SU menu de siempre (/slug), que es el que sabe
// cobrar, calcular el envio y mandar el pedido. Esta pantalla no hace pedidos:
// los reparte.

import MisPuntos from './MisPuntos.jsx'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  aplicarConfigVitrina,
  bannersVitrina,
  CATEGORIAS,
  ciudadPareja,
  GRUPOS,
  gruposVisibles,
  localCoincideCon,
  seccionVitrina,
  textoVitrina,
} from '../shared/vitrinaCapta.js'

/** La imagen del cuadrado de una categoria: la que subio el admin o la de fabrica. */
function imagenDeGrupo(grupo) {
  return grupo?.imagen || `/capta/categorias/${grupo?.id}.webp?v=3`
}
import { almacenDelNavegador, leerDatos, olvidarDatos } from '../shared/datosDelCliente.js'
import { celularValido, normalizarCelular } from '../shared/celular.js'
import { FormularioMandado } from './MandadoCapta.jsx'
import { leerEnCurso } from './mandadoEnCurso.js'
import { VisorSeguimiento } from './VisorSeguimiento.jsx'
import { useAppSinPedidos } from './estadoDeLaApp.js'
import { mensajeAppCerrada, pausaDeLaApp, PAUSAS_APP, cierreParcial } from '../shared/appCapta.js'
import { CIERRES_DE_UN_LOCAL, cierreDelLocal } from '../shared/cierreGeneral.js'
import { actualizarPedidos, consultarPedidosGuardados, resumenesDePedidosGuardados, unirPedidosDeCuentaYDispositivo } from './pedidoActivo.js'
import { cerrarPedidosVencidos } from '../shared/pedidoVencido.js'
import { Ingresar, NombreDeLaCuenta, VueltaDeRedes } from './CuentaCapta.jsx'
import { borrarSesion, celularLindo, guardarBeneficioElegido, guardarSesion, leerBeneficioElegido, leerSesion, pedirCuenta, tomarBienvenida } from './sesionCapta.js'
import { tokenDeAvisos } from './avisosApp.js'
import { capturarInvitacion, tomarRegalo } from './invitacionCapta.js'
import { RegaloInvitacion } from './RegaloInvitacion.jsx'
import { Rueda, RuletaCapta } from './RuletaCapta.jsx'
import { borrarGiroSinCuenta, leerGiroSinCuenta } from '../shared/ruletaSinRegistro.js'
import { InvitacionRegistro } from './InvitacionRegistro.jsx'
import { ESPERA_MS, guardarCierreInvitacion, leerCierreInvitacion, puedeInvitar } from '../shared/invitarRegistro.js'
import { leerVueltaDeRed } from '../shared/ingresoRedes.js'
import { entradaVisible, vitrinaLista } from './splashCapta.js'
import { leerUltimosPedidos, resumenDelPedido } from '../shared/volverAPedir.js'
import { quitarFavoritos, todosLosFavoritos } from '../shared/favoritosProductos.js'
import { coincideConElRubro, normalizarTexto, palabrasDeLaBusqueda } from '../shared/busquedaProductos.js'
import { eventoMeta, iniciarPixelMeta } from './pixelMeta.js'
import './CaptaDelivery.css'
import { FRANJAS_INICIO, momentoDelInicio, seleccionarInicio } from '../shared/inicioDinamico.js'

// "Elegí tu ciudad": las que no se ofrecen aunque haya un local cargado ahí (pedido del usuario, 2/12:
// Chacabuco), y las que se anuncian sin poder elegirse todavía.
const CIUDADES_OCULTAS = new Set([ciudadPareja('Chacabuco')])
const CIUDADES_PROXIMAMENTE = ['Junín', 'Necochea']

const CLAVE_CIUDAD = 'capta-vitrina-ciudad'
const CLAVE_FAVORITOS = 'capta-vitrina-favoritos'
const CLAVE_CELULAR = 'capta-vitrina-celular'

function Icono({ nombre, relleno = false }) {
  return (
    <span
      className="material-symbols-outlined cd-icono"
      style={relleno ? { fontVariationSettings: "'FILL' 1" } : undefined}
      aria-hidden="true"
    >
      {nombre}
    </span>
  )
}

function pesos(valor) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(Number(valor) || 0)
}

/** Lo que el cliente eligio la vez pasada, guardado en SU telefono. */
function leerPreferencia(clave, porDefecto = null) {
  try {
    const valor = almacenDelNavegador()?.getItem(clave)
    return valor === null || valor === undefined ? porDefecto : JSON.parse(valor)
  } catch {
    return porDefecto
  }
}

function guardarPreferencia(clave, valor) {
  try {
    almacenDelNavegador()?.setItem(clave, JSON.stringify(valor))
  } catch {
    // Sin localStorage (Safari en privado) la pantalla funciona igual, solo que
    // no recuerda la ciudad ni los favoritos.
  }
}

function useVitrina() {
  const [estado, setEstado] = useState({ cargando: true, error: '', locales: [], ciudades: [] })
  // Sube de a uno cuando el cliente toca "Reintentar": es lo que vuelve a
  // disparar la carga sin tener que tocar el estado dentro del efecto.
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    let vivo = true

    fetch('/api/delivery/locales')
      .then((respuesta) => {
        if (!respuesta.ok) throw new Error('No se pudo cargar')
        return respuesta.json()
      })
      .then((datos) => {
        if (!vivo) return
        // Nombres, cuadrados, banners y textos que el admin cambio desde el panel.
        aplicarConfigVitrina(datos?.config)
        setEstado({
          cargando: false,
          error: '',
          locales: Array.isArray(datos?.locales) ? datos.locales : [],
          ciudades: Array.isArray(datos?.ciudades) ? datos.ciudades : [],
        })
      })
      .catch(() => {
        if (!vivo) return
        setEstado({
          cargando: false,
          error: 'No pudimos cargar los locales. Fijate la conexión y volvé a intentar.',
          locales: [],
          ciudades: [],
        })
      })

    return () => {
      vivo = false
    }
  }, [intento])

  const recargar = useCallback(() => {
    setEstado((previo) => ({ ...previo, cargando: true, error: '' }))
    setIntento((n) => n + 1)
  }, [])

  useEffect(() => {
    const ahora = Date.now()
    const timers = [...PAUSAS_APP, ...CIERRES_DE_UN_LOCAL, cierreParcial].flatMap(({ desde, hasta }) => [desde, hasta])
      .filter(t => t > ahora && t - ahora < 2147483647)
      .map(t => window.setTimeout(recargar, t - ahora))
    return () => timers.forEach(id => window.clearTimeout(id))
  }, [recargar])

  const cierre = pausaDeLaApp(Date.now(), '*')
  const locales = useMemo(() => cierre
    ? estado.locales.map(l => pausaDeLaApp(Date.now(), l.slug) ? { ...l, abierto: false, programable: false } : l)
    : estado.locales, [estado.locales, cierre])
  return { ...estado, locales, recargar }
}

/**
 * Las ciudades donde Capta hace mandados (las prende Capta desde su panel).
 * Va aparte de la lista de locales: si falla, la vitrina se ve igual, sin la
 * entrada de mandados.
 */
function useMandados() {
  const [ciudades, setCiudades] = useState([])

  useEffect(() => {
    let vivo = true
    fetch('/api/delivery/mandados?accion=ciudades')
      .then((respuesta) => (respuesta.ok ? respuesta.json() : null))
      .then((datos) => {
        if (vivo && Array.isArray(datos?.ciudades)) setCiudades(datos.ciudades)
      })
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [])

  return ciudades
}

/**
 * La foto de la tarjeta.
 *
 * Si el local no tiene foto (o la que tiene no carga), queda un fondo con su
 * color de marca y la inicial: nunca un cuadro roto.
 */
function Portada({ local }) {
  const [fallo, setFallo] = useState(false)
  const inicial = String(local.nombre || '?').trim().charAt(0).toUpperCase()

  if (!local.portada || fallo) {
    return (
      <div
        className="cd-portada cd-portada-sin-foto"
        style={{ '--cd-marca': local.color || '#f97316' }}
        aria-hidden="true"
      >
        {local.logo ? null : <span>{inicial}</span>}
      </div>
    )
  }

  return (
    <img
      className="cd-portada"
      src={local.portada}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFallo(true)}
    />
  )
}

function LogoLocal({ local }) {
  const [fallo, setFallo] = useState(false)
  const inicial = String(local.nombre || '?').trim().charAt(0).toUpperCase()

  if (!local.logo || fallo) {
    return (
      <span className="cd-logo-local cd-logo-inicial" style={{ background: local.color || '#f97316' }}>
        {inicial}
      </span>
    )
  }

  return (
    <span className="cd-logo-local">
      <img src={local.logo} alt="" loading="lazy" onError={() => setFallo(true)} />
    </span>
  )
}

/** El logo chico de las tiras horizontales (no va encima de una foto). */
function MiniLogo({ local }) {
  const [fallo, setFallo] = useState(false)
  const inicial = String(local.nombre || '?').trim().charAt(0).toUpperCase()
  return (
    <span className="cd-mini-logo" style={{ background: local.logo && !fallo ? '#fff' : local.color || '#f97316' }}>
      {local.logo && !fallo ? <img src={local.logo} alt="" loading="lazy" onError={() => setFallo(true)} /> : inicial}
    </span>
  )
}

/** Que puede hacer ahora con ese local, en pocas palabras. */
function estadoCorto(local) {
  if (local.abierto || (pausaDeLaApp(Date.now(), local.slug) && !cierreDelLocal(Date.now(), local.slug))) return local.tiempo ? `Abierto · ${local.tiempo}` : 'Abierto'
  // Cerrado es "Cerrado", sin mas (decision del usuario, 3/12): ni horario ni "podés programar".
  return 'Cerrado'
}

/**
 * "Volver a pedir": el ultimo pedido de cada local, guardado en este telefono
 * (shared/volverAPedir.js). Un toque abre el menu con el carrito ya armado,
 * con los precios de hoy.
 */
function VolverAPedir({ pedidos }) {
  return (
    <section className="cd-tira" aria-label="Volver a pedir">
      <div className="cd-titulo-seccion">
        <h2>Volver a pedir</h2>
      </div>
      <div className="cd-carrusel">
        {pedidos.map(({ pedido, local }) => (
          <a
            key={local.slug}
            className="cd-repetir"
            href={`/${encodeURIComponent(local.slug)}?vitrina=1&repetir=1`}
          >
            <MiniLogo local={local} />
            <span className="cd-repetir-textos">
              <strong>{local.nombre}</strong>
              <small>{resumenDelPedido(pedido)}</small>
              <em>{local.abierto ? 'Repetir pedido' : local.programable ? 'Programarlo de nuevo' : estadoCorto(local)}</em>
            </span>
          </a>
        ))}
      </div>
    </section>
  )
}

const ICONOS_BENEFICIO = {
  envio_gratis: 'delivery_dining',
  porcentaje: 'percent',
  monto: 'payments',
  producto: 'redeem',
}

const quitarAcentos = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

/**
 * Los cupones de Capta (los crea el admin): los de la cuenta primero, despues
 * las ofertas a la vista. El beneficio elegido se usa al pedir.
 *
 * El beneficio y sus condiciones quedan arriba del código, en una sola tarjeta.
 */
function BeneficiosParaVos({ cupones, locales, elegido, onElegir }) {
  const lista = [
    ...cupones.billetera.map((c) => ({ ...c, propio: true })),
    ...cupones.ofertas.filter((o) => !cupones.billetera.some((b) => b.codigo === o.codigo)),
  ]
  if (!lista.length) return null

  return (
    <section className="cd-tira cd-beneficios" aria-labelledby="cd-beneficios-titulo">
      <div className="cd-titulo-seccion">
        <h2 id="cd-beneficios-titulo">Beneficios para vos</h2>
      </div>
      <div className="cd-carrusel cd-carrusel-cupones">
        {lista.map((c) => {
          const comercios = (c.locales || []).map((local) => ({
            ...local,
            ...locales.find((l) => l.slug === local.slug),
          }))
          const titulo = String(c.titulo ?? '').trim()
          const beneficio = String(c.texto ?? '').trim()
          const tituloNormalizado = quitarAcentos(titulo)
          const beneficioNormalizado = quitarAcentos(beneficio)
          const subtitulo = tituloNormalizado === beneficioNormalizado
            ? ''
            : tituloNormalizado.startsWith(`${beneficioNormalizado} `)
              ? titulo.slice(beneficio.length).trim()
              : titulo
          return (
            <button
              key={c.codigo}
              type="button"
              className="cd-cupon"
              style={{ '--cd-marca': c.color || '#16a34a' }}
              aria-pressed={elegido === c.codigo}
              onClick={() => onElegir(c)}
            >
              <span className="cd-cupon-cuerpo">
                {comercios.length ? (
                  <span className="cd-cupon-comercios">
                    <span className="cd-cupon-alcance">{comercios.length === 1 ? 'Solo en' : 'Válido en'}</span>
                    {comercios.map((local) => (
                      <span className="cd-cupon-comercio" key={local.slug}>
                        <MiniLogo local={local} />
                        <span>{local.nombre}</span>
                      </span>
                    ))}
                  </span>
                ) : null}
                <span className="cd-cupon-texto">
                  <strong>{beneficio}</strong>
                  {subtitulo ? <small>{subtitulo}</small> : null}
                </span>
                <span className="cd-cupon-icono" aria-hidden="true">
                  <Icono nombre={ICONOS_BENEFICIO[c.tipo] || 'local_offer'} />
                </span>
                <span className="cd-cupon-condiciones">
                  {c.minimoCompra > 0 ? <span>{`Compra mínima $${c.minimoCompra.toLocaleString('es-AR')}`}</span> : null}
                  {todaviaNoEmpieza(c.desde) ? (
                    <span className="cd-cupon-desde">{`Disponible a partir del ${new Date(c.desde).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' })}`}</span>
                  ) : (
                    <span>{c.hasta ? `Hasta el ${new Date(c.hasta).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })}` : 'Sin vencimiento'}</span>
                  )}
                </span>
              </span>
              <span className="cd-cupon-codigo">
                <b>{c.codigo}</b>
                <span className="cd-cupon-accion">
                  <Icono nombre={elegido === c.codigo ? 'check' : 'arrow_forward'} />
                  {elegido === c.codigo ? 'Elegido' : 'Usar beneficio'}
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

/** Las promos de los locales de la ciudad (las carga Capta desde su panel). */
function PromosDeHoy({ locales }) {
  return (
    <section className="cd-tira" aria-label="Promos de hoy">
      <div className="cd-titulo-seccion">
        <h2>Promos de hoy</h2>
      </div>
      <div className="cd-carrusel">
        {locales.map((local) => (
          <a
            key={local.slug}
            className={`cd-promo ${local.abierto || local.programable ? '' : 'cd-promo-cerrada'}`}
            href={`/${encodeURIComponent(local.slug)}?vitrina=1`}
            style={{ '--cd-marca': local.color || '#f4511e' }}
          >
            <span className="cd-promo-icono">
              <Icono nombre="local_offer" relleno />
            </span>
            <strong>{local.promo}</strong>
            <span className="cd-promo-pie">
              <MiniLogo local={local} />
              <span>
                <b>{local.nombre}</b>
                <small>{estadoCorto(local)}</small>
              </span>
            </span>
          </a>
        ))}
      </div>
    </section>
  )
}

// Los carruseles configurados en el panel también aportan la oferta del día.
function useSlidersDelInicio(ciudad, activo) {
  const [datos, setDatos] = useState({ ciudad: null, sliders: [], agendaOferta: null })
  useEffect(() => {
    if (!activo) return undefined
    const abortar = new AbortController()
    const consultar = () => fetch(`/api/delivery/sliders?ciudad=${encodeURIComponent(ciudad || '')}`, { signal: abortar.signal, cache: 'no-store' })
      .then((r) => r.ok ? r.json() : { sliders: [] })
      .then(d => {
        if (!abortar.signal.aborted) setDatos({
          ciudad,
          sliders: Array.isArray(d.sliders) ? d.sliders : [],
          agendaOferta: Array.isArray(d.agendaOferta) ? d.agendaOferta : null,
          ofertaProgramada: d.ofertaProgramada ?? null,
        })
      })
      .catch(() => {})
    void consultar()
    const reloj = window.setInterval(consultar, 30000)
    return () => { abortar.abort(); window.clearInterval(reloj) }
  }, [ciudad, activo])
  return datos.ciudad === ciudad ? datos : { sliders: [], agendaOferta: null }
}

const presentacionesSuper = {
  "95f46f08-2af4-4cb5-bdb2-fcb8a510a37d": {
    "nombre": "Yerba Playadito",
    "unidad": "1 kg"
  },
  "55c38b50-0cdd-4895-8f42-88f1a4c0a6fa": {
    "nombre": "Galletitas Oreo",
    "unidad": "118 g"
  },
  "86475d82-ef06-4e0f-9f5e-117b29285ccb": {
    "nombre": "Coca-Cola Original",
    "unidad": "354 ml"
  },
  "4d401848-b06b-41b3-91cd-b902fb6030c5": {
    "nombre": "Cacao Nesquik",
    "unidad": "360 g"
  },
  "946ebccb-b578-41a2-b216-1ee66acdcdf6": {
    "nombre": "Manteca La Serenísima",
    "unidad": "100 g"
  },
  "b71f7fd2-0e6e-4a2b-af27-3a6306268c06": {
    "nombre": "Arroz Gallo Oro",
    "unidad": "1 kg"
  },
  "9dadbf55-d1a8-4e2e-91be-6e8bee71bdf2": {
    "nombre": "Aceite de girasol Cañuelas",
    "unidad": "900 ml"
  },
  "3668876f-625a-40db-b138-0c8dc6ecf479": {
    "nombre": "Cereal Nesquik",
    "unidad": "210 g"
  }
}

function Supermercado({ slider, locales }) {
  if (!slider?.productos.length) return null
  const slug = slider.productos[0].local.slug
  const mismoLocal = slider.productos.every(p => p.local.slug === slug)
  return (
    <section id="super" aria-label={slider.titulo} className="cd-tira cd-super">
      <div className="cd-titulo-seccion">
        <h2>{slider.titulo}</h2>
        {mismoLocal && <a href={'/' + slug + '?vitrina=1'}>Ver todo <Icono nombre="chevron_right" /></a>}
      </div>
      <div className="cd-carrusel">
        {slider.productos.map(p => {
          const local = locales.find(l => l.slug === p.local.slug) || p.local
          const ficha = presentacionesSuper[p.id]
          return (
            <a key={p.id} className="super-item" href={'/' + local.slug + '?vitrina=1&producto=' + p.id}>
              {p.foto && <img alt={p.nombre} src={p.foto} referrerPolicy="no-referrer" loading="lazy" />}
              <strong>{pesos(p.precio)}</strong>
              <b>{ficha?.nombre || p.nombre}</b>
              {ficha && <small>{ficha.unidad}</small>}
              <span><MiniLogo local={local} />{local.abierto ? local.nombre : local.nombre + ' · Cerrado'}</span>
            </a>
          )
        })}
      </div>
    </section>
  )
}

function SlidersDelInicio({ sliders }) {
  return sliders.map((s) => (
    <section className="cd-tira cd-explora cd-ofertas" key={s.id} aria-label={s.titulo}>
      <div className="cd-titulo-seccion">
        <h2>{s.titulo}</h2>
        <span className="cd-ofertas-etiqueta">{s.productos.some((p) => p.precioHabitual) ? 'Solo en Capta' : 'Para vos'}</span>
      </div>
      <div className="cd-carrusel">{s.productos.map((p) => (
        <ProductoExplora
          key={p.id}
          p={p}
          permitirSinFoto
        />
      ))}</div>
    </section>
  ))
}

function InicioDinamico({ ciudad, sliders, agendaOferta, ofertaProgramada }) {
  const [datos, setDatos] = useState(null)
  const [momento, setMomento] = useState(momentoDelInicio)
  const [diaPrevia, setDiaPrevia] = useState(0)
  const [franjaPrevia, setFranjaPrevia] = useState('')
  useEffect(() => {
    const abortar = new AbortController()
    const consultar = () => fetch(`/api/delivery/explora?ciudad=${encodeURIComponent(ciudad || '')}`, { signal: abortar.signal })
      .then(r => r.ok ? r.json() : { productos: [] })
      .then(d => {
        if (!abortar.signal.aborted) setDatos({ ciudad, productos: Array.isArray(d.productos) ? d.productos : [], destacadoId: d.destacadoId ?? null, paraHoy: d.paraHoy ?? {} })
      }).catch(() => {})
    void consultar()
    const reloj = window.setInterval(() => {
      setMomento(momentoDelInicio())
      void consultar()
    }, 60000)
    return () => {
      abortar.abort()
      window.clearInterval(reloj)
    }
  }, [ciudad])

  const franja = franjaPrevia || momento.franja
  const { oferta, destacado, recomendaciones } = seleccionarInicio({
    productos: datos?.ciudad === ciudad ? datos.productos : [], paraHoy: (datos?.ciudad === ciudad && datos.paraHoy?.[franja]) || [], destacadoId: datos?.ciudad === ciudad ? datos.destacadoId : null, sliders, dia: momento.dia + diaPrevia, franja, agendaOferta, ofertaProgramada,
  })
  if (!destacado) return null
  const titulo = oferta ? 'Oferta del día' : 'Destacado de hoy'
  return (
    <>
      {import.meta.env.DEV ? (
        <div className="cd-inicio-previa" aria-label="Controles de vista previa">
          <span>Vista previa de la rotación</span>
          <label>Día <select value={diaPrevia} onChange={e => setDiaPrevia(Number(e.target.value))}>
            <option value={0}>Hoy</option><option value={1}>Mañana</option><option value={2}>Pasado mañana</option>
          </select></label>
          <label>Momento <select value={franjaPrevia} onChange={e => setFranjaPrevia(e.target.value)}>
            <option value="">Hora actual</option>
            {Object.entries(FRANJAS_INICIO).map(([id, f]) => <option key={id} value={id}>{f.texto}</option>)}
          </select></label>
        </div>
      ) : null}
      <section className="cd-tira cd-oferta-diaria" aria-label={titulo}>
        <div className="cd-titulo-seccion"><h2>{titulo}</h2></div>
        <ProductoExplora key={destacado.id} p={destacado} permitirSinFoto />
      </section>
      {recomendaciones.length ? (
        <section className="cd-tira cd-para-hoy cd-ofertas" aria-label="Para pedir hoy">
          <div className="cd-titulo-seccion"><h2>Para pedir hoy</h2><span className="cd-ofertas-etiqueta">{FRANJAS_INICIO[franja].texto}</span></div>
          <div className="cd-carrusel">
            {recomendaciones.map(p => <ProductoExplora key={p.id} p={p} permitirSinFoto />)}
          </div>
        </section>
      ) : null}
    </>
  )
}

function ProductoExplora({ p, permitirSinFoto = false }) {
  const [sinFoto, setSinFoto] = useState(false)
  const [avisoCerrado, setAvisoCerrado] = useState(false)
  if (sinFoto && !permitirSinFoto) return null
  const local = p.local
  const href = `/${encodeURIComponent(local.slug)}?vitrina=1&producto=${encodeURIComponent(p.id)}`
  return (
    <>
    <a
      className={`cd-explora-card ${local.abierto ? '' : 'cd-explora-cerrado'}`}
      href={href}
      aria-disabled={p.agotado === true}
      onClick={(evento) => {
        if (p.agotado) { evento.preventDefault(); return }
        // Cerrado: primero se avisa, y si toma pedidos para mas tarde se ofrece programar.
        if (local.abierto) return
        evento.preventDefault()
        setAvisoCerrado(true)
      }}
    >
      <span className="cd-explora-foto">
        {p.agotado ? <span className="cd-oferta-agotada" role="status">AGOTADO</span> : null}
        {p.foto && !sinFoto ? <img src={p.foto} alt="" loading="lazy" onError={() => setSinFoto(true)} /> : <span className="cd-producto-sin-foto"><Icono nombre="shopping_bag" /></span>}
        <span className="cd-explora-precio">{p.precioHabitual ? <del>{pesos(p.precioHabitual)}</del> : null}{pesos(p.precio)}</span>
        {p.precioHabitual ? <span className="cd-oferta-descuento">−{Number(p.porcentajeDescuento ?? (1 - p.precio / p.precioHabitual) * 100).toLocaleString('es-AR', { maximumFractionDigits: 2 })}%</span> : null}
      </span>
      <strong>{p.nombre}</strong>
      <span className="cd-explora-local">
        <MiniLogo local={local} />
        <span>
          <b>{local.nombre}</b>
          <small>{estadoCorto(local)}</small>
        </span>
      </span>
    </a>
    {avisoCerrado ? createPortal(
      <Hoja titulo={`${local.nombre} está cerrado`} onCerrar={() => setAvisoCerrado(false)}>
        <div className="cd-aviso-cerrado">
          {p.foto && !sinFoto ? <img src={p.foto} alt="" /> : null}
          <p className="cd-hoja-texto">
            {local.programable
              ? `Ahora no está atendiendo, pero podés dejar tu pedido de ${p.nombre} programado para cuando abra.`
              : `Ahora no está atendiendo y no toma pedidos para más tarde.${local.proximaApertura ? ` ${local.proximaApertura}.` : ''}`}
          </p>
          {local.programable ? (
            <a className="cd-sumate-enviar cd-aviso-cerrado-boton" href={href}>
              Quiero programar mi pedido para después
            </a>
          ) : (
            <button type="button" className="cd-sumate-enviar" onClick={() => setAvisoCerrado(false)}>
              Entendido
            </button>
          )}
        </div>
      </Hoja>,
      document.body,
    ) : null}
    </>
  )
}

function Hoja({ titulo, children, onCerrar, clase = '' }) {
  useEffect(() => {
    const alTeclear = (evento) => {
      if (evento.key === 'Escape') onCerrar()
    }
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [onCerrar])

  return (
    <div className="cd-hoja-fondo" role="dialog" aria-modal="true" aria-label={titulo} onClick={onCerrar}>
      <div className={`cd-hoja ${clase}`.trim()} onClick={(evento) => evento.stopPropagation()}>
        <div className="cd-hoja-barra">
          <h2>{titulo}</h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar">
            <Icono nombre="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Lo que este telefono tiene guardado del cliente (su libreta, no una base nuestra). */
function MisDatos({ onCerrar }) {
  const [datos, setDatos] = useState(() => leerDatos(almacenDelNavegador()))

  const borrar = () => {
    olvidarDatos(almacenDelNavegador())
    setDatos(null)
  }

  return (
    <Hoja titulo="Mis datos" onCerrar={onCerrar}>
      {datos ? (
        <>
          <p className="cd-hoja-texto">
            Esto quedó guardado en este teléfono para no tener que escribirlo en cada pedido. No sale de acá.
          </p>
          <dl className="cd-datos">
            {datos.name ? (
              <div>
                <dt>Nombre</dt>
                <dd>{datos.name}</dd>
              </div>
            ) : null}
            {datos.phone ? (
              <div>
                <dt>Celular</dt>
                <dd>{datos.phone}</dd>
              </div>
            ) : null}
            {datos.address ? (
              <div>
                <dt>Dirección</dt>
                <dd>{datos.address}</dd>
              </div>
            ) : null}
            {datos.neighborhood ? (
              <div>
                <dt>Barrio</dt>
                <dd>{datos.neighborhood}</dd>
              </div>
            ) : null}
          </dl>
          <button type="button" className="cd-boton-borrar" onClick={borrar}>
            Borrar mis datos de este teléfono
          </button>
        </>
      ) : (
        <p className="cd-hoja-texto">
          Todavía no hay nada guardado. Cuando hagas un pedido, tus datos quedan en este teléfono para la próxima.
        </p>
      )}
    </Hoja>
  )
}

/**
 * El banner de arriba de todo.
 *
 * La portada de respaldo toma el nombre de la ciudad elegida.
 */
function Banner({ ciudad }) {
  return (
    <section className="cd-banner">
      <div>
        <p className="cd-banner-kicker">{(ciudad || 'Tu ciudad').toUpperCase()}</p>
        <h1>
          Tus sabores favoritos,
          <br />
          <em>más cerca</em>
        </h1>
        <p className="cd-banner-texto">Apoyá lo de tu ciudad, pedí por Capta.</p>
      </div>
      <img className="cd-banner-logo" src="/capta/marca/logo-redondo.webp" width="104" height="104" alt="" />
    </section>
  )
}

/** "Mis puntos": la pantalla vive en MisPuntos.jsx; aca se le pasan las herramientas de la vitrina. */
function MisPuntosHoja({ onCerrar }) {
  const [celularInicial] = useState(() => {
    const guardado = leerPreferencia(CLAVE_CELULAR, '')
    if (typeof guardado === 'string' && guardado) return guardado
    // Si ya hizo un pedido desde este telefono, el numero ya lo tenemos.
    const datos = leerDatos(almacenDelNavegador())
    return datos?.phone ? String(datos.phone) : ''
  })

  return (
    <MisPuntos
      onCerrar={onCerrar}
      pesos={pesos}
      celularInicial={celularInicial}
      celularValido={celularValido}
      normalizarCelular={normalizarCelular}
      alGuardarCelular={(numero) => guardarPreferencia(CLAVE_CELULAR, numero)}
    />
  )
}

/** Los iconos de la barra de abajo, dibujados como en el diseño (trazo fino). */
function IconoBarra({ nombre, activo }) {
  const trazo = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round' }
  if (nombre === 'inicio') {
    return activo ? (
      <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
        <path d="M3.6 10.4 12 3.5l8.4 6.9V20a1 1 0 0 1-1 1h-4.6v-6.2H9.2V21H4.6a1 1 0 0 1-1-1z" fill="currentColor" />
      </svg>
    ) : (
      <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
        <path d="M3.6 10.4 12 3.5l8.4 6.9V20a1 1 0 0 1-1 1h-4.6v-6.2H9.2V21H4.6a1 1 0 0 1-1-1z" {...trazo} />
      </svg>
    )
  }
  if (nombre === 'pedidos') {
    return (
      <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
        <rect x="5.5" y="3" width="13" height="18" rx="3" {...trazo} fill={activo ? 'currentColor' : 'none'} />
        <path d="M9 3.2v1.3a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1V3.2" {...trazo} stroke={activo ? '#fff' : 'currentColor'} />
      </svg>
    )
  }
  if (nombre === 'guardados') {
    return (
      <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
        <path d="M6.5 3.5h11a1 1 0 0 1 1 1V21l-6.5-4.6L5.5 21V4.5a1 1 0 0 1 1-1z" {...trazo} fill={activo ? 'currentColor' : 'none'} />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
      <circle cx="12" cy="8" r="4.2" {...trazo} fill={activo ? 'currentColor' : 'none'} />
      <path d="M4 20.5c.9-4 4.1-6.2 8-6.2s7.1 2.2 8 6.2" {...trazo} fill={activo ? 'currentColor' : 'none'} />
    </svg>
  )
}

/**
 * Sube al principio. En el celular la pagina no scrollea: scrollea #root (ver el CSS de la barra de abajo),
 * en la compu scrollea la ventana. Se mueven las dos y la que no scrollea no hace nada.
 */
function subirAlInicio(suave) {
  const opciones = { top: 0, behavior: suave ? 'smooth' : 'auto' }
  window.scrollTo(opciones)
  document.getElementById('root')?.scrollTo(opciones)
}

function BarraInferior({ vista, onVista, onPuntos, guardados, puntosAbierto = false }) {
  const items = [
    { id: 'inicio', texto: 'Inicio' },
    { id: 'pedidos', texto: 'Pedidos' },
    { id: 'puntos', texto: 'Mis puntos' },
    { id: 'guardados', texto: 'Guardados', globo: guardados || 0 },
    { id: 'perfil', texto: 'Perfil' },
  ]
  // "Ver todos" y los cuadrados de categorias siguen siendo parte del inicio.
  const activa = puntosAbierto ? 'puntos' : ['todos', 'grupo'].includes(vista) ? 'inicio' : vista

  return (
    <nav className="cd-barra-inferior" aria-label="Secciones">
      {items.map((item) =>
        item.id === 'puntos' ? (
          <button key={item.id} type="button" className="cd-nav-puntos" onClick={onPuntos} aria-current={puntosAbierto ? 'page' : undefined}>
            <svg className="cd-nav-bulto" viewBox="0 0 156 31" aria-hidden="true"><path d="M0,30 C18,30 26,27 36,19 C47,10 60,2 78,2 C96,2 109,10 120,19 C130,27 138,30 156,30 L156,31 L0,31 Z" fill="#fff" /></svg>
            <span className="cd-nav-icono"><span className="cd-nav-puntos-boton"><svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" fill="none" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3.4" y="8.3" width="17.2" height="3.4" rx="1.4" />
              <path d="M5.2 11.7v7.2a2.1 2.1 0 0 0 2.1 2.1h9.4a2.1 2.1 0 0 0 2.1-2.1v-7.2" />
              <path d="M12 8.3V21" />
              <path d="M12 8.3C9.6 8.3 7.2 7.5 7.2 5.8 7.2 4.5 8.4 3.8 9.6 4.1 11.1 4.5 12 6.3 12 8.3Z" />
              <path d="M12 8.3c2.4 0 4.8-.8 4.8-2.5 0-1.3-1.2-2-2.4-1.7C12.9 4.5 12 6.3 12 8.3Z" />
            </svg></span></span>
            <span>{item.texto}</span>
          </button>
        ) : (
        <button
          key={item.id}
          type="button"
          className={activa === item.id ? 'cd-nav-activo' : ''}
          aria-current={activa === item.id ? 'page' : undefined}
          onClick={() => onVista(item.id)}
        >
          <span className="cd-nav-icono">
            <IconoBarra nombre={item.id} activo={activa === item.id} />
            {item.globo ? <span className="cd-globo">{item.globo}</span> : null}
          </span>
          {item.texto}
        </button>
        ),
      )}
    </nav>
  )
}

/** "Chivilcoy" -> "chivilcoy": el nombre de los archivos de cada ciudad. */
function claveDeCiudad(ciudad) {
  return ciudadPareja(ciudad).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

const CLAVE_ULTIMO_DESTACADO = 'capta-ultimo-destacado-chivilcoy'
const meriendasDeChivilcoy = [
  ['dolce', [['dolce', 'Cheesecake de frutos rojos de Dolce']]],
  ['mr-pasteleria', [['mr-pasteleria', 'Cookie triple chocolate de MR Pastelería']]],
  ['boutique-cian', [['boutique-cian', 'Roll de canela de Boutique Cian']]],
]

const destacadosDeChivilcoy = [
  ['bruderpizza', [['calabresa', 'Súper Calabresa de Bruder'], ['matambre', 'Empanada XXL de matambre a la pizza de Bruder']]],
  ['babson', [['lomo', 'Lomo Babson'], ['milanesa', 'Milanesa napolitana de Babson']]],
  ['rebel', [['rebel', 'Cheese Rebel de Rebel']]],
  ['la-argenta', [['la-argenta', 'Empanada de carne a cuchillo de La Argenta']]],
  ['tio-moe', [['tio-moe', 'La Bart de Tío Moe']]],
]

function bannersDeChivilcoy({ franja }, locales, sorteo) {
  const cena = franja === 'cena'
  const banners = [{
    src: '/capta/slider/' + (cena ? 'cena' : 'merienda') + '.webp',
    alt: cena ? '¿Qué cenamos hoy?' : '¿Qué merendamos hoy?',
  }]
  const destacados = franja === 'merienda' ? meriendasDeChivilcoy : destacadosDeChivilcoy
  const disponibles = destacados.filter(([slug]) => locales.some(local => local.slug === slug))
  if (disponibles.length) {
    const candidatos = disponibles.length > 1
      ? disponibles.filter(([slug]) => slug !== sorteo.anterior)
      : disponibles
    const [slug, productos] = candidatos[Math.floor(sorteo.local * candidatos.length)]
    const [archivo, nombre] = productos[Math.floor(sorteo.producto * productos.length)]
    banners.push({ slug, src: '/capta/slider/' + archivo + '.webp', alt: nombre + '. Abrir la carta', link: '/' + slug + '?vitrina=1' })
  }
  return banners
}

function nuevoSorteo() {
  return {
    anterior: leerPreferencia(CLAVE_ULTIMO_DESTACADO),
    local: Math.random(),
    producto: Math.random(),
  }
}

function Carrusel({ ciudad, promos, locales }) {
  const [sorteo, setSorteo] = useState(nuevoSorteo)
  useEffect(() => {
    const alVolver = evento => {
      if (evento.persisted) setSorteo(nuevoSorteo())
    }
    window.addEventListener('pageshow', alVolver)
    return () => window.removeEventListener('pageshow', alVolver)
  }, [])
  const [momento, setMomento] = useState(momentoDelInicio)
  useEffect(() => {
    const actualizar = () => setMomento(momentoDelInicio())
    const reloj = window.setInterval(actualizar, 30000)
    document.addEventListener('visibilitychange', actualizar)
    return () => {
      window.clearInterval(reloj)
      document.removeEventListener('visibilitychange', actualizar)
    }
  }, [])
  const clave = claveDeCiudad(ciudad)
  const [rotas, setRotas] = useState([])
  const [actual, setActual] = useState({ ciudad: '', indice: 0 })
  const pistaRef = useRef(null)
  const tocandoRef = useRef(false)

  const slides = useMemo(() => {
    const imagenes = clave === 'chivilcoy'
      ? bannersDeChivilcoy(momento, locales, sorteo)
      : (bannersVitrina() || []).filter(b => b.activo).map(b => ({ src: b.imagen, alt: b.alt || 'Capta Delivery', link: b.link }))
    const lista = imagenes.map((imagen) => ({ id: imagen.src, tipo: 'imagen', ...imagen }))
    // Chivilcoy muestra los banners configurados para el inicio.
    if (clave !== 'chivilcoy' && seccionVitrina('promos')) for (const local of promos.slice(0, 3)) lista.push({ id: `promo-${local.slug}`, tipo: 'promo', local })
    const sanas = lista.filter((s) => !rotas.includes(s.id))
    return sanas.some((s) => s.tipo === 'imagen') ? sanas : [{ id: 'dibujado', tipo: 'dibujado' }, ...sanas]
  }, [clave, promos, rotas, momento, locales, sorteo])

  const destacado = slides.find(slide => slide.slug)?.slug
  useEffect(() => {
    if (destacado) guardarPreferencia(CLAVE_ULTIMO_DESTACADO, destacado)
  }, [destacado])

  const total = slides.length
  const indiceActual = actual.ciudad === clave ? Math.min(total - 1, actual.indice) : 0

  useEffect(() => {
    if (pistaRef.current) pistaRef.current.scrollLeft = 0
  }, [clave])

  // Pasa solo cada 5 segundos, salvo que el cliente lo este moviendo.
  useEffect(() => {
    if (total < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    const intervalo = window.setInterval(() => {
      const pista = pistaRef.current
      if (!pista || tocandoRef.current) return
      const siguiente = (Math.round(pista.scrollLeft / pista.clientWidth) + 1) % total
      pista.scrollTo({ left: siguiente * pista.clientWidth, behavior: 'smooth' })
    }, 5000)
    return () => window.clearInterval(intervalo)
  }, [clave, total])

  const alMover = () => {
    const pista = pistaRef.current
    if (pista) setActual({ ciudad: clave, indice: Math.round(pista.scrollLeft / Math.max(1, pista.clientWidth)) })
  }

  return (
    <section className="cd-carrusel-hero" aria-label="Novedades">
      <div
        className="cd-carrusel-pista"
        ref={pistaRef}
        onScroll={alMover}
        onPointerDown={() => (tocandoRef.current = true)}
        onPointerUp={() => (tocandoRef.current = false)}
        onPointerCancel={() => (tocandoRef.current = false)}
        onTouchStart={() => (tocandoRef.current = true)}
        onTouchEnd={() => (tocandoRef.current = false)}
      >
        {slides.map((slide) => (
          <div key={slide.id} className="cd-slide">
            {slide.tipo === 'imagen' ? (
              slide.link ? (
                <a href={slide.link} aria-label={slide.alt}>
                  <img src={slide.src} alt={slide.alt} onError={() => setRotas((previas) => [...previas, slide.id])} />
                </a>
              ) : (
                <img src={slide.src} alt={slide.alt} onError={() => setRotas((previas) => [...previas, slide.id])} />
              )
            ) : slide.tipo === 'promo' ? (
              <a
                className="cd-slide-promo"
                href={`/${encodeURIComponent(slide.local.slug)}?vitrina=1`}
                style={{ '--cd-marca': slide.local.color || '#f4511e' }}
              >
                <span className="cd-slide-promo-etiqueta">{textoVitrina('promoHoy')}</span>
                <strong>{slide.local.promo}</strong>
                <span className="cd-slide-promo-local">
                  <MiniLogo local={slide.local} />
                  {slide.local.nombre}
                </span>
              </a>
            ) : (
              <Banner ciudad={ciudad} />
            )}
          </div>
        ))}
      </div>
      {total > 1 ? (
        <div className="cd-puntos-carrusel" aria-hidden="true">
          {slides.map((slide, i) => (
            <span key={slide.id} className={i === indiceActual ? 'cd-punto-activo' : ''} />
          ))}
        </div>
      ) : null}
    </section>
  )
}

/**
 * La barra de "Categorías" del inicio: una tarjeta con una fila de circulos que
 * se desliza (shared/vitrinaCapta.js, GRUPOS). La categoria elegida queda con el
 * nombre en negrita y subrayado naranja; arranca en la primera.
 *
 * Las imagenes de cada circulo son /capta/categorias/<id>.webp.
 */
/** Un beneficio con fecha de inicio que todavia no llego (premio de la ruleta con fecha). */
function todaviaNoEmpieza(desde) {
  return Boolean(desde) && Date.parse(desde) > Date.now()
}

function Categorias({ onElegir, onVerTodas }) {
  return (
    <section className="cd-cats" aria-label="Categorías">
      <div className="cd-cats-cabeza">
        <h2>{textoVitrina('categorias')}</h2>
        <button type="button" onClick={onVerTodas}>
          Ver todas <Icono nombre="arrow_forward" />
        </button>
      </div>
      <div className="cd-cats-fila">
        {gruposVisibles().map((grupo) => (
          <button
            key={grupo.id}
            type="button"
            className="cd-cat"
            onClick={() => onElegir(grupo.id)}
          >
            <span className="cd-cat-circulo" style={{ background: grupo.circulo || grupo.fondo }}>
              <img src={imagenDeGrupo(grupo)} alt="" width="300" height="300" decoding="async" />
            </span>
            <span className="cd-cat-nombre">{grupo.label}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

/** "★ 4.8 · 20-30 min" — las estrellas solo si hay opiniones de verdad. */
function LineaDeEstado({ local }) {
  const estrellas = local.calificacion ? (
    <span className="cd-estrellas">
      <Icono nombre="star" relleno /> {local.calificacion.promedio.toFixed(1)}
    </span>
  ) : null
  // Cerrado: solo "Cerrado" (decision del usuario). Que se puede programar se ve
  // al entrar al menu, que es donde se elige la hora.
  const texto = local.abierto ? local.tiempo || 'Abierto' : 'Cerrado'
  return (
    <p className={`cd-linea-estado ${local.abierto ? '' : 'cd-linea-cerrado'}`}>
      {estrellas}
      {estrellas ? <span className="cd-separador">·</span> : null}
      <span>{texto}</span>
    </p>
  )
}

/** La tarjeta de un comercio en las grillas. */
export function TarjetaCerca({ local, esFavorito, onFavorito, enLista = false, href }) {
  const url = href || `/${encodeURIComponent(local.slug)}?vitrina=1`
  return (
    <article className={`cd-cerca ${enLista ? 'cd-cerca-lista' : ''} ${local.abierto ? '' : 'cd-cerca-cerrado'}`}>
      <a className="cd-cerca-foto" href={url} aria-label={`Ver el menú de ${local.nombre}`}>
        <Portada local={local} />
        {local.promo ? <span className="cd-promo-cinta">{local.promo}</span> : null}
        <span className="cd-cerca-pie-foto">
          <LogoLocal local={local} />
        </span>
      </a>
      {onFavorito ? <button
        type="button"
        className={`cd-favorito ${esFavorito ? 'cd-favorito-si' : ''}`}
        onClick={() => onFavorito(local.slug)}
        aria-pressed={esFavorito}
        aria-label={esFavorito ? `Sacar ${local.nombre} de guardados` : `Guardar ${local.nombre}`}
      >
        <Icono nombre="favorite" relleno={esFavorito} />
      </button> : null}
      <a className="cd-cerca-cuerpo" href={url}>
        <h3>{local.nombre}</h3>
        <p className="cd-cerca-rubro">{local.categoriaNombre}</p>
        <LineaDeEstado local={local} />
      </a>
    </article>
  )
}

/** La lista en grilla de una pantalla ("Ver todos", una categoria, guardados, una busqueda). */
function ListaDeLocales({ locales, favoritos, onFavorito }) {
  const abiertos = locales.filter((l) => l.abierto)
  const cerrados = locales.filter((l) => !l.abierto)
  return (
    <>
      {abiertos.length ? (
        <div className="cd-grilla-cerca">
          {abiertos.map((local) => (
            <TarjetaCerca key={local.slug} local={local} esFavorito={favoritos.includes(local.slug)} onFavorito={onFavorito} enLista />
          ))}
        </div>
      ) : null}
      {cerrados.length ? (
        <>
          <div className="cd-seccion-cabeza cd-seccion-suave">
            <h2>Abren más tarde</h2>
            <span className="cd-cuenta">{cerrados.length}</span>
          </div>
          <div className="cd-grilla-cerca">
            {cerrados.map((local) => (
              <TarjetaCerca key={local.slug} local={local} esFavorito={favoritos.includes(local.slug)} onFavorito={onFavorito} enLista />
            ))}
          </div>
        </>
      ) : null}
    </>
  )
}

/** Un producto encontrado en la busqueda: tocarlo abre su ficha en el menu del local. */
function ProductoEncontrado({ p, conLocal = true }) {
  const [sinFoto, setSinFoto] = useState(false)
  const local = p.local
  const estado = local.abierto ? local.tiempo || 'Abierto' : 'Cerrado'
  return (
    <a
      className={`cd-producto ${local.abierto ? '' : 'cd-producto-cerrado'}`}
      href={`/${encodeURIComponent(local.slug)}?vitrina=1&producto=${encodeURIComponent(p.id)}`}
    >
      {/* Sin foto no va nada en su lugar (ni el logo del local). */}
      {p.foto && !sinFoto ? (
        <img className="cd-producto-foto" src={p.foto} alt="" loading="lazy" onError={() => setSinFoto(true)} />
      ) : null}
      <span className="cd-producto-textos">
        <strong>{p.nombre}</strong>
        {p.descripcion ? <small className="cd-producto-desc">{p.descripcion}</small> : null}
        <small className="cd-producto-local">
          {conLocal ? `${local.nombre} · ${estado}` : estado}
        </small>
      </span>
      <span className="cd-producto-precio">{pesos(p.precio)}</span>
    </a>
  )
}

/** Los productos marcados con el corazon en los menus, juntos por comercio. */
function ProductosGuardados({ ids, onQuitar }) {
  const [estado, setEstado] = useState({ clave: '', productos: [], error: false })
  const [intento, setIntento] = useState(0)
  const clave = `${ids.join(',')}|${intento}`

  useEffect(() => {
    if (!ids.length) return undefined
    let vivo = true
    fetch(`/api/delivery/buscar?ids=${encodeURIComponent(ids.join(','))}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('sin respuesta'))))
      .then((datos) => {
        if (vivo) setEstado({ clave, productos: Array.isArray(datos?.productos) ? datos.productos : [], error: false })
      })
      .catch(() => {
        if (vivo) setEstado((previo) => ({ ...previo, clave, error: true }))
      })
    return () => {
      vivo = false
    }
    // La clave resume los ids y el reintento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave])

  if (!ids.length) return null
  const listo = estado.clave === clave
  // Al sacar uno, los demas siguen en pantalla mientras se vuelve a consultar.
  const visibles = estado.productos.filter((p) => ids.includes(String(p.id).toLowerCase()))
  const faltan = listo && !estado.error ? ids.filter((id) => !visibles.some((p) => String(p.id).toLowerCase() === id)) : []
  const porLocal = new Map()
  for (const p of visibles) porLocal.set(p.local.slug, [...(porLocal.get(p.local.slug) ?? []), p])

  return (
    <section className="cd-guardados" aria-label="Productos guardados">
      <div className="cd-seccion-cabeza cd-seccion-suave">
        <h2>Productos</h2>
        {visibles.length ? <span className="cd-cuenta">{visibles.length}</span> : null}
      </div>
      {!listo && !visibles.length ? <p className="cd-hoja-texto">Buscando tus productos…</p> : null}
      {listo && estado.error ? (
        <p className="cd-hoja-texto">
          No pudimos cargar tus productos.{' '}
          <button type="button" className="cd-guardados-accion" onClick={() => setIntento((n) => n + 1)}>Reintentar</button>
        </p>
      ) : null}
      {[...porLocal.values()].map((productos) => (
        <div key={productos[0].local.slug} className="cd-guardados-local">
          <h3><a href={`/${encodeURIComponent(productos[0].local.slug)}?vitrina=1`}>{productos[0].local.nombre}</a></h3>
          <div className="cd-lista-productos">
            {productos.map((p) => (
              <div key={p.id} className="cd-guardado">
                <ProductoEncontrado p={p} conLocal={false} />
                <button type="button" className="cd-guardado-quitar" onClick={() => onQuitar([p.id])} aria-label={`Sacar ${p.nombre} de guardados`}>
                  <Icono nombre="favorite" relleno />
                </button>
              </div>
            ))}
          </div>
        </div>
      ))}
      {faltan.length ? (
        <p className="cd-hoja-texto">
          {faltan.length === 1 ? 'Un producto que guardaste no está disponible ahora.' : `${faltan.length} productos que guardaste no están disponibles ahora.`}{' '}
          <button type="button" className="cd-guardados-accion" onClick={() => onQuitar(faltan)}>{faltan.length === 1 ? 'Sacarlo' : 'Sacarlos'}</button>
        </p>
      ) : null}
    </section>
  )
}

function TarjetaPedidoActivo({ pedido }) {
  const detalle = [pedido.local, pedido.numero ? `Pedido #${pedido.numero}` : ''].filter(Boolean).join(' · ')

  return (
    <section className="cd-pedido-activo" aria-label="Pedido activo">
      <span className="cd-perfil-icono">
        <Icono nombre={pedido.estado === 'En camino' ? 'delivery_dining' : 'receipt_long'} />
      </span>
      <div className="cd-pedido-textos">
        <strong aria-live="polite">{pedido.estado}</strong>
        {detalle ? <small>{detalle}</small> : null}
      </div>
      <a className="cd-boton-chico" href={pedido.seguimiento}>
        Ver seguimiento
      </a>
    </section>
  )
}

/** Un pedido de su cuenta (de cualquier local, de cualquier telefono). */
function FilaPedidoDeCuenta({ p, local, repetible }) {
  return (
    <div className="cd-pedido-fila">
      {local ? (
        <MiniLogo local={local} />
      ) : (
        <span className="cd-perfil-icono">
          <Icono nombre="receipt_long" />
        </span>
      )}
      <span className="cd-pedido-textos">
        <strong>
          {p.local || 'Pedido'} · #{p.numero}
        </strong>
        <small>
          {new Date(p.fecha).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })} · {pesos(p.total)}
        </small>
        <small className={p.terminado ? '' : 'cd-pedido-estado-vivo'}>{p.estado}</small>
      </span>
      {!p.terminado && p.seguimiento ? (
        <a className="cd-boton-chico" href={p.seguimiento} target="_blank" rel="noopener noreferrer">
          Seguir
        </a>
      ) : repetible && local ? (
        <a className="cd-boton-chico cd-boton-suave" href={`/${encodeURIComponent(local.slug)}?vitrina=1&repetir=1`}>
          Repetir
        </a>
      ) : null}
    </div>
  )
}

/**
 * Pedidos. Con la cuenta abierta: los de TODOS sus locales y telefonos (los
 * trae el dashboard por su celular verificado). Sin cuenta: lo que quedo en
 * este telefono, y la invitacion a entrar.
 */
function MisPedidos({ locales, ultimos, mandadoEnCurso, sesion, pedidosCuenta, pedidosDispositivo, onEntro, onIrAlInicio }) {
  const conLocal = ultimos
    .map((pedido) => ({ pedido, local: locales.find((l) => l.slug === pedido.slug) }))
    .filter((x) => x.local)
  const repetibles = new Set(ultimos.map((u) => u.slug))
  const pedidos = unirPedidosDeCuentaYDispositivo(pedidosCuenta, pedidosDispositivo)
  const enCurso = pedidos.filter((p) => !p.terminado)
  const anteriores = pedidos.filter((p) => p.terminado)

  return (
    <section className="cd-pagina">
      <h1 className="cd-pagina-titulo">Tus pedidos</h1>
      {mandadoEnCurso ? (
        <a className="cd-pedido-fila cd-pedido-en-curso" href={mandadoEnCurso.seguimiento} target="_blank" rel="noopener noreferrer">
          <span className="cd-mandados-icono">
            <Icono nombre="route" />
          </span>
          <span className="cd-pedido-textos">
            <strong>Tu mandado{mandadoEnCurso.numero ? ` #${mandadoEnCurso.numero}` : ''}</strong>
            <small>En curso · tocá para ver en qué va</small>
          </span>
          <Icono nombre="chevron_right" />
        </a>
      ) : null}

      {sesion ? (
        pedidosCuenta === null && !pedidos.length ? (
          <p className="cd-hoja-texto">Cargando tus pedidos…</p>
        ) : pedidos.length ? (
          <>
            {enCurso.length ? <h2 className="cd-pedidos-subtitulo">En curso</h2> : null}
            {enCurso.map((p) => (
              <FilaPedidoDeCuenta key={`${p.slug}-${p.numero}`} p={p} local={locales.find((l) => l.slug === p.slug)} repetible={repetibles.has(p.slug)} />
            ))}
            {anteriores.length ? <h2 className="cd-pedidos-subtitulo">Anteriores</h2> : null}
            {anteriores.map((p) => (
              <FilaPedidoDeCuenta key={`${p.slug}-${p.numero}`} p={p} local={locales.find((l) => l.slug === p.slug)} repetible={repetibles.has(p.slug)} />
            ))}
          </>
        ) : (
          <div className="cd-vacio">
            <img className="cd-vacio-logo" src="/capta/marca/logo-redondo.webp" alt="" width="64" height="64" />
            <p>Todavía no hay pedidos con tu celular. Cuando pidas, los vas a ver acá.</p>
            <button type="button" className="cd-boton-chico" onClick={onIrAlInicio}>
              Ver locales
            </button>
          </div>
        )
      ) : (
        <>
          {enCurso.length ? <h2 className="cd-pedidos-subtitulo">En curso</h2> : null}
          {enCurso.map((p) => <FilaPedidoDeCuenta key={p.seguimiento} p={p} local={locales.find((l) => l.slug === p.slug)} />)}
          {conLocal.map(({ pedido, local }) => (
            <div key={local.slug} className="cd-pedido-fila">
              <MiniLogo local={local} />
              <span className="cd-pedido-textos">
                <strong>{local.nombre}</strong>
                <small>{resumenDelPedido(pedido, 3)}</small>
                <small className="cd-pedido-fecha">
                  {new Date(pedido.at).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}
                </small>
              </span>
              <a className="cd-boton-chico" href={`/${encodeURIComponent(local.slug)}?vitrina=1&repetir=1`}>
                {local.abierto ? 'Repetir' : local.programable ? 'Programar' : 'Ver'}
              </a>
            </div>
          ))}
          <div className="cd-tarjeta-ingresar">
            <Ingresar titulo="Entrá para ver todos tus pedidos" onListo={onEntro} />
          </div>
        </>
      )}
    </section>
  )
}

/**
 * Iconos de linea del Perfil: un solo trazo y un solo color, como los de las apps grandes de delivery
 * (los de Material en un cuadradito de color se veian improvisados).
 */
const TRAZOS_PERFIL = {
  // Moneda con estrella: los puntos.
  puntos: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m12 7.6 1.36 2.76 3.04.44-2.2 2.14.52 3.03L12 14.54l-2.72 1.43.52-3.03-2.2-2.14 3.04-.44Z" />
    </>
  ),
  // Persona: los datos.
  datos: (
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.8 20c.7-3.6 3.6-5.6 7.2-5.6s6.5 2 7.2 5.6" />
    </>
  ),
  // Pin: la ciudad.
  ciudad: (
    <>
      <path d="M12 21s-6.6-5.9-6.6-11.2a6.6 6.6 0 0 1 13.2 0C18.6 15.1 12 21 12 21Z" />
      <circle cx="12" cy="9.8" r="2.4" />
    </>
  ),
  // Local con toldo: sumar un negocio.
  negocio: (
    <>
      <path d="M4 9.5V20h16V9.5" />
      <path d="M3 9.5 4.6 4h14.8L21 9.5a2.6 2.6 0 0 1-4.5 1.6 2.9 2.9 0 0 1-4.5 0 2.9 2.9 0 0 1-4.5 0A2.6 2.6 0 0 1 3 9.5Z" />
      <path d="M9.5 20v-5h5v5" />
    </>
  ),
  // Moto: ser repartidor.
  repartidor: (
    <>
      <circle cx="6" cy="17" r="2.6" />
      <circle cx="18" cy="17" r="2.6" />
      <path d="M8.6 17h6.8l2-6.5H13" />
      <path d="M15 6.5h2.2l1.3 4" />
      <path d="M3.5 12.5h5.2l2.2 4.5" />
    </>
  ),
  // Bolsa: los mandados.
  mandado: (
    <>
      <path d="M5.2 8h13.6l-1 12H6.2Z" />
      <path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" />
    </>
  ),
}

function IconoPerfil({ nombre }) {
  return (
    <svg className="cd-perfil-svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {TRAZOS_PERFIL[nombre]}
    </svg>
  )
}

/** Perfil: su cuenta (o entrar), sus puntos, sus datos, la ciudad y los mandados. */
function Perfil({ ciudad, sesion, onSesion, onSalir, onCuentaBorrada, onPuntos, onDatos, onCiudad, onMandado, onVerificar }) {
  const datos = leerDatos(almacenDelNavegador())
  const [sumarse, setSumarse] = useState('')
  const sumate = [
    { id: 'negocio', titulo: 'Sumá tu negocio', detalle: 'Vendé por delivery con Capta' },
    { id: 'repartidor', titulo: 'Quiero ser repartidor', detalle: 'Repartí con Capta Delivery' },
  ]
  const filas = [
    { id: 'puntos', titulo: 'Mis puntos', detalle: 'Lo que juntaste pidiendo por Capta', accion: onPuntos },
    { id: 'datos', titulo: 'Mis datos', detalle: datos?.address || 'Todavía no guardaste una dirección', accion: onDatos },
    { id: 'ciudad', titulo: 'Mi ciudad', detalle: ciudad || 'Elegí tu ciudad', accion: onCiudad },
    onMandado ? { id: 'mandado', titulo: 'Pedir un mandado', detalle: 'Te compramos o llevamos lo que necesites', accion: onMandado } : null,
  ].filter(Boolean)
  return (
    <section className="cd-pagina">
      <h1 className="cd-pagina-titulo">Perfil</h1>
      {sesion ? (
        <NombreDeLaCuenta sesion={sesion} onCambio={onSesion} />
      ) : (
        <div className="cd-tarjeta-ingresar">
          <Ingresar onListo={onSesion} />
        </div>
      )}
      {sesion?.cliente?.telefonoVerificado === false && !cuentaPuedeUsarBeneficios(sesion.cliente) ? <button type="button" className="cd-boton-chico" onClick={onVerificar}>Verificar mi celular para usar beneficios</button> : null}
      <div className="cd-perfil-lista">
        {filas.map((fila) => (
          <button key={fila.id} type="button" className="cd-perfil-fila" onClick={fila.accion}>
            <IconoPerfil nombre={fila.id} />
            <span className="cd-pedido-textos">
              <strong>{fila.titulo}</strong>
              <small>{fila.detalle}</small>
            </span>
            <svg className="cd-perfil-flecha" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
        ))}
      </div>
      <h2 className="cd-perfil-subtitulo">Trabajá con Capta</h2>
      <div className="cd-perfil-lista">
        {sumate.map((fila) => (
          <button key={fila.id} type="button" className="cd-perfil-fila" onClick={() => setSumarse(fila.id)}>
            <IconoPerfil nombre={fila.id} />
            <span className="cd-pedido-textos">
              <strong>{fila.titulo}</strong>
              <small>{fila.detalle}</small>
            </span>
            <svg className="cd-perfil-flecha" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
        ))}
      </div>
      {sumarse ? <Sumarse tipo={sumarse} ciudad={ciudad} sesion={sesion} onCerrar={() => setSumarse('')} /> : null}
      {sesion ? (
        <button type="button" className="cd-boton-borrar" onClick={onSalir}>
          Cerrar sesión
        </button>
      ) : null}
      {sesion ? <EliminarCuenta sesion={sesion} onBorrada={onCuentaBorrada} /> : null}
    </section>
  )
}

const VEHICULOS = ['Moto', 'Bici', 'Auto', 'A pie']

/**
 * "Sumá tu negocio" / "Quiero ser repartidor": un formulario corto. Queda en el panel de Capta
 * (Capta Delivery > Solicitudes) y le llega un WhatsApp al admin.
 */
function Sumarse({ tipo, ciudad, sesion, onCerrar }) {
  const esNegocio = tipo === 'negocio'
  const [f, setF] = useState(() => {
    const guardados = leerDatos(almacenDelNavegador())
    return {
      nombre: sesion?.cliente?.nombre || guardados?.name || '',
      telefono: sesion?.cliente?.telefono ? celularLindo(sesion.cliente.telefono) : guardados?.phone || '',
      ciudad: ciudad || '',
      negocio: '',
      rubro: '',
      vehiculo: '',
      mensaje: '',
    }
  })
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [listo, setListo] = useState(false)
  const campo = (k) => ({ value: f[k], onChange: (e) => setF((x) => ({ ...x, [k]: e.target.value })) })

  const enviar = async (e) => {
    e.preventDefault()
    setError('')
    if (!celularValido(f.telefono)) {
      setError('Escribí tu celular con característica, por ejemplo 2346 587122.')
      return
    }
    if (!esNegocio && !f.vehiculo) {
      setError('Elegí con qué repartirías.')
      return
    }
    setEnviando(true)
    try {
      await pedirCuenta('POST', {
        accion: 'solicitud',
        tipo,
        nombre: f.nombre,
        telefono: f.telefono,
        ciudad: f.ciudad,
        ...(esNegocio ? { negocio: f.negocio, rubro: f.rubro } : { vehiculo: f.vehiculo }),
        mensaje: f.mensaje,
      })
      setListo(true)
    } catch (err) {
      setError(err.message || 'No pudimos enviar tu solicitud. Probá de nuevo.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Hoja titulo={esNegocio ? 'Sumá tu negocio' : 'Quiero ser repartidor'} onCerrar={onCerrar}>
      {listo ? (
        <div className="cd-sumate-listo">
          <span className="cd-sumate-listo-icono" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          </span>
          <strong>¡Recibimos tus datos!</strong>
          <p>Te vamos a escribir por WhatsApp al {celularLindo(normalizarCelular(f.telefono))} para contarte cómo seguir.</p>
          <button type="button" className="cd-sumate-enviar" onClick={onCerrar}>
            Listo
          </button>
        </div>
      ) : (
        <form className="cd-sumate-form" onSubmit={enviar}>
          <p className="cd-hoja-texto">
            {esNegocio
              ? 'Recibí pedidos por Capta y nosotros nos encargamos del envío. Dejanos tus datos y te contactamos.'
              : 'Sumate al equipo de repartidores de Capta en tu ciudad. Dejanos tus datos y te contactamos.'}
          </p>
          {esNegocio ? (
            <>
              <label>
                <span>Nombre del negocio</span>
                <input required maxLength={80} autoComplete="organization" placeholder="Ej. La Esquina" {...campo('negocio')} />
              </label>
              <label>
                <span>
                  Rubro <em>(opcional)</em>
                </span>
                <input maxLength={60} placeholder="Ej. Pizzería, heladería, almacén" {...campo('rubro')} />
              </label>
            </>
          ) : null}
          <label>
            <span>{esNegocio ? 'Tu nombre' : 'Nombre y apellido'}</span>
            <input required maxLength={80} autoComplete="name" {...campo('nombre')} />
          </label>
          <label>
            <span>Celular con característica</span>
            <input required type="tel" inputMode="tel" autoComplete="tel" placeholder="Ej. 2346 587122" {...campo('telefono')} />
          </label>
          <label>
            <span>Ciudad</span>
            <input required maxLength={60} autoComplete="address-level2" {...campo('ciudad')} />
          </label>
          {!esNegocio ? (
            <fieldset className="cd-sumate-opciones">
              <legend>¿Con qué repartirías?</legend>
              <div>
                {VEHICULOS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={f.vehiculo === v}
                    className={f.vehiculo === v ? 'cd-sumate-opcion cd-sumate-opcion-activa' : 'cd-sumate-opcion'}
                    onClick={() => setF((x) => ({ ...x, vehiculo: v }))}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}
          <label>
            <span>
              ¿Algo más que quieras contarnos? <em>(opcional)</em>
            </span>
            <textarea rows={3} maxLength={400} {...campo('mensaje')} />
          </label>
          {error ? <p className="cd-puntos-error">{error}</p> : null}
          <button type="submit" className="cd-sumate-enviar" disabled={enviando}>
            {enviando ? 'Enviando…' : 'Enviar'}
          </button>
        </form>
      )}
    </Hoja>
  )
}

/** "Eliminar mi cuenta": Google Play exige poder borrarla desde la app. Pide escribir ELIMINAR. */
function EliminarCuenta({ sesion, onBorrada }) {
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')
  if (!abierto) {
    return (
      <button type="button" className="cd-eliminar-cuenta-link" onClick={() => setAbierto(true)}>
        Eliminar mi cuenta
      </button>
    )
  }
  const confirmado = texto.trim().toUpperCase() === 'ELIMINAR'
  const borrar = async () => {
    if (!confirmado || trabajando) return
    setTrabajando(true)
    setError('')
    try {
      await pedirCuenta('POST', { accion: 'eliminar_cuenta', confirmo: 'ELIMINAR' }, sesion.token)
      onBorrada()
    } catch (e) {
      setError(e.message)
      setTrabajando(false)
    }
  }
  return (
    <div className="cd-eliminar-cuenta" role="region" aria-label="Eliminar mi cuenta">
      <strong>¿Eliminar tu cuenta?</strong>
      <p>
        Se borran tu cuenta, tus datos, tus puntos y tus cupones sin usar, y lo que recibimos si entraste con Google o
        Facebook. No se puede deshacer. Los pedidos que ya hiciste los guardamos solo lo que pide la ley.
      </p>
      <label>
        <span>
          Escribí <b>ELIMINAR</b> para confirmar
        </span>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" autoCapitalize="characters" />
      </label>
      {error ? <p className="cd-eliminar-cuenta-error">{error}</p> : null}
      <div className="cd-eliminar-cuenta-botones">
        <button type="button" className="cd-boton-borrar" onClick={() => { setAbierto(false); setTexto(''); setError('') }} disabled={trabajando}>
          Cancelar
        </button>
        <button type="button" className="cd-eliminar-cuenta-si" onClick={borrar} disabled={!confirmado || trabajando}>
          {trabajando ? 'Eliminando…' : 'Eliminar mi cuenta'}
        </button>
      </div>
    </div>
  )
}

export default function CaptaDeliveryApp() {
  const { cargando, error, locales, ciudades: ciudadesConLocales, recargar } = useVitrina()
  // Con los comercios ya en pantalla se saca la entrada de capta.ar (pedi.html).
  useEffect(() => {
    if (!cargando) vitrinaLista()
  }, [cargando])
  // Lo que salta solo (el popup de registro) cuenta su espera desde que se ve la pagina.
  const [entradaLista, setEntradaLista] = useState(() => !entradaVisible())
  // Pixel de Meta (solo en capta.ar) y entrada directa a la ruleta: el anuncio manda a capta.ar/?ruleta=1.
  useEffect(() => { iniciarPixelMeta() }, [])
  const [vinoPorLaRuleta] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('ruleta') === '1' } catch { return false }
  })
  useEffect(() => {
    if (entradaLista) return undefined
    const listo = () => setEntradaLista(true)
    window.addEventListener('capta-entrada-lista', listo)
    return () => window.removeEventListener('capta-entrada-lista', listo)
  }, [entradaLista])
  const mandados = useMandados()
  // La app todavia no se lanzo: se puede mirar, pero no pedir.
  const sinPedidos = useAppSinPedidos(true)
  const [ciudadElegida, setCiudadElegida] = useState(() => leerPreferencia(CLAVE_CIUDAD, ''))
  const [busqueda, setBusqueda] = useState('')
  const [tipoDeResultado, setTipoDeResultado] = useState('productos')
  const [soloAbiertos, setSoloAbiertos] = useState(false)
  const [favoritos, setFavoritos] = useState(() => {
    const guardados = leerPreferencia(CLAVE_FAVORITOS, [])
    return Array.isArray(guardados) ? guardados : []
  })
  const [productosGuardados, setProductosGuardados] = useState(() => todosLosFavoritos(almacenDelNavegador()))
  // Al volver de un menu con "atras", el navegador puede mostrar la pagina como estaba.
  useEffect(() => {
    const releer = () => setProductosGuardados(todosLosFavoritos(almacenDelNavegador()))
    window.addEventListener('pageshow', releer)
    return () => window.removeEventListener('pageshow', releer)
  }, [])
  const quitarProductosGuardados = (ids) => {
    quitarFavoritos(almacenDelNavegador(), ids)
    const fuera = new Set(ids.map((id) => String(id).toLowerCase()))
    setProductosGuardados((previos) => previos.filter((id) => !fuera.has(id)))
  }
  // inicio · todos ("Ver todos") · grupo (un cuadrado) · pedidos · guardados · perfil
  // La barra de abajo de un menu manda aca con ?vista=pedidos|guardados|perfil.
  const [vista, setVista] = useState(() => {
    try {
      const pedida = new URLSearchParams(window.location.search).get('vista')
      return ['pedidos', 'guardados', 'perfil'].includes(pedida) ? pedida : 'inicio'
    } catch {
      return 'inicio'
    }
  })
  const [grupoElegido, setGrupoElegido] = useState(null)
  const [subcategoria, setSubcategoria] = useState('todos')
  const [hoja, setHoja] = useState(() => {
    try {
      // La barra de abajo de un menu manda aca con ?hoja=puntos.
      const params = new URLSearchParams(window.location.search)
      if (params.get('registro') === '1') return 'registro'
      return params.get('hoja') === 'puntos' ? 'puntos' : null
    } catch {
      return null
    }
  }) // ciudad · categorias · puntos · datos · mandado
  useTrafico(hoja === 'puntos' ? 'puntos' : hoja === 'registro' ? 'registro' : hoja === 'mandado' ? 'mandado' : hoja === 'locales-beneficio' ? 'beneficios' : ['pedidos','guardados','perfil'].includes(vista) ? vista : busqueda.trim().length > 1 ? 'busqueda' : ['todos','grupo'].includes(vista) ? 'negocios' : 'inicio')
  const [dondeDelMandado, setDondeDelMandado] = useState('')
  // Los ultimos pedidos de este telefono, para "Volver a pedir" y "Pedidos".
  const [ultimosPedidos] = useState(() => leerUltimosPedidos(almacenDelNavegador()))
  // Los productos de TODOS los locales que coinciden con lo que escribe
  // (/api/delivery/buscar). Se pide 300 ms despues de que deja de escribir.
  const [encontrados, setEncontrados] = useState({ q: '', ciudad: '', productos: [] })

  // La cuenta (entrar con el celular y un codigo por WhatsApp). null = sin entrar.
  const [sesion, setSesion] = useState(leerSesion)
  // Los cupones del admin (Admin > Delivery > Cupones) y lo que se le regalo a
  // una cuenta nueva.
  const [cupones, setCupones] = useState({ ofertas: [], billetera: [] })
  const [bienvenida, setBienvenida] = useState(() => tomarBienvenida())
  // La invitacion por la que llego (capta.ar/?invitacion=CODIGO): lo que ofrece, mientras no
  // tenga cuenta; y lo que le toco al crearla.
  const [invitacionLink] = useState(() => capturarInvitacion())
  const [ofertaDeInvitacion, setOfertaDeInvitacion] = useState(null)
  const [regalo, setRegalo] = useState(() => tomarRegalo())
  useEffect(() => {
    if (!invitacionLink || sesion?.token) return undefined
    let vivo = true
    pedirCuenta('POST', { accion: 'invitacion', codigo: invitacionLink })
      .then((datos) => {
        if (vivo) setOfertaDeInvitacion(datos?.ok ? datos : null)
      })
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [invitacionLink, sesion?.token])
  // El popup "creá tu cuenta y girá la ruleta" (InvitacionRegistro.jsx), para quien entra sin cuenta.
  // vidrieraRuleta: lo que se puede ganar; null mientras se pregunta (no se invita antes de saberlo).
  const [vidrieraRuleta, setVidrieraRuleta] = useState(null)
  const [invitarRegistro, setInvitarRegistro] = useState(false)
  const [giroSinCuenta, setGiroSinCuenta] = useState(() => leerGiroSinCuenta(almacenDelNavegador()))
  const [errorCanjeRuleta, setErrorCanjeRuleta] = useState('')
  const [reintentoCanjeRuleta, setReintentoCanjeRuleta] = useState(0)
  const canjeRuletaEnCurso = useRef(null)
  const invitoYa = useRef(false)
  // Si vuelve de "Continuar con Google/Facebook" ya esta entrando: no se lo invita encima.
  const [volvioDeUnaRed] = useState(() => Boolean(leerVueltaDeRed(window.location.hash)))
  const beneficiosDeSesionHabilitados = cuentaPuedeUsarBeneficios(sesion?.cliente)
  useEffect(() => {
    if (sesion?.token && beneficiosDeSesionHabilitados) return undefined
    let vivo = true
    pedirCuenta('POST', { accion: 'ruleta_publica' })
      .then((datos) => {
        if (vivo) setVidrieraRuleta(datos?.activa ? datos : { activa: false })
      })
      .catch(() => {
        if (vivo) setVidrieraRuleta({ activa: false })
      })
    return () => {
      vivo = false
    }
  }, [sesion?.token, beneficiosDeSesionHabilitados])
  // Salta solo una vez por visita, en el inicio, sin otra cosa abierta, y no si llego por una
  // invitacion (esa ya tiene su propio cartel). Despues de "Ahora no" espera unos dias.
  const puedeAbrirInvitacion =
    entradaLista && !sesion?.token && !volvioDeUnaRed && vista === 'inicio' && !hoja && !regalo && !invitacionLink && !ofertaDeInvitacion && vidrieraRuleta !== null
  useEffect(() => {
    if (!puedeAbrirInvitacion || invitoYa.current) return undefined
    // Llego desde el anuncio de la ruleta: se abre ya, aunque antes haya tocado "Ahora no".
    if (vinoPorLaRuleta && vidrieraRuleta?.activa) {
      const ya = setTimeout(() => {
        invitoYa.current = true
        setInvitarRegistro(true)
      }, 300)
      return () => clearTimeout(ya)
    }
    if (!puedeInvitar(leerCierreInvitacion(almacenDelNavegador()))) {
      invitoYa.current = true
      return undefined
    }
    const t = setTimeout(() => {
      invitoYa.current = true
      setInvitarRegistro(true)
    }, ESPERA_MS)
    return () => clearTimeout(t)
  }, [puedeAbrirInvitacion, vinoPorLaRuleta, vidrieraRuleta?.activa])
  const cerrarInvitacion = useCallback(() => {
    guardarCierreInvitacion(almacenDelNavegador())
    setInvitarRegistro(false)
  }, [])
  const [beneficioElegido, setBeneficioElegido] = useState(leerBeneficioElegido)
  const [localesDelBeneficio, setLocalesDelBeneficio] = useState([])
  const elegirBeneficio = (cupon) => {
    if (!sesion?.token || !cuentaPuedeUsarBeneficios(sesion.cliente)) {
      guardarBeneficioElegido(cupon.codigo)
      setBeneficioElegido(cupon.codigo)
      setHoja(sesion?.token ? 'verificar-beneficios' : 'registro')
      return
    }
    const destinos = cupon.locales || []
    const elegido = destinos.length ? cupon.codigo : beneficioElegido === cupon.codigo ? '' : cupon.codigo
    setBeneficioElegido(elegido)
    guardarBeneficioElegido(elegido)
    if (destinos.length) {
      if (sinPedidos && !pausaDeLaApp()) {
        setHoja('lanzamiento')
      } else if (destinos.length === 1) {
        window.location.assign(`/${encodeURIComponent(destinos[0].slug)}?vitrina=1`)
      } else {
        setLocalesDelBeneficio(destinos)
        setHoja('locales-beneficio')
      }
      return
    }
    setAvisoCupon(elegido ? 'Beneficio elegido. Lo vamos a aplicar cuando tu pedido cumpla las condiciones.' : 'Beneficio quitado.')
  }
  const [avisoCupon, setAvisoCupon] = useState('')
  // Sube cuando gana algo en la ruleta: hay que volver a pedir sus cupones.
  const [vueltaRuleta, setVueltaRuleta] = useState(0)
  useEffect(() => {
    if (!giroSinCuenta?.vale || !sesion?.token || (sesion.cliente?.telefonoVerificado === false && sesion.cliente?.beneficiosHabilitados !== true)) return undefined
    let vivo = true
    // StrictMode y los renders de la cuenta comparten el mismo intento: no se canjea dos veces.
    const clave = `${sesion.token}:${giroSinCuenta.vale}:${reintentoCanjeRuleta}`
    if (canjeRuletaEnCurso.current?.clave !== clave) {
      canjeRuletaEnCurso.current = {
        clave,
        promesa: pedirCuenta('POST', { accion: 'canjear_vale', valeRuleta: giroSinCuenta.vale }, sesion.token),
      }
    }
    canjeRuletaEnCurso.current.promesa.then((datos) => {
      if (!vivo) return
      if (!datos?.ok) throw new Error(datos?.motivo || 'No pudimos guardar tu premio. Probá de nuevo.')
      borrarGiroSinCuenta(almacenDelNavegador())
      setGiroSinCuenta(null)
      setErrorCanjeRuleta('')
      setVueltaRuleta((v) => v + 1)
      setAvisoCupon('¡Tu premio ya está guardado en tu cuenta!')
    }).catch((error) => {
      if (vivo) setErrorCanjeRuleta(error.message)
    })
    return () => { vivo = false }
  }, [giroSinCuenta?.vale, sesion?.token, sesion?.cliente?.telefonoVerificado, sesion?.cliente?.beneficiosHabilitados, reintentoCanjeRuleta])
  useEffect(() => {
    if (!avisoCupon) return undefined
    const t = setTimeout(() => setAvisoCupon(''), 3200)
    return () => clearTimeout(t)
  }, [avisoCupon])
  useEffect(() => {
    let vivo = true
    fetch('/api/delivery/cupones', {
      headers: sesion?.token ? { Authorization: `Bearer ${sesion.token}` } : {},
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((datos) => {
        if (vivo && datos) setCupones({ ofertas: datos.ofertas || [], billetera: datos.billetera || [] })
      })
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [sesion?.token, vueltaRuleta])
  useEffect(() => {
    // Una cuenta que se acaba de abrir (desde el perfil): se muestra el regalo.
    if (!sesion?.token) return undefined
    const t = setTimeout(() => {
      const lista = tomarBienvenida()
      if (lista.length) setBienvenida(lista)
      const premio = tomarRegalo()
      if (premio) setRegalo(premio)
    }, 0)
    return () => clearTimeout(t)
  }, [sesion?.token])
  // Sus pedidos de todos los locales; null mientras se cargan.
  const [pedidosCuenta, setPedidosCuenta] = useState(null)
  const [pedidosDispositivo, setPedidosDispositivo] = useState(resumenesDePedidosGuardados)

  // Con la cuenta abierta se traen sus datos y pedidos. Si la sesion vencio
  // (o la cerro en otro lado), se sale sola.
  const token = sesion?.token || null
  const verPedidos = vista === 'inicio' || vista === 'pedidos'
  useEffect(() => {
    if (!token) return undefined
    let vivo = true
    const detener = actualizarPedidos(async () => {
      try {
        const datos = await pedirCuenta('GET', null, token)
        if (!vivo) return
        setPedidosCuenta(cerrarPedidosVencidos(datos?.pedidos))
        if (datos?.cliente) setSesion((s) => (s?.token === token ? { ...s, cliente: datos.cliente } : s))
        if (datos?.cliente && leerSesion()?.token === token && JSON.stringify(leerSesion()?.cliente) !== JSON.stringify(datos.cliente)) guardarSesion({ token, cliente: datos.cliente })
      } catch (e) {
        if (!vivo) return
        if (e.status === 401) {
          borrarSesion()
          setSesion(null)
          setPedidosCuenta(null)
        } else {
          setPedidosCuenta((anteriores) => anteriores ?? [])
        }
      }
    }, { repetir: verPedidos })
    return () => {
      vivo = false
      detener()
    }
  }, [token, verPedidos])

  useEffect(() => {
    if (!verPedidos) return undefined
    let vivo = true
    const detener = actualizarPedidos(async () => {
      try {
        const pedidos = await consultarPedidosGuardados()
        if (vivo) setPedidosDispositivo(pedidos)
      } catch {
        // Un fallo temporal no cambia el último estado confirmado.
      }
    })
    return () => {
      vivo = false
      detener()
    }
  }, [verPedidos])

  const pedidoActivo = unirPedidosDeCuentaYDispositivo(pedidosCuenta, pedidosDispositivo).find((p) => !p.terminado && p.seguimiento)

  // Entro desde el popup de registro o volviendo de Google/Facebook. Una cuenta nueva ve la ruleta.
  const entroConCuenta = (nueva, esNueva) => {
    if (esNueva) eventoMeta('CompleteRegistration', { content_name: 'cuenta' }, `reg-${nueva?.cliente?.telefono || nueva?.cliente?.id || ''}`)
    setInvitarRegistro(Boolean(nueva?.token && !cuentaPuedeUsarBeneficios(nueva.cliente)))
    setPedidosCuenta(null)
    setSesion(nueva)
    if (!esNueva) setAvisoCupon('¡Hola de nuevo! Ya entraste a tu cuenta.')
  }

  // Despues de borrar la cuenta: como cerrar sesion, sin avisarle nada mas al servidor.
  const cuentaBorrada = () => {
    borrarSesion()
    // Tambien lo guardado en este celular (nombre, telefono, direccion).
    olvidarDatos(almacenDelNavegador())
    setSesion(null)
    setPedidosCuenta(null)
    setAvisoCupon('Listo: borramos tu cuenta y tus datos.')
  }

  const salir = () => {
    // En la app: el celular deja de recibir los avisos de esta cuenta.
    if (token) void pedirCuenta('POST', { accion: 'salir', dispositivo: tokenDeAvisos() || undefined }, token).catch(() => {})
    borrarSesion()
    setSesion(null)
    setPedidosCuenta(null)
  }

  // Las ciudades para elegir: las que tienen locales y, al final, las que por
  // ahora solo tienen mandados.
  const ciudades = useMemo(() => {
    const soloMandados = mandados
      .filter((m) => !ciudadesConLocales.some((c) => ciudadPareja(c.nombre) === ciudadPareja(m.ciudad)))
      .map((m) => ({ nombre: m.ciudad, locales: 0 }))
    return [...ciudadesConLocales, ...soloMandados].filter((c) => !CIUDADES_OCULTAS.has(ciudadPareja(c.nombre)))
  }, [ciudadesConLocales, mandados])

  // La ciudad que se esta mirando: la que eligio la vez pasada, si todavia
  // tiene locales, y si no la que mas tiene. Se calcula en vez de corregirse
  // con un efecto, asi la primera pantalla ya sale bien.
  const ciudad = useMemo(() => {
    if (!ciudades.length) return ''
    const guardada = ciudades.find((c) => ciudadPareja(c.nombre) === ciudadPareja(ciudadElegida))
    return guardada ? guardada.nombre : ciudades[0].nombre
  }, [ciudades, ciudadElegida])

  const elegirCiudad = (nombre) => {
    setCiudadElegida(nombre)
    guardarPreferencia(CLAVE_CIUDAD, nombre)
    setHoja(null)
  }

  const alternarFavorito = (slug) => {
    setFavoritos((previos) => {
      const siguientes = previos.includes(slug)
        ? previos.filter((x) => x !== slug)
        : [...previos, slug]
      guardarPreferencia(CLAVE_FAVORITOS, siguientes)
      return siguientes
    })
  }

  // Los mandados de la ciudad que se esta mirando, si Capta los hace ahi.
  const mandadoDeLaCiudad = useMemo(
    () => mandados.find((m) => ciudadPareja(m.ciudad) === ciudadPareja(ciudad)) ?? null,
    [mandados, ciudad],
  )
  const [mandadoEnCurso] = useState(() => leerEnCurso(null))

  const deLaCiudad = useMemo(() => {
    if (!ciudad) return locales
    return locales.filter((local) => ciudadPareja(local.ciudad) === ciudadPareja(ciudad))
  }, [locales, ciudad])

  const consulta = busqueda.trim()
  useEffect(() => {
    if (consulta.length < 2) return undefined
    let vivo = true
    const espera = window.setTimeout(() => {
      fetch(`/api/delivery/buscar?q=${encodeURIComponent(consulta)}&ciudad=${encodeURIComponent(ciudad || '')}`)
        .then((r) => (r.ok ? r.json() : { productos: [] }))
        .then((datos) => {
          if (vivo) setEncontrados({ q: consulta, ciudad, productos: Array.isArray(datos?.productos) ? datos.productos : [] })
        })
        .catch(() => {
          if (vivo) setEncontrados({ q: consulta, ciudad, productos: [] })
        })
    }, 300)
    return () => {
      vivo = false
      window.clearTimeout(espera)
    }
  }, [consulta, ciudad])
  // Las categorias que coinciden con lo buscado ("helado" -> Heladerias): un
  // acceso directo arriba de los resultados. Solo las que tienen locales en la
  // ciudad, o las que se pueden pedir con un mandado.
  const categoriasDeLaBusqueda = useMemo(() => {
    const palabras = palabrasDeLaBusqueda(consulta)
    if (!palabras.length) return []
    return CATEGORIAS.map((c) => {
      const grupo = GRUPOS.find((g) => g.categorias.includes(c.id))
      const cuantos = deLaCiudad.filter((l) => l.categoria === c.id && (!soloAbiertos || l.abierto)).length
      const porNombre = palabras.every((p) => normalizarTexto(`${c.label} ${c.singular}`).includes(p))
      return { ...c, grupo, cuantos, coincide: porNombre || coincideConElRubro(c.id, palabras) }
    }).filter((c) => c.coincide && c.grupo && (c.cuantos > 0 || (!soloAbiertos && c.grupo.mandado && mandadoDeLaCiudad)))
  }, [consulta, deLaCiudad, mandadoDeLaCiudad, soloAbiertos])

  // Lo que se muestra es solo lo de la busqueda actual (no la anterior).
  const buscandoProductos = consulta.length >= 2 && (encontrados.q !== consulta || encontrados.ciudad !== ciudad)
  const productosDeLaBusqueda = consulta.length >= 2 && !buscandoProductos
    ? encontrados.productos.filter((p) => !soloAbiertos || p.local.abierto)
    : []


  // Los comercios de la ciudad: primero lo que se puede pedir ya, despues lo
  // que se puede programar, al final lo cerrado.
  const cercaDeTi = useMemo(
    () =>
      [...deLaCiudad].sort(
        (a, b) =>
          Number(b.abierto) - Number(a.abierto) ||
          Number(b.programable) - Number(a.programable) ||
          a.nombre.localeCompare(b.nombre),
      ),
    [deLaCiudad],
  )
  const hayLocalesAbiertos = cercaDeTi.some((local) => local.abierto)

  const grupo = GRUPOS.find((g) => g.id === grupoElegido) ?? null
  const delGrupo = useMemo(
    () => (grupo ? cercaDeTi.filter((l) => grupo.categorias.includes(l.categoria)) : []),
    [grupo, cercaDeTi],
  )
  // Las sub-categorias del cuadrado que tienen algun local ("Comida" ->
  // Pizzerias, Hamburgueserias...). Con una sola no hace falta elegir.
  const subcategorias = useMemo(
    () => CATEGORIAS.filter((c) => delGrupo.some((l) => l.categoria === c.id)),
    [delGrupo],
  )
  const sub = subcategorias.some((c) => c.id === subcategoria) ? subcategoria : 'todos'

  // Lo que muestra una pantalla de lista.
  const enLista = useMemo(() => {
    let base = cercaDeTi
    if (vista === 'guardados') base = locales.filter((l) => favoritos.includes(l.slug))
    if (vista === 'grupo') base = delGrupo.filter((l) => sub === 'todos' || l.categoria === sub)
    return base.filter((local) => localCoincideCon(local, busqueda) && (!consulta || !soloAbiertos || local.abierto))
  }, [vista, cercaDeTi, locales, favoritos, delGrupo, sub, busqueda, consulta, soloAbiertos])

  // Volver a pedir: solo locales que siguen en la vitrina y son de esta ciudad.
  const paraRepetir = useMemo(
    () =>
      ultimosPedidos
        .map((pedido) => ({ pedido, local: deLaCiudad.find((l) => l.slug === pedido.slug) }))
        .filter((x) => x.local)
        .slice(0, 4),
    [ultimosPedidos, deLaCiudad],
  )

  // Promos de hoy: primero las que se pueden pedir ya.
  const conPromo = useMemo(
    () =>
      deLaCiudad
        .filter((l) => l.promo)
        .sort((a, b) => Number(b.abierto) - Number(a.abierto) || Number(b.programable) - Number(a.programable)),
    [deLaCiudad],
  )

  const irA = (siguiente) => {
    // Con "Mis puntos" abierta, tocar otro boton de la barra la cierra.
    setHoja((actual) => (actual === 'puntos' ? null : actual))
    setVista(siguiente)
    setBusqueda('')
    setTipoDeResultado('productos')
    setSoloAbiertos(false)
    if (siguiente !== 'grupo') setGrupoElegido(null)
    subirAlInicio(true)
  }

  const abrirGrupo = (id) => {
    setGrupoElegido(id)
    setSubcategoria('todos')
    setHoja(null)
    setVista('grupo')
    setBusqueda('')
    subirAlInicio(false)
  }

  const pedirMandado = (donde = '') => {
    setDondeDelMandado(donde)
    setHoja('mandado')
  }

  const esInicio = vista === 'inicio' && !consulta
  const { sliders: slidersInicio, agendaOferta, ofertaProgramada } = useSlidersDelInicio(ciudad, esInicio && !cargando)
  const esBusqueda = vista === 'inicio' && Boolean(consulta)
  const esLista = ['todos', 'grupo', 'guardados'].includes(vista) || esBusqueda
  const tituloLista =
    vista === 'guardados'
      ? 'Guardados'
      : vista === 'grupo' && grupo
        ? grupo.label
        : busqueda
          ? `“${busqueda.trim()}”`
          : ciudad
            ? `Todos en ${ciudad}`
            : 'Todos los locales'

  return (
    <div className="cd-app" onClickCapture={(evento) => {
      if (!sinPedidos || pausaDeLaApp()) return
      const enlace = evento.target.closest?.('a[href]')
      if (!enlace) return
      const destino = new URL(enlace.href, window.location.href)
      if (destino.searchParams.get('vitrina') !== '1') return
      evento.preventDefault()
      evento.stopPropagation()
      setHoja('lanzamiento')
    }}>
      <header className="cd-cabecera">
        <a className="cd-marca" href="/pedi" aria-label="Capta Delivery">
          <img className="cd-marca-logo" src="/capta/marca/mascota-v2.webp" alt="" width="56" height="56" />
          <span>
            <strong>Capta</strong>
            <em>Delivery</em>
          </span>
        </a>

        {ciudades.length ? (
          <button type="button" className="cd-ciudad" onClick={() => setHoja('ciudad')}>
            <Icono nombre="location_on" relleno />
            <span>
              <strong>
                {ciudad || 'Elegí tu ciudad'}
                <Icono nombre="expand_more" />
              </strong>
              <small>Tu ciudad, más cerca</small>
            </span>
          </button>
        ) : null}
      </header>

      {vista !== 'pedidos' && vista !== 'perfil' ? (
        <div className="cd-accesos">
          <div className="cd-buscador">
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.8" fill="none" stroke="currentColor" strokeWidth="2.2" />
              <path d="m15.6 15.6 4.9 4.9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              value={busqueda}
              onChange={(evento) => setBusqueda(evento.target.value)}
              placeholder={textoVitrina('buscador')}
              aria-label="Buscar productos o comercios"
            />
            {busqueda ? (
              <button type="button" onClick={() => setBusqueda('')} aria-label="Borrar la búsqueda">
                <Icono nombre="close" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <main className="cd-contenido">
        {giroSinCuenta?.vale && sesion?.token && cuentaPuedeUsarBeneficios(sesion.cliente) ? (
          <div className="cd-aviso" role={errorCanjeRuleta ? 'alert' : 'status'}>
            <p>{errorCanjeRuleta || 'Estamos guardando el premio de tu ruleta en tu cuenta…'}</p>
            {errorCanjeRuleta ? <button type="button" onClick={() => setReintentoCanjeRuleta((v) => v + 1)}>Reintentar guardar mi premio</button> : null}
          </div>
        ) : null}
        {error ? (
          <div className="cd-aviso">
            <p>{error}</p>
            <button type="button" onClick={() => void recargar()}>
              Reintentar
            </button>
          </div>
        ) : null}

        {esInicio ? (
          <>
            {pedidoActivo ? <TarjetaPedidoActivo pedido={pedidoActivo} /> : null}
            {/* Sin la configuracion todavia no se sabe que banners van: nada de banners de fabrica que despues cambian. */}
            {!seccionVitrina('banners') ? null : cargando ? (
              <section className="cd-carrusel-hero" aria-hidden="true">
                <div className="cd-carrusel-pista cd-carrusel-esperando">
                  <div className="cd-slide" />
                </div>
              </section>
            ) : (
              <Carrusel key={`carrusel-${ciudad}`} ciudad={ciudad} promos={conPromo} locales={deLaCiudad} />
            )}


            {seccionVitrina('beneficios') ? <BeneficiosParaVos cupones={cupones} locales={locales} elegido={beneficioElegido} onElegir={elegirBeneficio} /> : null}

            {seccionVitrina('categorias') ? <Categorias onElegir={abrirGrupo} onVerTodas={() => setHoja('categorias')} /> : null}

            {!cargando ? <Supermercado slider={slidersInicio.find(s => s.id === 'supermercado')} locales={deLaCiudad} /> : null}

            {!cargando ? <InicioDinamico key={`inicio-dinamico-${ciudad}`} ciudad={ciudad} sliders={slidersInicio} agendaOferta={agendaOferta} ofertaProgramada={ofertaProgramada} /> : null}

            {!cargando ? <SlidersDelInicio sliders={slidersInicio.filter(s => s.id !== 'supermercado')} /> : null}

            <section className="cd-seccion cd-locales-inicio" aria-label="Comercios">
              <div className="cd-seccion-cabeza">
                <h2>{hayLocalesAbiertos ? 'Abiertos ahora' : `Comercios en ${ciudad || 'tu ciudad'}`}</h2>
                {cercaDeTi.length ? (
                  <button type="button" className="cd-enlace-seccion" onClick={() => irA('todos')}>Ver todos <Icono nombre="arrow_forward" /></button>
                ) : null}
              </div>
              {cargando ? (
                <div className="cd-grilla-cerca" aria-busy="true">
                  {[0, 1].map((i) => (
                    <div key={i} className="cd-cerca cd-esqueleto" aria-hidden="true">
                      <div className="cd-cerca-foto" />
                      <div className="cd-cerca-cuerpo"><span /><span /></div>
                    </div>
                  ))}
                </div>
              ) : cercaDeTi.length ? (
                <ListaDeLocales locales={cercaDeTi} favoritos={favoritos} onFavorito={alternarFavorito} />
              ) : !error ? (
                <p className="cd-hoja-texto">Por ahora no hay comercios en {ciudad || 'esta ciudad'}.</p>
              ) : null}
            </section>

            {ofertaDeInvitacion && !sesion?.token ? (
              <div className="cd-bienvenida cd-invitacion" role="status">
                <strong>{ofertaDeInvitacion.mensaje || 'Te invitaron a Capta Delivery'}</strong>
                <span>
                  {ofertaDeInvitacion.aleatorio
                    ? 'Creá tu cuenta y descubrí tu premio sorpresa.'
                    : `Creá tu cuenta y llevate: ${ofertaDeInvitacion.beneficios.join(' · ')}.`}
                </span>
                <button type="button" className="cd-invitacion-boton" onClick={() => irA('perfil')}>
                  Crear mi cuenta
                </button>
              </div>
            ) : null}

            {(!sesion?.token || !cuentaPuedeUsarBeneficios(sesion.cliente)) && !ofertaDeInvitacion && (giroSinCuenta || (vidrieraRuleta?.activa && vidrieraRuleta.gajos?.length > 1)) ? (
              <button type="button" className="cd-giro-regalo" onClick={() => setInvitarRegistro(true)}>
                <Rueda gajos={giroSinCuenta?.gajos || vidrieraRuleta.gajos} tranquila />
                <span className="cd-giro-regalo-textos">
                  <strong>{giroSinCuenta?.premio ? 'Tu premio te está esperando' : 'Registrate y girá la ruleta'}</strong>
                  <small>{vidrieraRuleta?.beneficiosSinVerificacion ? 'Registrate con tu celular, girá y usá tu premio.' : giroSinCuenta?.premio ? 'Verificá tu número para usarlo.' : 'Jugá al registrarte. Verificá tu número después para usar el premio.'}</small>
                </span>
                <span className="cd-giro-regalo-flecha">
                  <Icono nombre="arrow_forward" />
                </span>
              </button>
            ) : null}

            {bienvenida.length ? (
              <div className="cd-bienvenida" role="status">
                <strong>¡Bienvenido a Capta!</strong>
                <span>Te regalamos: {bienvenida.map((b) => `${b.texto} (${b.codigo})`).join(' · ')}. Los usás al pedir.</span>
                <button type="button" onClick={() => setBienvenida([])} aria-label="Cerrar">×</button>
              </div>
            ) : null}

            {!cargando && seccionVitrina('repetir') && paraRepetir.length ? <VolverAPedir pedidos={paraRepetir} /> : null}

            {!cargando && seccionVitrina('promosHoy') && conPromo.length ? <PromosDeHoy locales={conPromo} /> : null}
          </>
        ) : null}

        {esLista ? (
          <section className="cd-pagina">
            <div className="cd-pagina-cabeza">
              <button type="button" className="cd-volver" onClick={() => irA('inicio')} aria-label="Volver al inicio">
                <Icono nombre="arrow_back" />
              </button>
              <h1 className="cd-pagina-titulo">{tituloLista}</h1>
              {/* En una busqueda cada seccion (productos, locales) lleva su numero. */}
              {!busqueda && enLista.length && vista !== 'guardados' ? <span className="cd-cuenta">{enLista.length}</span> : null}
            </div>

            {vista === 'grupo' && subcategorias.length > 1 ? (
              <div className="cd-categorias" role="tablist" aria-label="Tipo">
                {[{ id: 'todos', label: 'Todos' }, ...subcategorias].map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={sub === c.id}
                    className={sub === c.id ? 'cd-chip cd-chip-activo' : 'cd-chip'}
                    onClick={() => setSubcategoria(c.id)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            ) : null}

            {esBusqueda ? (
              <div className="cd-filtros-busqueda">
                <div role="group" aria-label="Tipo de resultado">
                  {['productos', 'comercios'].map((tipo) => (
                    <button key={tipo} type="button" className={tipoDeResultado === tipo ? 'cd-chip cd-chip-activo' : 'cd-chip'}
                      aria-pressed={tipoDeResultado === tipo} onClick={() => setTipoDeResultado(tipo)}>
                      {tipo === 'productos' ? 'Productos' : 'Comercios'}
                    </button>
                  ))}
                </div>
                <label><input type="checkbox" checked={soloAbiertos} onChange={(e) => setSoloAbiertos(e.target.checked)} /> Abiertos ahora</label>
              </div>
            ) : null}

            {esBusqueda && tipoDeResultado === 'comercios' && categoriasDeLaBusqueda.length ? (
              <div className="cd-cats-encontradas" aria-label="Categorías">
                {categoriasDeLaBusqueda.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="cd-cat-encontrada"
                    onClick={() => {
                      abrirGrupo(c.grupo.id)
                      if (c.grupo.categorias.length > 1) setSubcategoria(c.id)
                    }}
                  >
                    <img src={imagenDeGrupo(c.grupo)} alt="" style={{ background: c.grupo.fondo }} />
                    <span>
                      <strong>{c.label}</strong>
                      <small>{c.cuantos ? `${c.cuantos} local${c.cuantos === 1 ? '' : 'es'}` : 'Con mandados'}</small>
                    </span>
                    <Icono nombre="chevron_right" />
                  </button>
                ))}
              </div>
            ) : null}

            {esBusqueda && tipoDeResultado === 'productos' ? (
              <section className="cd-resultados-productos" aria-label="Productos">
                <div className="cd-seccion-cabeza cd-seccion-suave">
                  <h2>Productos</h2>
                  {!buscandoProductos ? <span className="cd-cuenta">{productosDeLaBusqueda.length}</span> : null}
                </div>
                {buscandoProductos && !productosDeLaBusqueda.length ? (
                  <p className="cd-hoja-texto">Buscando en todos los locales…</p>
                ) : productosDeLaBusqueda.length ? (
                  <div className="cd-lista-productos">
                    {productosDeLaBusqueda.map((p) => (
                      <ProductoEncontrado key={`${p.local.slug}-${p.id}`} p={p} />
                    ))}
                  </div>
                ) : consulta.length >= 2 ? (
                  <p className="cd-hoja-texto">No encontramos productos{soloAbiertos ? ' en comercios abiertos' : ''} para «{consulta}».</p>
                ) : <p className="cd-hoja-texto">Escribí al menos dos letras para buscar productos.</p>}
              </section>
            ) : null}

            {vista === 'guardados' ? <ProductosGuardados ids={productosGuardados} onQuitar={quitarProductosGuardados} /> : null}
            {vista === 'guardados' && productosGuardados.length && enLista.length ? (
              <div className="cd-seccion-cabeza cd-seccion-suave"><h2>Comercios</h2></div>
            ) : null}

            {cargando || (esBusqueda && tipoDeResultado === 'productos') ? null : enLista.length ? (
              <ListaDeLocales locales={enLista} favoritos={favoritos} onFavorito={alternarFavorito} />
            ) : (esBusqueda && categoriasDeLaBusqueda.length) || (vista === 'guardados' && productosGuardados.length) ? null : (
              <div className="cd-vacio">
                {vista === 'grupo' && grupo ? (
                  <img className="cd-vacio-icono" src={imagenDeGrupo(grupo)} alt="" style={{ background: grupo.fondo }} />
                ) : (
                  <img className="cd-vacio-logo" src="/capta/marca/logo-redondo.webp" alt="" width="64" height="64" />
                )}
                <p>
                  {vista === 'guardados'
                    ? 'Todavía no guardaste nada. Tocá el corazón de un comercio o de un producto.'
                    : busqueda
                      ? `No encontramos nada con "${busqueda}".`
                      : grupo
                        ? `Todavía no hay locales de ${grupo.label.toLowerCase()} en ${ciudad || 'tu ciudad'} con Capta.`
                        : 'Por ahora no hay locales en esta ciudad.'}
                </p>
                {vista === 'grupo' && grupo?.mandado && mandadoDeLaCiudad ? (
                  <button type="button" className="cd-boton-chico" onClick={() => pedirMandado(grupo.mandado)}>
                    Te lo compramos con un mandado
                  </button>
                ) : null}
                {vista !== 'todos' ? (
                  <button type="button" className="cd-boton-chico" onClick={() => irA('todos')}>Explorar comercios</button>
                ) : null}
              </div>
            )}
          </section>
        ) : null}

        {vista === 'pedidos' ? (
          <MisPedidos
            locales={locales}
            ultimos={ultimosPedidos}
            mandadoEnCurso={mandadoEnCurso}
            sesion={sesion}
            pedidosCuenta={pedidosCuenta}
            pedidosDispositivo={pedidosDispositivo}
            onEntro={(nueva) => {
              setPedidosCuenta(null)
              setSesion(nueva)
            }}
            onIrAlInicio={() => irA('inicio')}
          />
        ) : null}

        {vista === 'perfil' ? (
          <Perfil
            ciudad={ciudad}
            sesion={sesion}
            onSesion={(nueva) => {
              if (nueva?.token !== token) setPedidosCuenta(null)
              setSesion(nueva)
            }}
            onSalir={salir}
            onVerificar={() => setHoja('verificar-beneficios')}
            onCuentaBorrada={cuentaBorrada}
            onPuntos={() => setHoja('puntos')}
            onDatos={() => setHoja('datos')}
            onCiudad={() => setHoja('ciudad')}
            onMandado={mandadoDeLaCiudad ? () => pedirMandado('') : null}
          />
        ) : null}

        <p className="cd-pie">
          <a href="/terminos">Términos</a> · <a href="/privacidad">Privacidad</a> · <a href="/eliminar-datos">Eliminar mis datos</a>
        </p>
      </main>

      <VisorSeguimiento />

      {/* La ruleta de bienvenida: despues del regalo de la invitacion, si lo hay. */}
      {!giroSinCuenta && cuentaPuedeUsarBeneficios(sesion?.cliente) ? <RuletaCapta token={sesion?.token} activa={!regalo} onGano={() => setVueltaRuleta((v) => v + 1)} /> : null}

      {/* Para quien entra sin cuenta: al crearla se cierra y aparece la ruleta de arriba para girar. */}
      {invitarRegistro && (!sesion?.token || !cuentaPuedeUsarBeneficios(sesion.cliente)) ? (
        <InvitacionRegistro vidriera={vidrieraRuleta} giroPendiente={giroSinCuenta} onGiro={setGiroSinCuenta} onAhoraNo={cerrarInvitacion} onEntro={entroConCuenta} sesionPendiente={sesion?.cliente?.telefonoVerificado === false ? sesion : null} />
      ) : null}

      {/* La vuelta de "Continuar con Google / Facebook". */}
      <VueltaDeRedes onListo={entroConCuenta} onAviso={setAvisoCupon} />

      <RegaloInvitacion
        regalo={regalo}
        onCerrar={() => setRegalo(null)}
        onUsar={() => {
          setRegalo(null)
          irA('inicio')
        }}
      />

      {avisoCupon ? (
        <div className="cd-toast-cupon" role="status">
          {avisoCupon}
        </div>
      ) : null}

      <BarraInferior vista={vista} guardados={favoritos.length + productosGuardados.length} onVista={irA} onPuntos={() => setHoja('puntos')} puntosAbierto={hoja === 'puntos'} />

      {hoja === 'ciudad' ? (
        <Hoja titulo="Elegí tu ciudad" onCerrar={() => setHoja(null)}>
          <ul className="cd-lista-ciudades">
            {ciudades.map((c) => (
              <li key={c.nombre}>
                <button
                  type="button"
                  className={ciudadPareja(c.nombre) === ciudadPareja(ciudad) ? 'cd-ciudad-elegida' : ''}
                  onClick={() => elegirCiudad(c.nombre)}
                >
                  <span>{c.nombre}</span>
                  <small>{c.locales ? `${c.locales} comercio${c.locales === 1 ? '' : 's'}` : 'Mandados'}</small>
                </button>
              </li>
            ))}
            {CIUDADES_PROXIMAMENTE.filter((n) => !ciudades.some((c) => ciudadPareja(c.nombre) === ciudadPareja(n))).map((nombre) => (
              <li key={nombre}>
                <button type="button" className="cd-ciudad-proxima" disabled>
                  <span>{nombre}</span>
                  <small>Próximamente</small>
                </button>
              </li>
            ))}
          </ul>
        </Hoja>
      ) : null}

      {hoja === 'categorias' ? (
        <Hoja titulo={textoVitrina('categorias')} onCerrar={() => setHoja(null)}>
          <ul className="cd-lista-categorias">
            {gruposVisibles().map((g) => {
              const cuantos = deLaCiudad.filter((l) => g.categorias.includes(l.categoria)).length
              return (
                <li key={g.id}>
                  <button type="button" onClick={() => abrirGrupo(g.id)}>
                    <img src={imagenDeGrupo(g)} alt="" style={{ background: g.fondo }} />
                    <span>{g.label}</span>
                    <small>{cuantos ? `${cuantos} local${cuantos === 1 ? '' : 'es'}` : g.mandado && mandadoDeLaCiudad ? 'Con mandados' : 'Próximamente'}</small>
                  </button>
                </li>
              )
            })}
          </ul>
        </Hoja>
      ) : null}

      {hoja === 'lanzamiento' ? (
        <Hoja titulo={pausaDeLaApp()?.titulo ?? "Pedidos desde el viernes 11"} onCerrar={() => setHoja(null)}>
          <p className="cd-hoja-texto">{mensajeAppCerrada()}</p>
          <button type="button" className="cd-boton-chico" onClick={() => setHoja('registro')}>Registrarme</button>
        </Hoja>
      ) : null}

      {hoja === 'locales-beneficio' ? (
        <Hoja titulo="Elegí dónde usar tu beneficio" onCerrar={() => setHoja(null)}>
          <p className="cd-hoja-texto">Tu beneficio ya está elegido. Elegí un comercio para ver su menú.</p>
          <div className="cd-lista-beneficio-locales">
            {localesDelBeneficio.map((local) => (
              <a key={local.slug} className="cd-boton-chico" href={`/${encodeURIComponent(local.slug)}?vitrina=1`}>{local.nombre}</a>
            ))}
          </div>
        </Hoja>
      ) : null}

      {hoja === 'verificar-beneficios' ? (
        <Hoja titulo="Activá tus beneficios" onCerrar={() => setHoja(null)}>
          <Ingresar titulo="Continuá con tu celular" celularInicial={sesion?.cliente?.telefono || ''} sesionParaVerificar={sesion?.token} onListo={(nueva, esNueva) => {
            setHoja(null)
            entroConCuenta(nueva, esNueva)
            setAvisoCupon('¡Listo! Ya podés usar tus beneficios.')
          }} />
        </Hoja>
      ) : null}

      {hoja === 'registro' ? (
        <Hoja titulo="Registrate en Capta" onCerrar={() => setHoja(null)}>
          <Ingresar titulo="Creá tu cuenta" onListo={(nueva, esNueva) => {
            setHoja(null)
            entroConCuenta(nueva, esNueva)
          }} />
        </Hoja>
      ) : null}

      {hoja === 'mandado' && mandadoDeLaCiudad ? (
        <Hoja titulo="Pedí un mandado" onCerrar={() => setHoja(null)}>
          {sinPedidos ? (
            <p className="cd-hoja-texto">{mensajeAppCerrada()}</p>
          ) : (
            <FormularioMandado key={dondeDelMandado} mandado={mandadoDeLaCiudad} dondeInicial={dondeDelMandado} />
          )}
        </Hoja>
      ) : null}

      {hoja === 'puntos' ? <MisPuntosHoja onCerrar={() => setHoja(null)} /> : null}

      {hoja === 'datos' ? <MisDatos onCerrar={() => setHoja(null)} /> : null}
    </div>
  )
}
