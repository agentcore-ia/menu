import { cuentaPuedeUsarBeneficios } from '../shared/beneficiosCuenta.js'
import { useTrafico } from './useTrafico.js'
import { MENSAJE_BENEFICIOS_NO_ACUMULABLES, validarBeneficiosDelPedido } from '../shared/beneficiosPedido.js'
import { MENSAJE_LANZAMIENTO_NO_ACUMULABLE } from '../shared/slidersCapta.js'
import { cuentaMenuCompartido, enlaceMenuCapta } from '../shared/menuCompartido.js'
import { subdominioDeLocal } from '../shared/subdominioLocal.js'
import { CUENTA_POR_DOMINIO, normalizeAccountAlias } from '../shared/aliasCuenta.js'
import { atribucionDelPedido, registrarPaso } from './embudo.js'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import './capta-unificado.css'
import { cambiarCantidad, gruposConCantidades } from '../shared/opcionesCantidad.js'
import { getBusinessOpenStatus } from '../shared/businessHours.js'
import {
  configuracionDeHeladeria,
  promoSePuedePedir,
  saboresAgrupados,
  selloDeTamano,
  topeDeSabores,
} from '../shared/heladeria.js'
import { textosDelMenu } from '../shared/rubros.js'
import { celularDelPedidoValido, celularValido, MENSAJE_CELULAR_DE_MESA, MENSAJE_CELULAR_INVALIDO, normalizarCelular } from '../shared/celular.js'
import { canjeConRegalos, porQueNoEntraTodo } from '../shared/puntosCapta.js'
import { vinoDeLaVitrina } from './vitrinaDelCliente.js'
import { menuParaLaApp } from '../shared/captaSoloApp.js'
import { useAppSinPedidos } from './estadoDeLaApp.js'
import { esDominioDeLaApp, mensajeAppCerrada, tituloAppCerrada } from '../shared/appCapta.js'
import { pausaGeneral } from '../shared/cierreGeneral.js'
import { seguirToques, volarAlCarrito } from './animacionCarrito.js'
import BarraCapta from './BarraCapta.jsx'
import BabsonPremioBanner from './BabsonPremioBanner.jsx'
import { turnosParaProgramar } from '../shared/pedidoProgramado.js'
import { guardarUltimoPedido, rearmarCarrito, ultimoPedidoDe } from '../shared/volverAPedir.js'
import { guardarBeneficioElegido, leerBeneficioElegido, leerSesion, refrescarSesionGuardada, borrarSesion } from './sesionCapta.js'
import { avisarDelPedido, enLaApp } from './avisosApp.js'
import { normalizarCodigoLocal } from '../shared/codigoDescuento.js'
import { abrirSeguimientoDelPedido, guardarSeguimientoDePago, guardarSeguimientoPedido } from './pedidoActivo.js'
import { VerificarCelular } from './VerificarCelular.jsx'
import { RuletaCapta } from './RuletaCapta.jsx'
import {
  almacenDelNavegador,
  coordenadasGuardadas,
  guardarDatos,
  hayDatosGuardados,
  leerDatos,
  olvidarDatos,
  prellenarFormulario,
} from '../shared/datosDelCliente.js'

import PagoTarjeta from './PagoTarjeta.jsx'
import UbicacionEnMapa from './UbicacionEnMapa.jsx'
import QRLanding from './QRLanding.jsx'
import { MozoFlotante } from './LlamarMozo.jsx'
import { coloresDeMesa, useLlamadoDeMesa } from './llamadoDeMesa.js'
import { nombreDeMesa, opcionesMesaQr } from '../shared/mesaQr.js'
import QRBill from './QRBill.jsx'
import QRFeedback from './QRFeedback.jsx'
import { PaginaNoEncontrada } from './PaginaNoEncontrada.jsx'
import { CargandoCapta } from './CargandoCapta.jsx'
import { eventoMeta, iniciarPixelMeta } from './pixelMeta.js'

/**
 * El nombre de un producto con un corte posible despues de cada coma: "DOBLE CARNE,DOBLE CHEDDAR,TOMATE"
 * sin espacios es una sola palabra larguisima y rompia el diseño. Solo para mostrar (el pedido lleva el nombre tal cual).
 */
function conCortes(nombre) {
  return typeof nombre === 'string' ? nombre.replace(/,(?=\S)/g, ',\u200B') : nombre
}

const emptyCategories = []

const defaultPresentation = {
  template: 'editorial',
  layout: 'editorial',
  branding: {
    wordmark: 'capta',
    subtitle: 'DIGITAL MENU',
  },
  theme: {
    id: 'ivory-olive',
    background: '#f4efe6',
    surface: '#fffdfa',
    surfaceAlt: '#f8f4ec',
    text: '#1b1b18',
    muted: 'rgba(27, 27, 24, 0.72)',
    primary: '#445d39',
    primaryText: '#fffdf8',
    accent: '#4f6546',
    border: 'rgba(96, 91, 74, 0.12)',
    shadow: 'rgba(45, 38, 24, 0.08)',
    displayFont: 'Cormorant Garamond',
    bodyFont: 'Manrope',
  },
  hero: {
    image: '/dishes/hero-clean-cut.png',
    video: '',
    title: 'Buen sabor,',
    accent: 'buen momento',
    description: 'Descubre nuestra seleccion de platos hechos para ti.',
  },
  cards: {
    style: 'editorial-list',
  },
  preview: {
    productMedia: 'image-with-video-chip',
    autoplayVideos: false,
    mutedVideos: true,
  },
}


/**
 * El nombre de una salsa dentro de su grupo: el titulo ya dice "Salsas", asi que
 * "Salsa de dulce de leche" se muestra como "Dulce de leche". En el carrito y la
 * comanda sigue el nombre completo.
 */
function nombreCortoDeSalsa(nombre) {
  const corto = String(nombre ?? '').trim().replace(/^salsa\s+(?:de\s+la\s+|de\s+los\s+|de\s+las\s+|del\s+|de\s+)?/i, '')
  return corto ? corto.charAt(0).toUpperCase() + corto.slice(1) : String(nombre ?? '')
}

/** Una salsa de helado: va arriba del helado, no se vende como producto. */
function esSalsaDeHelado(item) {
  return /^salsa/i.test(String(item?.name ?? '').trim())
}

/** El precio de un adicional, o nada si es sin costo: no se muestra "$0". */
function precioDeAdicional(precio) {
  return toNumericPrice(precio) > 0 ? precio : ''
}

/** Un adicional sin costo ("$0") se lee mejor como "Sin costo". */
function textoDePrecio(precio) {
  const numero = Number(String(precio ?? '').replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.'))
  return String(precio ?? '').trim() !== '' && numero === 0 ? 'Sin costo' : precio
}

function getOrderingClosedMessage(orderingStatus) {
  const baseMessage =
    orderingStatus?.message ||
    'El local esta cerrado ahora. Podes ver el menu, pero los pedidos se habilitan en horario de atencion.'
  const nextOpenText = orderingStatus?.nextOpenText ? ` ${orderingStatus.nextOpenText}.` : ''

  return `${baseMessage}${nextOpenText}`
}

function IconMenu() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  )
}

function IconExternalLink() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M14 5h5v5" />
      <path d="M19 5l-9 9" />
      <path d="M19 14v4.5H5.5V5H10" />
    </svg>
  )
}

function IconInstagram() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="5" width="14" height="14" rx="4" />
      <circle cx="12" cy="12" r="3.2" />
      <path d="M16.7 7.4h.01" />
    </svg>
  )
}

function IconFacebook() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M14.5 8.2h2V5.3c-.6-.1-1.4-.2-2.4-.2-2.4 0-4 1.5-4 4.2v2.1H7.5v3.2h2.6V20h3.3v-5.4h2.5l.4-3.2h-2.9V9.6c0-.9.3-1.4 1.1-1.4z" />
    </svg>
  )
}

function IconTiktok() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M14 5v9.2a4 4 0 1 1-3.2-3.9" />
      <path d="M14 5c.7 2.4 2.3 3.9 5 4.1" />
    </svg>
  )
}

function IconWhatsapp() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5.3 19l1-3.1A7.5 7.5 0 1 1 9 18.3z" />
      <path d="M9.2 8.9c.3 3 2.1 4.8 5.4 5.7l1.2-1.4" />
    </svg>
  )
}

function KikaHeroOverlay() {
  return (
    <div className="kika-hero-overlay" aria-label="Kika Cafe. Tu nuevo lugar favorito.">
      <div className="kika-hero-copy">
        <h1>
          <span>Tu nuevo</span>
          <span>lugar favorito</span>
        </h1>
        <p className="kika-hero-script" aria-label="Café, pastelería y buenos momentos">
          <span className="kika-handwrite-line kika-handwrite-line-one">Café, pastelería</span>
          <span className="kika-handwrite-line kika-handwrite-line-two">y buenos momentos</span>
        </p>
      </div>
    </div>
  )
}

function IconWebsite() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <path d="M4 12h16" />
      <path d="M12 4c2 2.2 3 4.8 3 8s-1 5.8-3 8c-2-2.2-3-4.8-3-8s1-5.8 3-8z" />
    </svg>
  )
}

// Van rellenos, no de contorno como el resto: son sellos chicos dentro de una
// pastilla y a ese tamaño el trazo se empasta.
function IconEstrella() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="icono-relleno">
      <path d="M12 3.2l2.6 5.3 5.8.85-4.2 4.1 1 5.75L12 16.5l-5.2 2.7 1-5.75-4.2-4.1 5.8-.85z" />
    </svg>
  )
}

function IconCucurucho() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="icono-relleno">
      <path d="M12 2.6a4.6 4.6 0 0 0-4.5 5.5h9A4.6 4.6 0 0 0 12 2.6z" />
      <path d="M7.9 9.9h8.2L12.7 21a.8.8 0 0 1-1.4 0z" />
    </svg>
  )
}

function IconCart() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 5h2l1.5 9h10.8l1.7-6.5H7.2" />
      <circle cx="10" cy="18.5" r="1.35" />
      <circle cx="17.2" cy="18.5" r="1.35" />
    </svg>
  )
}

function IconBack() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M15 6l-6 6 6 6" />
    </svg>
  )
}

function IconHeart() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 20s-6.7-4.3-8.7-8C1.5 8.9 3.1 5.5 6.9 5.5c2 0 3.3 1 4.1 2.2.8-1.2 2.1-2.2 4.1-2.2 3.8 0 5.4 3.4 3.6 6.5C18.7 15.7 12 20 12 20z" />
    </svg>
  )
}

function IconPlus() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function IconMinus() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h14" />
    </svg>
  )
}

function IconLeafMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 20V9" />
      <path d="M12 13c-3.2 0-5.8-2.5-5.8-5.7 3.4 0 5.8 2.2 5.8 5.7z" />
      <path d="M12 13c3.2 0 5.8-2.5 5.8-5.7-3.4 0-5.8 2.2-5.8 5.7z" />
      <path d="M12 9.5C9.6 9.5 7.7 7.6 7.7 5.2c2.4 0 4.3 1.8 4.3 4.3z" />
    </svg>
  )
}

function IconServe() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4.5 13.5h15" />
      <path d="M6.5 13.5a5.5 5.5 0 0 1 11 0" />
      <path d="M3.5 17.5h17" />
    </svg>
  )
}

function IconPizza() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4c3.5 0 6.5.8 8.3 1.9L12 20 3.7 5.9C5.5 4.8 8.5 4 12 4z" />
      <circle cx="10" cy="10" r="1" />
      <circle cx="14" cy="12" r="1" />
      <circle cx="12" cy="15" r="1" />
    </svg>
  )
}

function IconDessert() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 10h14" />
      <path d="M7.5 10a4.5 4.5 0 0 1 9 0" />
      <path d="M6 10l1.5 7h9L18 10" />
    </svg>
  )
}

function IconDrink() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 5h10l-1 13H8L7 5z" />
      <path d="M10 5V3h4" />
      <path d="M15 8l3-3" />
    </svg>
  )
}

// Iconos de la panaderia. Trazo fino y redondeado, como los de la referencia.
function IconPanHogaza() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 13.5c0-3.6 3.8-6.5 8.5-6.5s8.5 2.9 8.5 6.5c0 2.2-1.4 3.5-3.4 3.5H6.9c-2 0-3.4-1.3-3.4-3.5Z" />
      <path d="M8.5 9.5 7 16M12 9.2 11 16M15.5 9.5 15 16" />
    </svg>
  )
}

function IconMedialuna() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 15.5c2.6 2.4 6.6 3 10 1.4 3.1-1.5 5-4.6 5-7.9-1.6 2.2-3.9 3.3-6 3-2.6-.4-3.9-2.4-6.4-2.6C5.1 9.3 4 10.6 4 12v3.5Z" />
      <path d="M4 15.5h15" />
    </svg>
  )
}

function IconTorta() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 19h16v-5.2c0-1.2-1-2.2-2.2-2.2H6.2C5 11.6 4 12.6 4 13.8V19Z" />
      <path d="M4 15.2c1.3 1 2.6 1 4 0s2.6-1 4 0 2.6 1 4 0 2.6-1 4 0" />
      <path d="M12 8.6V6.4M12 4.2v.4" />
    </svg>
  )
}

function IconGalletita() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <circle cx="9.5" cy="10" r="1" fill="currentColor" stroke="none" />
      <circle cx="14" cy="9.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="12.5" cy="14" r="1" fill="currentColor" stroke="none" />
      <circle cx="9" cy="14.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

function IconTaza() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 9h12v5.5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9Z" />
      <path d="M16.5 10.5h1.6a2.4 2.4 0 0 1 0 4.8h-1.6" />
      <path d="M8 5.5c0 .8-.8 1-.8 1.8M11.5 5c0 .8-.8 1-.8 1.8" />
    </svg>
  )
}

function IconEspiga() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21V9" />
      <path d="M12 9c0-2 1.2-3.6 3-4.4.5 2.2-.6 4-3 4.4ZM12 9c0-2-1.2-3.6-3-4.4-.5 2.2.6 4 3 4.4Z" />
      <path d="M12 14c0-1.8 1.1-3.2 2.7-4 .4 2-.6 3.6-2.7 4ZM12 14c0-1.8-1.1-3.2-2.7-4-.4 2 .6 3.6 2.7 4Z" />
    </svg>
  )
}

function IconCorazonPan() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 19.5s-6.8-4.1-6.8-8.6a3.6 3.6 0 0 1 6.8-1.7 3.6 3.6 0 0 1 6.8 1.7c0 4.5-6.8 8.6-6.8 8.6Z" />
    </svg>
  )
}

function IconPinPanaderia() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s6.5-5.4 6.5-10a6.5 6.5 0 1 0-13 0c0 4.6 6.5 10 6.5 10Z" />
      <circle cx="12" cy="11" r="2.4" />
    </svg>
  )
}

function IconGrilla() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <circle cx="8.5" cy="8.5" r="2.4" />
      <circle cx="15.5" cy="8.5" r="2.4" />
      <circle cx="8.5" cy="15.5" r="2.4" />
      <circle cx="15.5" cy="15.5" r="2.4" />
    </svg>
  )
}

/**
 * Que icono le toca a cada categoria de la panaderia.
 *
 * Por palabra y no por posicion: el local puede renombrar o reordenar sus
 * categorias, y el icono tiene que seguir teniendo sentido.
 */
function iconoDeCategoriaPanaderia(label) {
  const t = String(label || '').toLowerCase()
  if (/factura|medialuna|croissant|churro/.test(t)) return IconMedialuna
  if (/torta|pastel|dulce|postre|budin/.test(t)) return IconTorta
  if (/galletit|cookie|alfajor/.test(t)) return IconGalletita
  if (/bebida|cafe|café|jugo|agua/.test(t)) return IconTaza
  if (/salado|sandwich|empanada|tarta|pizza/.test(t)) return IconGalletita
  return IconPanHogaza
}

function IconShare() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="18" cy="5.5" r="2.1" />
      <circle cx="6" cy="12" r="2.1" />
      <circle cx="18" cy="18.5" r="2.1" />
      <path d="M7.8 11l8-4.1" />
      <path d="M7.8 13l8 4.1" />
    </svg>
  )
}

function IconDrumstick() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M13.8 5.3c2.3 0 4.1 1.7 4.1 4 0 1.5-.7 2.6-1.8 3.5l-3.5 2.9a4.4 4.4 0 0 1-2.8 1H8.9" />
      <path d="M8.9 16.7a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8z" />
      <path d="M6.1 14.5a1.8 1.8 0 0 1 2.5 2.5" />
      <path d="M10.8 18.4a1.8 1.8 0 0 1-2.5 2.5" />
      <path d="M11.3 7.6c.8-1.5 2-2.3 2.5-2.3" />
    </svg>
  )
}

function HostIconFlame() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21c-3.9 0-6.6-2.6-6.6-6.3 0-2.5 1.4-4.2 2.9-5.8 1.2-1.4 2.2-2.8 2.2-4.8 2.9 1.5 4.6 3.8 4.6 6.6.8-.6 1.4-1.4 1.7-2.5 1.6 1.4 2.6 3.5 2.6 5.8 0 4.3-3 7-7.4 7z" />
      <path d="M12.2 18.3c-1.5 0-2.5-1-2.5-2.3 0-.9.5-1.6 1.1-2.3.5-.6.9-1.2 1-2 1.4.9 2.3 2.1 2.3 3.7 0 1.8-.9 2.9-1.9 2.9z" />
    </svg>
  )
}

function HostIconDrumstick() {
  return (
    <svg className="host-drumstick-icon" viewBox="0 0 28.458 28.458" aria-hidden="true">
      <path d="M13.271,20.469c-1.59,0-2.98-0.394-3.934-1.348l0,0C5.797,15.58,9.967,6.017,13.403,2.58c3.439-3.44,9.036-3.439,12.476,0c3.439,3.439,3.439,9.036,0,12.476C23.368,17.567,17.585,20.469,13.271,20.469z M10.044,18.414c2.972,2.97,11.967-0.906,15.127-4.065c3.049-3.05,3.049-8.012,0-11.062c-3.049-3.049-8.011-3.05-11.062,0C10.951,6.448,7.075,15.444,10.044,18.414L10.044,18.414z" />
      <path d="M6.454,28.457c-0.845,0-1.689-0.321-2.333-0.965c-0.593-0.594-0.927-1.372-0.956-2.199c-0.827-0.029-1.606-0.362-2.2-0.956C0.343,23.714,0,22.886,0,22.004c0-0.881,0.343-1.709,0.966-2.332c1.218-1.217,3.323-1.251,4.578-0.085l2.831-2.831c0.195-0.195,0.512-0.195,0.707,0s0.195,0.512,0,0.707l-3.209,3.21c-0.103,0.102-0.245,0.156-0.388,0.146c-0.145-0.01-0.277-0.082-0.364-0.197c-0.086-0.114-0.134-0.182-0.194-0.241c-0.87-0.871-2.382-0.87-3.252-0.001C1.239,20.814,1,21.391,1,22.005c0,0.613,0.239,1.19,0.673,1.625c0.511,0.511,1.225,0.744,1.949,0.641c0.155-0.021,0.313,0.03,0.424,0.142c0.111,0.111,0.164,0.268,0.142,0.424c-0.103,0.729,0.13,1.438,0.641,1.949c0.896,0.896,2.355,0.896,3.251,0c0.896-0.896,0.896-2.354,0-3.251c-0.06-0.06-0.126-0.107-0.191-0.156c-0.116-0.088-0.213-0.239-0.223-0.384s0.018-0.305,0.121-0.407l3.209-3.21c0.195-0.195,0.512-0.195,0.707,0s0.195,0.512,0,0.707l-2.831,2.831c1.201,1.292,1.172,3.32-0.085,4.577C8.144,28.135,7.299,28.457,6.454,28.457z" />
      <path d="M24.989,10.531c-0.081,0-0.163-0.02-0.239-0.062c-0.242-0.131-0.331-0.433-0.201-0.675c0.032-0.063,0.699-1.382-0.283-3.16c-0.133-0.241-0.045-0.546,0.196-0.679c0.242-0.136,0.546-0.046,0.68,0.196c1.259,2.282,0.327,4.044,0.286,4.118C25.338,10.437,25.167,10.531,24.989,10.531z" />
    </svg>
  )
}

function HostIconBurger() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5.2 11.2c.7-2.8 3-4.3 6.8-4.3s6.1 1.5 6.8 4.3H5.2z" />
      <path d="M5.5 14.2h13" />
      <path d="M6.7 17.3h10.6" />
      <path d="M8.1 11.2c1.2.7 2.4.7 3.6 0 1.3.7 2.6.7 3.9 0" />
    </svg>
  )
}

function HostIconFries() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 9.2l1.1 10h7.8L17 9.2" />
      <path d="M6.3 9.2h11.4" />
      <path d="M8.1 8.4L7.5 4.9M10.9 8.4V4.3M13.7 8.4l.7-3.5M16.4 8.4l1.2-3" />
    </svg>
  )
}

function HostIconDrink() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8.1 5.2h7.8l-.9 12.5H9L8.1 5.2z" />
      <path d="M10.4 5.2V3.8h3.7" />
      <path d="M15 8l2.6-2.6" />
    </svg>
  )
}

function HostIconPlusCircle() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="7.3" />
      <path d="M12 8.5v7M8.5 12h7" />
    </svg>
  )
}

function HostIconCloche() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5.2 13.4h13.6" />
      <path d="M6.9 13.4a5.1 5.1 0 0 1 10.2 0" />
      <path d="M4.3 17.1h15.4" />
      <path d="M12 8.1v-.7" />
    </svg>
  )
}

function IconBurger() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 11c.8-3.1 3.2-4.8 7-4.8s6.2 1.7 7 4.8H5z" />
      <path d="M5.2 14.5h13.6" />
      <path d="M6 17.5h12" />
      <path d="M7.2 11.2c1.4.8 2.7.8 4.1 0 1.5.8 3 .8 4.5 0" />
    </svg>
  )
}

function IconHome() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4.5 11.5L12 5l7.5 6.5" />
      <path d="M7 10.5V20h10v-9.5" />
    </svg>
  )
}

function IconFlame() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21c-3.8 0-6.4-2.5-6.4-6.2 0-2.6 1.6-4.4 3.1-6.1 1.1-1.3 2-2.6 2-4.3 2.6 1.4 4.3 3.5 4.3 6.2 1-.6 1.7-1.6 1.9-2.9 1.6 1.4 2.5 3.4 2.5 5.7 0 4.5-3.2 7.6-7.4 7.6z" />
      <path d="M12.1 18.5c-1.5 0-2.5-1-2.5-2.5 0-1 .6-1.8 1.3-2.5.5-.6.9-1.1.9-1.8 1.4.8 2.4 2.1 2.4 3.6 0 1.9-.9 3.2-2.1 3.2z" />
    </svg>
  )
}

function IconFries() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 9l1.2 11h7.6L17 9" />
      <path d="M6 9h12" />
      <path d="M8 8l-.6-4M11 8V3M14 8l.8-4M17 8l1.4-3.5" />
    </svg>
  )
}

// Un pancho: el pan en diagonal con la salchicha adentro. Sin la mostaza no se
// distingue de una pastilla, asi que el zigzag no es adorno.
function IconPancho() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <g transform="rotate(-38 12 12)">
        <rect x="2.4" y="8.6" width="19.2" height="6.8" rx="3.4" />
        <rect x="5.2" y="10.3" width="13.6" height="3.4" rx="1.7" />
        <path d="M7.6 12.6l1.5-1.2 1.5 1.2 1.5-1.2 1.5 1.2 1.5-1.2" />
      </g>
    </svg>
  )
}

// El menu de los chicos: un osito. Es lo que se lee de un toque en el tamano
// de la barra, mas que un plato chico.
function IconKids() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="6.9" cy="7.8" r="2.4" />
      <circle cx="17.1" cy="7.8" r="2.4" />
      <circle cx="12" cy="13.2" r="5.8" />
      <path d="M10.1 12.2h.01M13.9 12.2h.01" />
      <path d="M10.2 15.1a2.7 2.7 0 0 0 3.6 0" />
    </svg>
  )
}

// Tapeo, picada o tabla: la tabla con su mango y algo arriba para compartir.
function IconTapeo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2.8 14.4h14.4a2.5 2.5 0 0 1 0 5H2.8z" />
      <path d="M19.7 16.9h1.5" />
      <circle cx="6.6" cy="10.6" r="1.9" />
      <path d="M12.2 12.5l2.3-4.2 2.3 4.2z" />
    </svg>
  )
}

function IconSearch() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="10.8" cy="10.8" r="5.9" />
      <path d="M15.3 15.3L20 20" />
    </svg>
  )
}

function IconTicket() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 8.5V6h16v2.5a2.5 2.5 0 0 0 0 5V16H4v-2.5a2.5 2.5 0 0 0 0-5z" />
      <path d="M9 9h.01M15 15h.01M15 9l-6 6" />
    </svg>
  )
}

function IconAward() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="8.5" r="5" />
      <path d="M9.3 13.1L7.8 21l4.2-2.4 4.2 2.4-1.5-7.9" />
      <path d="M10.2 8.5l1.2 1.2 2.4-2.5" />
    </svg>
  )
}

function IconKikaCup() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M9 13.5h11.8l-1.1 10.1H10.3L9 13.5z" />
      <path d="M20.7 15.4h2.1c1.6 0 2.8 1.1 2.8 2.6s-1.2 2.6-2.8 2.6h-2.2" />
      <path d="M12 13.4c-.9-1.1-.4-2 .4-2.8M15.4 13.4c-.9-1.1-.4-2 .4-2.8M18.8 13.4c-.9-1.1-.4-2 .4-2.8" />
      <path d="M8.2 24.8h12.7" />
    </svg>
  )
}

function IconKikaCake() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M7.8 16.3h16.4l-1.7 8H9.5l-1.7-8z" />
      <path d="M10.1 16.1c1.1-3.3 3-5 5.9-5s4.8 1.7 5.9 5" />
      <path d="M16 8.2v3" />
      <path d="M15.1 8.6c.8-2.1 2.3-2.3 3.3-1.3-1 .5-2.1.8-3.3 1.3z" />
      <path d="M8.4 20h15.1" />
    </svg>
  )
}

function IconAlmendraCookie() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M24.6 15.8c.6 5.1-3.1 9.5-8.2 9.9-5.3.4-9.8-3.5-10.2-8.7-.4-5.1 3.3-9.6 8.3-10.1.4 2.5 2.5 4.3 5.1 4.2.6 2.4 2.5 4.1 5 4.7z" />
      <path d="M13 13.2h.01M17.5 17.1h.01M12.2 20.2h.01M20.3 21.1h.01M9.8 16.6h.01" />
      <path d="M18.8 6.8c.5 1.3 1.8 2.2 3.4 2.1M22.7 10.4c.3 1.2 1.3 2 2.6 2.1" />
    </svg>
  )
}

function IconAlmendraPastry() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M9.2 15.8h13.6l-1.4 9.4H10.6L9.2 15.8z" />
      <path d="M10.5 15.7c.8-3.3 2.6-5.1 5.5-5.1s4.7 1.8 5.5 5.1" />
      <path d="M12.5 19.5c1.1 1 2.3 1 3.5 0 1.1 1 2.3 1 3.5 0" />
      <path d="M16 7.2v3.4" />
      <path d="M14.7 7.7c.7-1.9 2.2-2.3 3.5-1.2-.9.6-2.1.9-3.5 1.2z" />
    </svg>
  )
}

function IconKikaCroissant() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M8.2 17.7c1.3-5 5-7.9 10.7-7.4 3.6.3 5.4 2.3 5.8 5.2-1.8-.6-4.3-.6-6.6 1.1-2 1.4-2.8 3.6-2.5 6.2-4.4-.2-7.1-2-7.4-5.1z" />
      <path d="M8.3 17.6c-1.3.4-2.7.2-3.2-1.1-.5-1.4.7-2.8 2.4-2.7" />
      <path d="M16 22.8c.1 1.4-1 2.5-2.4 2.2-1.2-.2-1.7-1.2-1.5-2.4" />
      <path d="M13.1 11.8c1.8 1 3.1 2.7 3.7 5" />
    </svg>
  )
}

function IconKikaLeaf() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M8.2 22.8c9.8-.3 14.7-6.2 16.4-15.6-8.9 1.2-14.3 5.2-16.4 15.6z" />
      <path d="M8.2 22.8c3.2-4.6 7.4-8 12.8-10.1" />
      <path d="M11.6 18.3c-2.6-.2-4.8-1.2-6.3-3.6" />
    </svg>
  )
}

function IconKikaSandwich() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M7.5 14.4h17.8c.2-4.1-3.4-6.8-9-6.8-5.8 0-9.4 2.7-8.8 6.8z" />
      <path d="M6.5 17.3h19" />
      <path d="M8.2 20.7h16" />
      <path d="M10.3 17.4c1.2 1.1 2.4 1.1 3.7 0 1.2 1.1 2.6 1.1 3.8 0 1.2 1.1 2.5 1.1 3.7 0" />
    </svg>
  )
}

function IconKikaSalad() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M7.8 16.3h16.4l-1.5 7.5H9.3l-1.5-7.5z" />
      <path d="M10 15.8c-.5-3 1.4-5.2 4.4-5.2.9-2 3.8-2.2 5 .1 2.7.2 4.2 2.1 3.5 5.1" />
      <path d="M12.5 12.7l3.2 3.1M18.3 12.7l-3.2 3.1" />
    </svg>
  )
}

function IconKikaBook() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 5.5h6.3c1 0 1.7.4 2.2 1.1.5-.7 1.2-1.1 2.2-1.1H21v14h-5.7c-1.1 0-1.9.3-2.3 1-.4-.7-1.2-1-2.3-1H5z" />
      <path d="M13 6.6v13.9" />
    </svg>
  )
}

function IconKikaBag() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6.5 9h13l-1 11h-11z" />
      <path d="M9.5 9V7a3 3 0 0 1 6 0v2" />
    </svg>
  )
}

function IconKikaPin() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21s6-5.4 6-11a6 6 0 1 0-12 0c0 5.6 6 11 6 11z" />
      <circle cx="12" cy="10" r="2.2" />
    </svg>
  )
}

function IconKikaUsers() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="9" cy="8" r="3" />
      <path d="M3.8 19c.7-3.2 2.5-4.8 5.2-4.8s4.5 1.6 5.2 4.8" />
      <path d="M15.5 11.2a2.6 2.6 0 1 0-.2-5.2" />
      <path d="M15.7 14.5c2.4.3 3.8 1.8 4.5 4.5" />
    </svg>
  )
}

function IconAlmendraMark() {
  return (
    <svg viewBox="0 0 48 64" aria-hidden="true">
      <path d="M24 4C11.8 15.8 5.7 27.1 5.7 38c0 12.5 8.2 20 18.3 22 10.1-2 18.3-9.5 18.3-22C42.3 27.1 36.2 15.8 24 4z" />
      <path d="M24 8v49" />
      <path d="M24 18L12.2 42.5" />
      <path d="M24 18l11.8 24.5" />
      <path d="M24 31L13.6 48.5" />
      <path d="M24 31l10.4 17.5" />
    </svg>
  )
}

function IconAlmendraGift() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M7 13h18v12H7z" />
      <path d="M5.5 9.5h21v5H5.5z" />
      <path d="M16 9.5V25" />
      <path d="M16 9.5c-3.8-.2-6.1-1.2-6.1-3 0-1.4 1.1-2.3 2.5-2.3 2 0 3.1 2.1 3.6 5.3z" />
      <path d="M16 9.5c3.8-.2 6.1-1.2 6.1-3 0-1.4-1.1-2.3-2.5-2.3-2 0-3.1 2.1-3.6 5.3z" />
    </svg>
  )
}

function IconKikaHazelnut() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M8.2 17.1c1.5-5.4 5.6-8.6 10.1-8 4 .5 6.4 3.4 6 7.1-.4 4.4-4.1 7.5-9.1 7.8-4.6.2-7.9-2.4-7-6.9z" />
      <path d="M14.2 9.6c.8-2.5 2.4-3.9 4.7-4.4 0 1.8-.9 3.2-2.8 4.3" />
      <path d="M18.9 16.5c-1.3 1.6-3.2 2.5-5.5 2.7" />
    </svg>
  )
}

function IconKikaCoconut() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M8.4 20.1c.2-5.7 4.1-10.6 10.3-11.5 2.7 4.4 2 10.4-2.1 13.7-2.7 2.2-6.2 1.4-8.2-2.2z" />
      <path d="M10.5 18.9c1.8-2.5 4-4.5 6.8-6" />
      <path d="M19.8 8.7c1.7.9 2.8 2.2 3.2 3.9" />
      <path d="M7.6 20.4c-1.3.1-2.3-.6-2.5-1.8" />
    </svg>
  )
}

function IconKikaCaramel() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M10.1 9.6h11.8v11.8H10.1z" />
      <path d="M10.1 12.4L6.8 10.7v9.6l3.3-1.7" />
      <path d="M21.9 12.4l3.3-1.7v9.6l-3.3-1.7" />
      <path d="M13 13.5h5.9M13 17.2h5.9" />
    </svg>
  )
}

function IconKikaPistachio() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M10.8 20.7c-1.6-3.9-.4-8.3 3.6-12.9 4.6 3 6.9 6.7 6.2 10.5-.6 3.4-3.5 5.6-6.3 5-1.6-.3-2.8-1.2-3.5-2.6z" />
      <path d="M15.4 8.4c-.3 5.5.6 9.5 2.8 12" />
      <path d="M9.1 22.2c3.9.5 7.6.4 11-.5" />
    </svg>
  )
}

function IconKikaVanilla() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M16 7.6l2.4 5.9 6.4.5-4.9 4.1 1.5 6.2-5.4-3.3-5.4 3.3 1.5-6.2L7.2 14l6.4-.5z" />
      <path d="M16 11.4v6.8" />
      <path d="M12.6 15.3l6.8 3.5" />
      <path d="M19.4 15.3l-6.8 3.5" />
    </svg>
  )
}

function IconSpark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4l1.8 4.8L18.6 10l-4.8 1.2L12 16l-1.8-4.8L5.4 10l4.8-1.2z" />
    </svg>
  )
}

function IconPizzaOutline() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4c3.8 0 6.8.8 8.5 2l-8.5 14-8.5-14C5.2 4.8 8.2 4 12 4z" />
      <circle cx="10.1" cy="10.2" r="1" />
      <circle cx="13.9" cy="11.8" r="1" />
      <circle cx="12.1" cy="15.1" r="1" />
    </svg>
  )
}

function IconEmpanada() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path
        className="empanada-shell"
        d="M4.2 18.7c2.7-7.8 8.7-11.8 16-10.2 4.9 1.1 7.8 4.8 7.8 10.2H4.2z"
      />
      <path
        className="empanada-crimp"
        d="M7.9 16.4c.8-1.2 1.6-1.8 2.4-1.8s1.4.7 2.2 1.8c.8-1.2 1.6-1.8 2.4-1.8s1.4.7 2.2 1.8c.8-1.2 1.6-1.8 2.4-1.8s1.4.7 2.2 1.8"
      />
      <path className="empanada-crimp" d="M10.6 20.6c1.7 1.2 3.6 1.8 5.8 1.8 2.1 0 3.9-.6 5.5-1.8" />
    </svg>
  )
}

function IconSteak() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M7.1 17.5c.4-5.5 5.4-9.6 11.2-9.1 4.7.4 7.3 3.4 6.7 7.4-.7 4.7-5.6 8.2-11.2 7.6-4.2-.4-7-2.7-6.7-5.9z" />
      <path d="M14.4 14.9c.3-1.7 2-2.8 3.7-2.5 1.6.3 2.5 1.5 2.2 2.9-.3 1.5-1.9 2.5-3.6 2.2-1.6-.2-2.6-1.3-2.3-2.6z" />
      <path d="M8.4 19.8c3.8.3 7.4-.4 10.9-2.1" />
    </svg>
  )
}

function IconMilanesa() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M6.1 16.8c.7-4.1 5.1-7 10.8-7 5.4 0 9.1 2.6 9 6.4-.1 4.1-4.3 6.7-10.2 6.7-6.1 0-10.3-2.3-9.6-6.1z" />
      <path d="M9.8 15.3c2.1-.9 4.4-1.2 6.9-.9M11.1 19.2c2.8.6 5.8.5 9-.2M20.2 13.1c1.2.5 2.1 1.2 2.8 2.1" />
    </svg>
  )
}

function IconOmelette() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M6.8 17.2c1.5-4.8 5.4-7.5 10.2-7 4.6.5 7.9 3.8 8.2 8.6-4.4 2.8-11.1 3.5-16.2 1.3-1.5-.6-2.2-1.6-2.2-2.9z" />
      <path d="M12.5 16.2c1.1-1.9 3.5-2.4 5.1-1.1 1.4 1.1 1.1 3.1-.6 3.9-1.9.9-4.2-.3-4.5-2.8z" />
    </svg>
  )
}

function IconPasta() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M7.7 15.5h16.6l-1.7 8.1H9.4l-1.7-8.1z" />
      <path d="M9.8 15.1c1.3-2.7 3.4-4.1 6.2-4.1s4.9 1.4 6.2 4.1" />
      <path d="M11.4 12.5c.9.9 1.9.9 2.8 0 .9.9 1.9.9 2.8 0 .9.9 1.9.9 2.8 0" />
      <path d="M12.5 18.2h7M11.6 21h8.8" />
    </svg>
  )
}

function IconSauce() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M12.4 9.2h7.2l1.4 14.3H11L12.4 9.2z" />
      <path d="M13.4 6.6h5.2v2.6h-5.2z" />
      <path d="M12.3 14.2h7.4" />
      <path d="M14.1 18.3c1.1-.9 2.7-.9 3.8 0" />
    </svg>
  )
}

function IconTart() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M6.5 14.8h19l-2.1 8.4H8.6l-2.1-8.4z" />
      <path d="M8.8 14.5c1-3.6 3.4-5.5 7.2-5.5s6.2 1.9 7.2 5.5" />
      <path d="M10.2 18.1c1.1.8 2.2.8 3.3 0 1.1.8 2.2.8 3.3 0 1.1.8 2.2.8 3.3 0" />
    </svg>
  )
}

function IconChefHat() {
  return (
    <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
      <path d="M9.2 14.5c-1.8-.3-3.1-1.8-3.1-3.6 0-2.1 1.7-3.7 3.8-3.7.8 0 1.5.2 2.1.6 1-1.7 2.5-2.6 4.4-2.6 2.4 0 4.2 1.4 5 3.5.5-.2 1.1-.4 1.7-.4 2.1 0 3.8 1.7 3.8 3.8 0 1.8-1.3 3.3-3.1 3.6" />
      <path d="M9.2 14.3h14.6l-1 10.1H10.2L9.2 14.3z" />
      <path d="M12.2 18.1h7.6M12.6 21h6.8" />
    </svg>
  )
}

function IconSideDish() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M7.6 16.3h16.8l-1.8 7H9.4l-1.8-7z" />
      <path d="M10.1 15.9c.3-2.8 2.6-4.7 5.2-4 .8-1.8 3.7-2.2 4.9.1 2.2.2 3.5 1.6 3.3 3.9" />
      <path d="M11.8 19h8.5" />
    </svg>
  )
}

function PizzeriaLogo() {
  return (
    <div className="pizzeria-logo" aria-label="La Buona Pizzeria">
      <span className="pizzeria-logo-oven" aria-hidden="true">
        <span className="pizzeria-logo-bricks" />
        <span className="pizzeria-logo-flame" />
      </span>
      <span className="pizzeria-logo-wordmark">LA BUONA</span>
      <span className="pizzeria-logo-subtitle">PIZZERIA</span>
    </div>
  )
}

function IconPlay() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 6l10 6-10 6z" />
    </svg>
  )
}


function getInitialAccountId() {
  const compartida = cuentaMenuCompartido(window.location.hostname, window.location.pathname)
  if (compartida) return normalizeAccountAlias(compartida)
  const hostname = window.location.hostname.toLowerCase()

  if (CUENTA_POR_DOMINIO[hostname]) return CUENTA_POR_DOMINIO[hostname]

  // <local>.menu.net.ar y <local>.capta.ar (shared/subdominioLocal.js).
  const subdomain = subdominioDeLocal(hostname)
  if (subdomain) {

    // bruder.menu.net.ar es la cuenta bruderpizza. Solo por subdominio: en la base
    // hay otra cuenta con slug "bruder" (un duplicado apagado) y menu.net.ar/bruder
    // no tiene que cambiar de cuenta.
    if (subdomain === 'bruder') return 'bruderpizza'

    if (subdomain && subdomain !== 'www') {
      return normalizeAccountAlias(decodeURIComponent(subdomain))
    }
  }

  const pathAccount = window.location.pathname
    .split('/')
    .filter(Boolean)
    .at(0)

  if (pathAccount && pathAccount !== 'admin') {
    return normalizeAccountAlias(decodeURIComponent(pathAccount))
  }

  const params = new URLSearchParams(window.location.search)
  return normalizeAccountAlias(params.get('account') ?? 'sandras-rose')
}


function getAccountFaviconHref(accountId) {
  const key = slugify(accountId)

  if (key === 'kika' || key.includes('kika')) {
    return '/kika/favicon.svg'
  }

  if (key === 'almendra' || key.includes('almendra')) {
    return '/almendra/logo.png'
  }

  if (key.includes('sabor') && key.includes('pampa')) {
    return '/sabor-a-pampa/logo.png'
  }

  if (key.includes('totto')) {
    return '/lo-de-totto/logo.svg'
  }

  // La carpeta se nombra aparte: el slug de la cuenta puede no coincidir con
  // ella y quedaria apuntando a un archivo que no existe.
  const conIconoPropio = [
    ['babson', '/babson/icono.png'],
    ['troka', '/troka/icono.png'],
    ['panacea', '/panacea/icono.png'],
    ['racing', '/racing/icono.png'],
    ['cian', '/boutique-cian/icono.png'],
    ['craft', '/craft-burguer/icono.png'],
    ['bruderpizza', '/bruderpizza/icono.png'],
    ['chicha', '/chicha/icono.png'],
    // Cuentas nuevas: el favicon es el icono de 192 (nitido en pantallas de alta densidad).
    ['argenta', '/la-argenta/icono-192.png'],
    ['grupo-lea', '/grupo-lea/icono-192.png'],
    ['copetin', '/copetin-sandwich/icono-192.png'],
    ['yo-helados', '/yo-helados/icono-192.png'],
    ['yohelados', '/yo-helados/icono-192.png'],
    ['ipplis', '/ipplis/icono-192.png'],
    ['dallys', '/dallys/icono-192.png'],
    ['ambrosia', '/ambrosia/icono-192.png'],
    ['delivery-de-kiosco', '/delivery-de-kiosco/icono-192.png'],
    ['florian', '/florian/icono-192.png'],
    ['mr-pasteleria', '/mr-pasteleria/icono-192.png'],
    ['papparella', '/papparella/icono-192.png'],
    ['milkey', '/milkey-helados/icono-192.png'],
    ['moli-express', '/moli-express/icono-192.png'],
    ['kiosco-9', '/kiosco-9-de-julio/icono-192.png'],
    ['waffle', '/punto-waffle/icono-192.png'],
    ['fratello', '/fratello/icono-192.png'],
    ['todo-empanadas', '/todo-empanadas/icono-192.png'],
  ].find(([nombre]) => key.includes(nombre))

  if (conIconoPropio) {
    return conIconoPropio[1]
  }

  if (key === 'host' || key.startsWith('host-')) return '/assets/host-favicon.png'

  return iconoDeLaPagina('icon') || '/favicon.svg'
}

// El icono que ya trae el HTML de esta direccion (dolce.html, capta-menu.html...), salvo que sea
// el generico. Sin esto el menu lo pisaba con el icono de fabrica del proyecto.
function iconoDeLaPagina(rel) {
  const href = document.querySelector(`link[rel="${rel}"]`)?.getAttribute('href') || ''
  return ['/favicon.png', '/favicon.svg', '/assets/capta-pwa-icon.png'].includes(href) ? '' : href
}

// iOS ignora los icons del manifest.webmanifest al hacer "Agregar a inicio":
// solo lee <link rel="apple-touch-icon">, y tiene que ser PNG (nada de SVG).
function getAccountAppleTouchIconHref(accountId) {
  const key = slugify(accountId)

  if (key === 'almendra' || key.includes('almendra')) {
    return '/almendra/logo.png'
  }

  if (key.includes('sabor') && key.includes('pampa')) {
    return '/sabor-a-pampa/logo.png'
  }

  if (key.includes('totto')) {
    return '/lo-de-totto/icon-512.png'
  }

  const conIconoPropio = [
    ['babson', '/babson/icono.png'],
    ['troka', '/troka/icono.png'],
    ['panacea', '/panacea/icono.png'],
    ['racing', '/racing/icono.png'],
    ['cian', '/boutique-cian/icono.png'],
    ['craft', '/craft-burguer/icono.png'],
    ['bruderpizza', '/bruderpizza/icono.png'],
    ['chicha', '/chicha/icono.png'],
    ['argenta', '/la-argenta/apple-touch-icon.png'],
    ['grupo-lea', '/grupo-lea/apple-touch-icon.png'],
    ['copetin', '/copetin-sandwich/apple-touch-icon.png'],
    ['yo-helados', '/yo-helados/apple-touch-icon.png'],
    ['yohelados', '/yo-helados/apple-touch-icon.png'],
    ['ipplis', '/ipplis/apple-touch-icon.png'],
    ['dallys', '/dallys/apple-touch-icon.png'],
    ['ambrosia', '/ambrosia/apple-touch-icon.png'],
    ['delivery-de-kiosco', '/delivery-de-kiosco/apple-touch-icon.png'],
    ['florian', '/florian/apple-touch-icon.png'],
    ['mr-pasteleria', '/mr-pasteleria/apple-touch-icon.png'],
    ['papparella', '/papparella/apple-touch-icon.png'],
    ['milkey', '/milkey-helados/apple-touch-icon.png'],
    ['moli-express', '/moli-express/apple-touch-icon.png'],
    ['kiosco-9', '/kiosco-9-de-julio/apple-touch-icon.png'],
    ['waffle', '/punto-waffle/apple-touch-icon.png'],
    ['fratello', '/fratello/apple-touch-icon.png'],
    ['todo-empanadas', '/todo-empanadas/apple-touch-icon.png'],
  ].find(([nombre]) => key.includes(nombre))

  if (conIconoPropio) {
    return conIconoPropio[1]
  }

  return iconoDeLaPagina('apple-touch-icon') || '/assets/capta-pwa-icon.png'
}

function getAccountDocumentTitle(accountId, presentation, catalogo = 'Menu digital') {
  const key = slugify(accountId)

  if (key === 'almendra' || key.includes('almendra')) {
    return 'Almendra | Menu digital'
  }

  if (key === 'kika' || key.includes('kika')) {
    return 'Kika | Menu digital'
  }

  if (key.includes('sabor') && key.includes('pampa')) {
    return 'Sabor a Pampa | Menu digital'
  }

  if (key.includes('totto')) {
    return 'Lo de Toto | Menu digital'
  }

  if (key === 'host' || key.startsWith('host-')) {
    return 'HOST | Menu digital'
  }

  const brand = String(presentation?.branding?.wordmark ?? '')
    .trim()
    .replace(/\s+/g, ' ')

  if (brand) {
    return `${brand} | ${catalogo}`
  }

  const accountTitle = String(accountId ?? '')
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')

  return `${accountTitle || 'capta'} | ${catalogo}`
}

function setDocumentFavicon(href) {
  let link = document.querySelector('link[rel="icon"]')

  if (!link) {
    link = document.createElement('link')
    link.rel = 'icon'
    document.head.appendChild(link)
  }

  link.type = href.endsWith('.svg') ? 'image/svg+xml' : 'image/png'
  link.href = href
}

function setDocumentTitle(title) {
  document.title = title
}

function setDocumentManifest(href) {
  let link = document.querySelector('link[rel="manifest"]')

  if (!link) {
    link = document.createElement('link')
    link.rel = 'manifest'
    document.head.appendChild(link)
  }

  link.href = href
}

function setDocumentAppleTouchIcon(href) {
  let link = document.querySelector('link[rel="apple-touch-icon"]')

  if (!link) {
    link = document.createElement('link')
    link.rel = 'apple-touch-icon'
    document.head.appendChild(link)
  }

  link.href = href
}

function setDocumentThemeColor(color) {
  const normalizedColor = typeof color === 'string' && color.trim() ? color.trim() : '#ff6a00'
  let meta = document.querySelector('meta[name="theme-color"]')

  if (!meta) {
    meta = document.createElement('meta')
    meta.name = 'theme-color'
    document.head.appendChild(meta)
  }

  meta.content = normalizedColor
}

function registerMenuServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    return
  }

  navigator.serviceWorker.register('/service-worker.js').catch(() => undefined)
}

function isStandalonePwa() {
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: fullscreen)').matches ||
      window.navigator?.standalone,
  )
}

function getPwaInstallPlatform() {
  const userAgent = window.navigator.userAgent || ''
  const isIos =
    /iphone|ipad|ipod/i.test(userAgent) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1)
  const isAndroid = /android/i.test(userAgent)

  if (isIos) return 'ios'
  if (isAndroid) return 'android'
  return 'desktop'
}

function getSessionFlag(key) {
  try {
    return window.sessionStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function setSessionFlag(key) {
  try {
    window.sessionStorage.setItem(key, '1')
  } catch {
    // Storage can be disabled in private browsing.
  }
}

// Logo de Milkey Helados redibujado en vectores: el original que tenemos es de
// 150 px y se pixelaba. Usa Manrope y Yellowtail, que milkey-helados.html ya carga.
// El trazo crema de "Helados" asume fondo crema (#f0ead8).
function MilkeyLogo({ className }) {
  return (
    <svg className={className} viewBox="0 0 420 250" role="img" aria-label="Milkey Helados">
      <rect x="4" y="4" width="412" height="196" rx="98" fill="none" stroke="#b8976a" strokeWidth="4" />
      <rect x="13" y="13" width="394" height="178" rx="89" fill="#1a4aa3" />
      <text x="210" y="114" textAnchor="middle" fontFamily="Manrope, sans-serif" fontWeight="800" fontSize="104" letterSpacing="-3" fill="#fff">Milkey</text>
      <rect x="64" y="130" width="292" height="12" rx="6" fill="#fff" />
      <g transform="rotate(-5 230 200)">
        <text x="232" y="214" textAnchor="middle" fontFamily="Yellowtail, cursive" fontSize="88" fill="#b8976a" stroke="#f0ead8" strokeWidth="8" strokeLinejoin="round" paintOrder="stroke">Helados</text>
        <path d="M120 236 C 200 226, 290 220, 356 214" stroke="#f0ead8" strokeWidth="12" fill="none" strokeLinecap="round" />
        <path d="M120 236 C 200 226, 290 220, 356 214" stroke="#b8976a" strokeWidth="6" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  )
}

function getLoadingTemplate(accountId) {
  const key = slugify(accountId)

  if (key.includes('host')) {
    return 'host'
  }

  if (key.includes('kika')) {
    return 'kika'
  }

  if (key.includes('almendra')) {
    return 'almendra'
  }

  if (key.includes('totto')) {
    return 'toto'
  }

  if (key.includes('florian')) {
    return 'florian'
  }

  if (key.includes('milkey')) {
    return 'milkey'
  }

  if (key.includes('sabor') && key.includes('pampa')) {
    return 'sabor-pampa'
  }

  if (key.includes('delivery-de-kiosco')) {
    return 'delivery-de-kiosco'
  }

  if (key.includes('moli-express')) {
    return 'moli-express'
  }

  if (key.includes('kiosco')) {
    return 'kiosco'
  }

  // Bruder, en sus dos cuentas (bruder y bruderpizza): con su sello, no con el
  // esqueleto generico de bistro.
  if (key.includes('bruder')) {
    return 'bruder'
  }

  if (key.includes('grupo-lea') || key === 'grupolea') {
    return 'grupo-lea'
  }

  if (key.includes('copetin')) {
    return 'copetin'
  }

  if (key.includes('yo-helados') || key === 'yohelados') {
    return 'yo-helados'
  }

  if (key.includes('ipplis')) {
    return 'ipplis'
  }

  if (key.includes('argenta')) {
    return 'argenta'
  }

  if (key.includes('waffle')) {
    return 'punto-waffle'
  }

  // Locales con marca propia que usan la plantilla burger: la pantalla de
  // carga "BRASA" es de otra marca. Aca todavia no se sabe si la marca es
  // propia (la presentacion no llego), por eso va por slug.
  if (key.includes('craft')) {
    return 'craft'
  }

  if (
    key.includes('burger') ||
    key.includes('burguer') ||
    ['brasa', 'el-club', 'owen'].includes(key)
  ) {
    return 'burger'
  }

  if (key.includes('troka')) {
    return 'troka'
  }

  if (key.includes('chicha')) {
    return 'chicha'
  }

  if (key.includes('babson')) {
    return 'babson'
  }

  if (key.includes('dallys')) {
    return 'dallys'
  }

  if (key.includes('ambrosia')) {
    return 'ambrosia'
  }

  if (key.includes('racing')) {
    return 'racing'
  }

  if (key.includes('panacea')) {
    return 'panacea'
  }

  if (key.includes('cian')) {
    return 'cian'
  }

  if (key.includes('heladeria') || key.includes('dolce')) {
    return 'gelato'
  }

  if (key.includes('esquina') || key.includes('pizzeria')) {
    return 'pizzeria'
  }

  if (key.includes('sandra') || key.includes('rose')) {
    return 'luxe'
  }

  if (key.includes('bruder') || key.includes('bistro')) {
    return 'bistro'
  }

  return 'default'
}

/** "Solo efectivo" / "solo en efectivo" en la descripcion, el nombre o la nota. */
function esSoloEfectivo(texto) {
  return /solo\s+(en\s+)?efectivo/i.test(String(texto || ''))
}

function slugify(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function isPromoCategoryLabel(label) {
  const key = slugify(label ?? '')
  return key.includes('promo') || key.includes('oferta') || key.includes('descuento')
}

function isDailyMenuCategoryLabel(label) {
  const key = slugify(label ?? '')
  return key === 'menu-del-dia' || key === 'menu-diario' || key.includes('plato-del-dia') || key.includes('menu-gourmet') || key.includes('menu-saludable') || key.includes('menu-especial')
}

// La categoria del menu del dia. Se reconoce por su id o su marca, no solo
// por el texto: el local puede llamarla "Menú nocturno" (_settings.menuDelDiaNombre).
function isDailyMenuCategory(category) {
  return Boolean(category?.id === 'menu-del-dia' || category?.esMenuDelDia || isDailyMenuCategoryLabel(category?.label))
}

function isDailyMenuItem(item) {
  return Boolean(
    item?.isDailyMenu ||
      isDailyMenuCategoryLabel(item?.categoryLabel) ||
      isDailyMenuCategoryLabel(item?.badge),
  )
}

function isComboCategoryLabel(label) {
  return slugify(label ?? '').includes('combo')
}

function findPromosCategory(categories = []) {
  return (
    categories.find((category) => isPromoCategoryLabel(category.label)) ??
    categories.find((category) => isComboCategoryLabel(category.label)) ??
    null
  )
}

function findExplicitPromosCategory(categories = []) {
  return categories.find((category) => isPromoCategoryLabel(category.label) && category.items?.length) ?? null
}

function findCombosCategory(categories = []) {
  return categories.find((category) => isComboCategoryLabel(category.label) && category.items?.length) ?? null
}

function normalizeSearchText(value) {
  return slugify(value ?? '').replace(/-/g, ' ').trim()
}

function getMenuItemSearchText(item) {
  return normalizeSearchText([
    item.name,
    item.description,
    item.categoryLabel,
    item.price,
    item.badge,
  ].filter(Boolean).join(' '))
}

function searchMenuItems(items, query) {
  const tokens = normalizeSearchText(query).split(/\s+/).filter(Boolean)

  if (!tokens.length) {
    return []
  }

  return items.filter((item) => {
    const haystack = getMenuItemSearchText(item)
    return tokens.every((token) => haystack.includes(token))
  })
}

function toNumericPrice(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  const raw = String(value ?? '').replace(/[^\d.,-]/g, '').trim()

  if (!raw) {
    return 0
  }

  let normalized = raw

  if (raw.includes('.') && raw.includes(',')) {
    normalized = raw.replace(/\./g, '').replace(',', '.')
  } else if (raw.includes(',')) {
    normalized = raw.replace(',', '.')
  } else if (/\.\d{3}(\.|$)/.test(raw)) {
    normalized = raw.replace(/\./g, '')
  }

  const amount = Number.parseFloat(normalized)
  return Number.isFinite(amount) ? amount : 0
}

function formatPrice(value, currencySymbol = '$') {
  const amount = Number(value ?? 0)
  const hasDecimals = Math.abs(amount % 1) > 0.001

  return `${currencySymbol}${amount.toLocaleString('es-AR', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`
}

function getPaymentSurchargeLabel(paymentMethod) {
  if (paymentMethod === 'mercado_pago') return 'Mercado Pago'
  if (paymentMethod === 'transferencia') return 'transferencia'
  return 'pago'
}

function formatShortDate(value) {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  return date.toLocaleDateString('es-AR', {
    day: '2-digit',
    month: 'short',
  })
}

function getLoyaltyTransactionLabel(transaction) {
  if (transaction.kind === 'earn') {
    return 'Puntos ganados'
  }

  if (transaction.kind === 'redeem') {
    return 'Canje realizado'
  }

  return 'Movimiento de puntos'
}

function parsePositiveNumber(value, fallback = 0) {
  const parsed = Number(value ?? fallback)
  return Number.isFinite(parsed) ? parsed : fallback
}

function parsePositiveInteger(value, fallback = 0) {
  const parsed = Number.parseInt(String(value ?? ''), 10)
  return Number.isFinite(parsed) ? parsed : fallback
}

function calculateLoyaltyEarnPreview(subtotal, settings) {
  if (!settings?.enabled) {
    return 0
  }

  const eligibleSubtotal = Math.max(0, parsePositiveNumber(subtotal, 0))
  const minimumOrderTotal = Math.max(0, parsePositiveNumber(settings.minimumOrderTotal, 0))
  const spendAmountStep = Math.max(1, parsePositiveNumber(settings.spendAmountStep, 1))
  const pointsPerStep = Math.max(1, parsePositiveInteger(settings.pointsPerStep, 1))

  if (eligibleSubtotal < minimumOrderTotal) {
    return 0
  }

  return Math.max(0, Math.floor(eligibleSubtotal / spendAmountStep) * pointsPerStep)
}

function getLoyaltyEarnPreviewText(points, pointsName, subtotal, settings, currencySymbol) {
  if (!settings?.enabled) {
    return ''
  }

  if (points > 0) {
    return `Esta compra suma ${points} ${pointsName}.`
  }

  const minimumOrderTotal = Math.max(0, parsePositiveNumber(settings.minimumOrderTotal, 0))

  if (minimumOrderTotal > subtotal) {
    return `Esta compra suma 0 ${pointsName}. Sumás desde ${formatPrice(minimumOrderTotal, currencySymbol)}.`
  }

  return `Esta compra suma 0 ${pointsName}.`
}

function getProductLoyaltyPoints(product, settings) {
  if (!settings?.enabled) {
    return 0
  }

  const unitPrice = product?.unitPrice ?? toNumericPrice(product?.price)
  return calculateLoyaltyEarnPreview(unitPrice, {
    ...settings,
    minimumOrderTotal: 0,
  })
}

function calculateRedemptionDiscountTotal(redemptions, subtotal) {
  const base = Math.max(0, Number(subtotal || 0))
  const total = (redemptions || []).reduce((sum, reward) => {
    if (reward.rewardType !== 'discount') {
      return sum
    }

    const value = Math.max(0, Number(reward.discountValue || 0))
    const maxAmount = Math.max(0, Number(reward.discountMaxAmount || 0))
    const rawDiscount =
      reward.discountType === 'fixed'
        ? value
        : Math.round((base * value) / 100)
    const cappedDiscount = maxAmount > 0 ? Math.min(rawDiscount, maxAmount) : rawDiscount

    return sum + Math.max(0, cappedDiscount)
  }, 0)

  return Math.min(base, total)
}

function normalizeImageList(...groups) {
  return Array.from(
    new Set(
      groups
        .flatMap((group) => (Array.isArray(group) ? group : [group]))
        .map((item) => String(item ?? '').trim())
        .filter(Boolean),
    ),
  )
}

function getHeroImage(presentation, heroDish) {
  return presentation.hero?.image ?? heroDish?.image ?? '/dishes/hero-clean-cut.png'
}

function getHeroImages(presentation, fallbackImage) {
  const customImages = normalizeImageList(
    presentation.hero?.images,
    presentation.theme?.headerImages,
  )

  if (customImages.length) {
    return customImages
  }

  return normalizeImageList(
    presentation.hero?.image,
    fallbackImage,
  )
}

function getBurgerHeroImages(presentation, fallbackImage) {
  const headerImages = normalizeImageList(
    presentation.hero?.images,
    presentation.theme?.headerImages,
  )

  if (headerImages.length) {
    return headerImages
  }

  const heroImage = String(presentation.hero?.image ?? '').trim()

  if (heroImage) {
    return [heroImage]
  }

  return normalizeImageList(fallbackImage)
}
function getHeroVideo(presentation) {
  return String(
    presentation.hero?.video ||
      presentation.theme?.headerVideo ||
      '',
  ).trim()
}

function getHostHeroArtImage(presentation, heroDish) {
  const customHeroImage = String(presentation.hero?.image ?? '').trim()

  if (customHeroImage) {
    return customHeroImage
  }

  if (heroDish?.video && heroDish?.image) {
    return heroDish.image
  }

  if (heroDish?.hasCustomImage && heroDish?.image) {
    return heroDish.image
  }

  return ''
}

// Templates que dibujan la marca del local dentro de su propia portada (un
// logo, una banda, una cabecera hecha a medida). Mientras la portada este a la
// vista, el lockup generico de arriba seria la marca repetida.
const TEMPLATES_CON_MARCA_EN_PORTADA = [
  'gelato',
  'pizzeria',
  'burger',
  'blue-burger',
  'host',
  'kika',
  'almendra',
  'florian',
  'sabor-pampa',
]

function getInitialCategoryId(payload) {
  const templateId = payload?.presentation?.template ?? payload?.presentation?.layout
  const useHostCategorySet = shouldUseHostCategorySet(
    payload?.accountId,
    templateId,
    payload?.categories ?? [],
  )

  if (useHostCategorySet) {
    return (
      payload.categories.find((category) => slugify(category.label).includes('combo'))?.id ??
      payload.categories.find((category) => slugify(category.label).includes('pollo'))?.id ??
      payload.categories.find((category) => {
        const key = slugify(category.label)
        return key.includes('hamburgues') || key.includes('burger')
      })?.id ??
      payload.categories[0]?.id ??
      ''
    )
  }

  if (templateId === 'pizzeria') {
    // Una carta larga no entra en una sola categoria: el cliente aterriza
    // viendo 6 productos de 45 y media pantalla vacia. Con este flag abre la
    // carta entera, como ya hace la plantilla de hamburguesas.
    if (payload?.presentation?.theme?.abrirCartaCompleta) {
      return ''
    }

    // Entrar siempre por las pizzas tiene sentido en una pizzeria. Si el local
    // eligio el orden de las categorias, entra por la primera que puso.
    if (payload.categories.some((category) => category?.ordenElegido)) {
      return (
        payload.categories.find((category) => !category?.hiddenFromBar)?.id ??
        payload.categories[0]?.id ??
        ''
      )
    }

    return (
      payload.categories.find((category) => slugify(category.label).includes('pizza'))?.id ??
      payload.categories[0]?.id ??
      ''
    )
  }

  if (templateId === 'burger') {
    // Al entrar sin categoria elegida se muestra la carta completa (ver
    // showsFullMenuByDefault), asi que aca no hay que forzar "Hamburguesas".
    return ''
  }

  if (templateId === 'blue-burger') {
    return (
      payload.categories.find((category) => {
        const key = slugify(category.label)
        return key.includes('hamburgues') || key.includes('burger')
      })?.id ??
      payload.categories[0]?.id ??
      ''
    )
  }

  if (templateId === 'kika') {
    return ''
  }

  if (templateId === 'panaderia') {
    // Sin categoria elegida: entra mostrando destacados y todas las secciones.
    return ''
  }

  if (templateId === 'almendra') {
    return ''
  }

  if (templateId === 'florian') {
    return getFlorianOrderedCategories(payload?.categories ?? [])[0]?.id ?? payload?.categories?.[0]?.id ?? ''
  }

  if (templateId === 'sabor-pampa') {
    return ''
  }

  return payload?.categories?.[0]?.id ?? ''
}

function getCategoryIcon(label) {
  const key = slugify(label)

  if (isPromoCategoryLabel(label)) return IconTicket
  if (key.includes('entrada')) return IconLeafMark
  if (key.includes('pasta')) return IconLeafMark
  if (key.includes('pizza')) return IconPizza
  if (key.includes('postre')) return IconDessert
  if (key.includes('bebida')) return IconDrink
  if (key.includes('combo')) return IconBurger
  if (key.includes('entrada') || key.includes('papas')) return IconFries
  if (key.includes('hamburgues') || key.includes('burger')) return IconBurger
  if (key.includes('pancho') || key.includes('hot-dog') || key.includes('hotdog') || key.includes('dog') || key.includes('salchich')) return IconPancho
  if (key.includes('kids') || key.includes('ninos') || key.includes('infantil') || key.includes('peque')) return IconKids
  if (key.includes('tapeo') || key.includes('tapas') || key.includes('picada') || key.includes('tabla') || key.includes('compartir')) return IconTapeo
  return IconServe
}

const kikaCategoryOrder = [
  'cafeteria',
  'pasteleria',
  'panaderia',
  'sin-gluten',
  'sandwiches',
  'ensaladas',
  'brunch',
  'tapeos',
  'omelettes',
]

const kikaPrimaryCategoryKeys = new Set(['cafeteria', 'pasteleria', 'panaderia', 'sin-gluten'])

const kikaCanonicalCategoryLabels = {
  cafeteria: 'Cafetería',
  pasteleria: 'Pastelería',
  panaderia: 'Panadería',
  'sin-gluten': 'Sin Gluten',
  sandwiches: 'Sandwiches',
  ensaladas: 'Ensaladas',
  brunch: 'Brunch',
  tapeos: 'Tapeos',
  omelettes: 'Omelettes',
}

function getKikaCanonicalCategoryKey(label) {
  const key = slugify(label ?? '')

  if (!key) return ''
  if (key.includes('sin-gluten') || key.includes('sin-tacc') || key.includes('gluten')) return 'sin-gluten'
  if (key.includes('pasteleria') || key.includes('postre') || key.includes('torta') || key.includes('cheesecake') || key.includes('tiramisu')) return 'pasteleria'
  if (key.includes('panaderia') || key.includes('medialuna') || key.includes('chipa') || key.includes('scon') || key.includes('vigilante')) return 'panaderia'
  if (key.includes('sandwich') || key.includes('sandwiche') || key.includes('ciabatta') || key.includes('baguette') || key.includes('tostado')) return 'sandwiches'
  if (key.includes('ensalada') || key.includes('cesar') || key.includes('quinoa')) return 'ensaladas'
  if (key.includes('brunch') || key.includes('toast') || key.includes('keto') || key.includes('huevo') || key.includes('pizza-de-masa-madre')) return 'brunch'
  if (key.includes('tapeo') || key.includes('tapas') || key.includes('queso') || key.includes('jamon') || key.includes('mortadela') || key.includes('aceituna') || key.includes('tortilla') || key.includes('chorizo') || key.includes('salame')) return 'tapeos'
  if (key.includes('omelette') || key.includes('omelet')) return 'omelettes'
  if (key.includes('cafeteria') || key.includes('cafe') || key.includes('bebida') || key.includes('latte') || key.includes('espresso') || key.includes('capuccino') || key.includes('cappuccino') || key.includes('americano') || key.includes('cortado') || key.includes('ristretto') || key.includes('moka') || key.includes('macchiato') || key.includes('monaco') || key.includes('afogato') || key.includes('frio') || key.includes('licuado') || key.includes('limonada') || key.includes('jugo') || key.includes('agua') || key.includes('gaseosa') || key.includes('energizante')) return 'cafeteria'

  return key
}

function getKikaCategoryRank(label) {
  const key = getKikaCanonicalCategoryKey(label)
  const index = kikaCategoryOrder.findIndex((entry) => key.includes(entry))
  return index === -1 ? kikaCategoryOrder.length : index
}

function getKikaOrderedCategories(categories = []) {
  return [...categories].sort((a, b) => {
    const rankDiff = getKikaCategoryRank(a.label) - getKikaCategoryRank(b.label)
    return rankDiff || String(a.label).localeCompare(String(b.label), 'es')
  })
}

function normalizeKikaCategories(categories = []) {
  const groupedCategories = new Map()
  const seenItems = new Set()

  categories.forEach((category, categoryIndex) => {
    const canonicalKey =
      getKikaCanonicalCategoryKey(category.label) ||
      slugify(category.label ?? category.id ?? `categoria-${categoryIndex}`)
    const canonicalLabel = kikaCanonicalCategoryLabels[canonicalKey] ?? category.label

    if (!groupedCategories.has(canonicalKey)) {
      groupedCategories.set(canonicalKey, {
        ...category,
        id: canonicalKey,
        label: canonicalLabel,
        items: [],
      })
    }

    const groupedCategory = groupedCategories.get(canonicalKey)

    ;(category.items ?? []).forEach((item, itemIndex) => {
      const itemKey = item.id ?? `${canonicalKey}-${item.name ?? itemIndex}`

      if (seenItems.has(itemKey)) {
        return
      }

      seenItems.add(itemKey)
      groupedCategory.items.push({
        ...item,
        categoryLabel: canonicalLabel,
      })
    })
  })

  return getKikaOrderedCategories([...groupedCategories.values()]).filter(
    (category) => category.items?.length,
  )
}

function getKikaCategoryMeta(label) {
  const key = getKikaCanonicalCategoryKey(label)

  if (key.includes('cafeteria')) {
    return {
      label: 'Cafetería',
      sectionTitle: 'Cafetería',
      subtitle: 'Café de especialidad, bebidas y momentos suaves para acompañar el día.',
      icon: IconKikaCup,
      art: 'coffee',
      featured: true,
    }
  }

  if (key.includes('pasteleria')) {
    return {
      label: 'Pastelería',
      sectionTitle: 'Pastelería',
      subtitle: 'Postres artesanales para cada antojo.',
      icon: IconKikaCake,
      art: 'cake',
      featured: true,
    }
  }

  if (key.includes('panaderia')) {
    return {
      label: 'Panadería',
      sectionTitle: 'Panadería',
      subtitle: 'Hecho cada día, con ingredientes de calidad.',
      icon: IconKikaCroissant,
      art: 'bread',
      featured: true,
    }
  }

  if (key.includes('sin-gluten')) {
    return {
      label: 'Sin Gluten',
      sectionTitle: 'Sin Gluten',
      subtitle: 'Opciones simples para consultar variedades disponibles.',
      icon: IconKikaLeaf,
      art: 'leaf',
      featured: true,
    }
  }

  if (key.includes('sandwich')) {
    return {
      label: 'Sandwiches',
      sectionTitle: 'Sandwiches',
      subtitle: 'Pan fresco, rellenos nobles y combinaciones listas para disfrutar.',
      icon: IconKikaSandwich,
      art: 'sandwich',
    }
  }

  if (key.includes('ensalada')) {
    return {
      label: 'Ensaladas',
      sectionTitle: 'Ensaladas',
      subtitle: 'Frescas, livianas y preparadas al momento.',
      icon: IconKikaSalad,
      art: 'salad',
    }
  }

  if (key.includes('brunch')) {
    return {
      label: 'Brunch',
      sectionTitle: 'Brunch',
      subtitle: 'A toda hora, con sabores suaves y abundantes.',
      icon: IconKikaSandwich,
      art: 'brunch',
    }
  }

  if (key.includes('tapeo')) {
    return {
      label: 'Tapeos',
      sectionTitle: 'Tapeos',
      subtitle: 'Para compartir con panera y buenos momentos.',
      icon: IconServe,
      art: 'tapas',
    }
  }

  if (key.includes('omelette')) {
    return {
      label: 'Omelettes',
      sectionTitle: 'Omelettes',
      subtitle: 'Hechos al momento y combinados como quieras.',
      icon: IconKikaSalad,
      art: 'omelette',
    }
  }

  return {
    label,
    sectionTitle: label,
    subtitle: 'Selección especial de Kika Café.',
    icon: IconServe,
    art: 'default',
  }
}

function getKikaPrimaryCategories(categories = []) {
  const orderedCategories = normalizeKikaCategories(categories)
  const primaryCategories = orderedCategories.filter((category) =>
    kikaPrimaryCategoryKeys.has(slugify(category.label)),
  )

  return primaryCategories.length ? primaryCategories : orderedCategories.slice(0, 4)
}

function KikaProductVisual({ item, category }) {
  if (item.video) {
    return (
      <video
        src={getVideoFrameSrc(item.video)}
        preload="auto"
        autoPlay
        muted
        loop
        playsInline
      />
    )
  }

  if (item.hasCustomImage) {
    return <img src={item.image} alt={item.name} />
  }

  const meta = getKikaCategoryMeta(category?.label ?? item.badge)
  const Icon = meta.icon

  return (
    <span className={`kika-product-placeholder kika-product-placeholder-${meta.art}`} aria-hidden="true">
      <Icon />
    </span>
  )
}

const almendraCategoryOrder = [
  'cafe',
  'pasteleria',
  'cocina',
  'bebidas',
  'granos',
  'take-away',
]

const almendraCanonicalCategoryLabels = {
  cafe: 'Café',
  pasteleria: 'Pastelería',
  cocina: 'Cocina',
  bebidas: 'Bebidas',
  granos: 'Granos',
  'take-away': 'Take Away',
}

function getAlmendraFallbackCategories() {
  const fallbackItems = [
    {
      id: 'almendra-placeholder-flat-white',
      name: 'Flat White',
      description: 'Equilibrado y sedoso. Doble shot de espresso con leche texturizada.',
      price: '$2.600',
      unitPrice: 2600,
      availableForOrder: false,
      maxQuantity: 0,
      categoryLabel: 'Café',
    },
    {
      id: 'almendra-placeholder-cold-brew',
      name: 'Cold Brew',
      description: 'Suave, refrescante y naturalmente dulce. Extraccion en frio.',
      price: '$2.900',
      unitPrice: 2900,
      availableForOrder: false,
      maxQuantity: 0,
      categoryLabel: 'Café',
    },
    {
      id: 'almendra-placeholder-cappuccino',
      name: 'Cappuccino',
      description: 'Clasico italiano. Espresso, leche vaporizada y espuma ligera.',
      price: '$2.500',
      unitPrice: 2500,
      availableForOrder: false,
      maxQuantity: 0,
      categoryLabel: 'Café',
    },
  ]

  return almendraCategoryOrder.map((key) => ({
    id: key,
    label: almendraCanonicalCategoryLabels[key],
    items:
      key === 'cafe'
        ? fallbackItems
        : [
            {
              id: `almendra-placeholder-${key}`,
              name: almendraCanonicalCategoryLabels[key],
              description: 'Espacio preparado para cargar productos reales desde el admin.',
              price: '$0',
              unitPrice: 0,
              availableForOrder: false,
              maxQuantity: 0,
              categoryLabel: almendraCanonicalCategoryLabels[key],
            },
          ],
  }))
}

function getAlmendraCategoryKey(label) {
  const key = slugify(label ?? '')

  if (!key) return ''
  if (key.includes('pasteleria') || key.includes('postre') || key.includes('torta') || key.includes('croissant') || key.includes('medialuna')) return 'pasteleria'
  if (key.includes('cocina') || key.includes('sandwich') || key.includes('tostado') || key.includes('brunch') || key.includes('almuerzo')) return 'cocina'
  if (key.includes('bebida') || key.includes('jugo') || key.includes('agua') || key.includes('limonada') || key.includes('licuado')) return 'bebidas'
  if (key.includes('grano') || key.includes('blend') || key.includes('molido') || key.includes('espresso')) return 'granos'
  if (key.includes('take') || key.includes('away') || key.includes('regalo') || key.includes('tienda')) return 'take-away'
  if (key.includes('cafe') || key.includes('cafeteria') || key.includes('latte') || key.includes('flat') || key.includes('cold') || key.includes('cappuccino') || key.includes('capuccino')) return 'cafe'

  return key
}

function getAlmendraReadableCategoryLabel(label) {
  const text = String(label ?? '').trim()

  if (!text) return 'Categoria'

  return text.charAt(0).toUpperCase() + text.slice(1)
}

function getAlmendraOrderedCategories(categories = []) {
  return [...categories].sort((a, b) => {
    const firstRank = almendraCategoryOrder.indexOf(getAlmendraCategoryKey(a.label))
    const secondRank = almendraCategoryOrder.indexOf(getAlmendraCategoryKey(b.label))
    const normalizedFirstRank = firstRank === -1 ? almendraCategoryOrder.length : firstRank
    const normalizedSecondRank = secondRank === -1 ? almendraCategoryOrder.length : secondRank

    return normalizedFirstRank - normalizedSecondRank || String(a.label).localeCompare(String(b.label), 'es')
  })
}

function normalizeAlmendraCategories(categories = []) {
  const hasRealItems = categories.some((category) => category.items?.length)

  if (!hasRealItems) {
    return getAlmendraFallbackCategories()
  }

  const groupedCategories = new Map()
  const seenItems = new Set()

  categories.forEach((category, categoryIndex) => {
    const rawCategoryLabel = category.label ?? category.name ?? category.id ?? `categoria-${categoryIndex}`
    const canonicalKey =
      getAlmendraCategoryKey(rawCategoryLabel) ||
      slugify(rawCategoryLabel)
    const canonicalLabel = almendraCanonicalCategoryLabels[canonicalKey] ?? rawCategoryLabel

    if (!groupedCategories.has(canonicalKey)) {
      groupedCategories.set(canonicalKey, {
        ...category,
        id: canonicalKey,
        label: canonicalLabel,
        items: [],
      })
    }

    const groupedCategory = groupedCategories.get(canonicalKey)

    ;(category.items ?? []).forEach((item, itemIndex) => {
      const itemKey = item.id ?? `${canonicalKey}-${item.name ?? itemIndex}`

      if (seenItems.has(itemKey)) {
        return
      }

      seenItems.add(itemKey)
      groupedCategory.items.push({
        ...item,
        categoryLabel: canonicalLabel,
      })
    })
  })

  return getAlmendraOrderedCategories([...groupedCategories.values()]).filter(
    (category) => category.items?.length,
  )
}

function getAlmendraCategoryMeta(label) {
  const key = getAlmendraCategoryKey(label)
  const displayLabel = getAlmendraReadableCategoryLabel(label)

  if (key === 'pasteleria') {
    return {
      label: 'Pastelería',
      sectionTitle: 'Pastelería de autor',
      subtitle: 'Dulces simples, texturas delicadas y recetas para acompañar el café.',
      icon: IconAlmendraPastry,
      art: 'pastry',
    }
  }

  if (key === 'cocina') {
    return {
      label: 'Cocina',
      sectionTitle: 'Cocina simple',
      subtitle: 'Preparaciones honestas, frescas y listas para disfrutar.',
      icon: IconKikaSandwich,
      art: 'kitchen',
    }
  }

  if (key === 'bebidas') {
    return {
      label: 'Bebidas',
      sectionTitle: 'Bebidas',
      subtitle: 'Frías, naturales y elegidas para cada momento del día.',
      icon: IconDrink,
      art: 'drink',
    }
  }

  if (key === 'granos') {
    return {
      label: 'Granos',
      sectionTitle: 'Granos seleccionados',
      subtitle: 'Café para llevar la experiencia Almendra a casa.',
      icon: IconKikaHazelnut,
      art: 'beans',
    }
  }

  if (key === 'take-away') {
    return {
      label: 'Take Away',
      sectionTitle: 'Take away',
      subtitle: 'Productos seleccionados para regalar o disfrutar después.',
      icon: IconAlmendraGift,
      art: 'gift',
    }
  }

  if (key.includes('cookie') || key.includes('galleta')) {
    return {
      label: displayLabel,
      sectionTitle: displayLabel,
      subtitle: 'Cookies y dulces para acompanar el cafe.',
      icon: IconAlmendraCookie,
      art: 'pastry',
    }
  }

  if (key && !almendraCategoryOrder.includes(key)) {
    return {
      label: displayLabel,
      sectionTitle: displayLabel,
      subtitle: 'Productos seleccionados de la carta.',
      icon: IconKikaLeaf,
      art: 'generic',
    }
  }

  return {
    label: 'Café',
    sectionTitle: 'Café de especialidad',
    subtitle: 'Granos seleccionados, preparados con dedicación.',
    icon: IconKikaCup,
    art: 'coffee',
  }
}

function AlmendraProductVisual({ item, category }) {
  if (item.video) {
    return (
      <video
        src={getVideoFrameSrc(item.video)}
        preload="auto"
        autoPlay
        muted
        loop
        playsInline
      />
    )
  }

  if (item.hasCustomImage) {
    return <img src={item.image} alt={item.name} />
  }

  const meta = getAlmendraCategoryMeta(category?.label ?? item.badge)
  const Icon = meta.icon

  return (
    <span className={`almendra-product-placeholder almendra-product-placeholder-${meta.art}`} aria-hidden="true">
      <Icon />
    </span>
  )
}

const florianCategoryOrder = [
  'cafes',
  'filtrados',
  'frios',
  'bebidas',
  'te-infusiones',
  'desayunos',
  'almuerzos',
  'dulces',
]

function getFlorianCategoryKey(label) {
  const key = slugify(label ?? '')

  if (!key) return ''
  if (key.includes('frio') || key.includes('cold') || key.includes('limonada') || key.includes('licuado')) return 'frios'
  if (key.includes('bebida') || key.includes('agua') || key.includes('gaseosa')) return 'bebidas'
  if (key.includes('pasteleria') || key.includes('panaderia') || key.includes('dulce') || key.includes('postre') || key.includes('torta')) return 'dulces'
  if (key === 'te' || key.startsWith('te-') || key.endsWith('-te') || key.includes('infusion')) return 'te-infusiones'
  if (key.includes('desayuno') || key.includes('tostada') || key.includes('croissant')) return 'desayunos'
  if (key.includes('almuerzo') || key.includes('sandwich') || key.includes('ensalada')) return 'almuerzos'
  if (key.includes('filtrado')) return 'filtrados'
  if (key.includes('cafe') || key.includes('cafeteria') || key.includes('espresso') || key.includes('latte')) return 'cafes'

  return key
}

function getFlorianCategoryRank(label) {
  const key = getFlorianCategoryKey(label)
  const index = florianCategoryOrder.findIndex((entry) => key.includes(entry))
  return index === -1 ? florianCategoryOrder.length : index
}

function getFlorianOrderedCategories(categories = []) {
  return [...categories].sort((a, b) => {
    const rankDiff = getFlorianCategoryRank(a.label) - getFlorianCategoryRank(b.label)
    return rankDiff || String(a.label).localeCompare(String(b.label), 'es')
  })
}

function getFlorianCategoryMeta(label) {
  const key = getFlorianCategoryKey(label)

  if (key === 'cafes') {
    return {
      label: 'Cafes',
      sectionTitle: 'CAFES CLASICOS',
      subtitle: 'Hechos con granos seleccionados.',
      icon: IconKikaCup,
      art: 'coffee',
    }
  }

  if (key === 'frios') {
    return {
      label: 'Frios',
      sectionTitle: 'BEBIDAS FRIAS',
      subtitle: 'Refrescantes, cremosas y listas para disfrutar.',
      icon: IconDrink,
      art: 'cold',
    }
  }

  if (key === 'bebidas') {
    return {
      label: 'Bebidas',
      sectionTitle: 'BEBIDAS',
      subtitle: 'Opciones frescas para acompanar tu pedido.',
      icon: IconDrink,
      art: 'cold',
    }
  }

  if (key === 'filtrados') {
    return {
      label: 'Filtrados',
      sectionTitle: 'FILTRADOS',
      subtitle: 'Metodos suaves, granos elegidos y tiempo justo.',
      icon: IconKikaCup,
      art: 'coffee',
    }
  }

  if (key === 'te-infusiones') {
    return {
      label: 'Te & Infusiones',
      sectionTitle: 'TE & INFUSIONES',
      subtitle: 'Rituales simples para bajar un cambio.',
      icon: IconServe,
      art: 'tea',
    }
  }

  if (key === 'desayunos') {
    return {
      label: 'Desayunos',
      sectionTitle: 'DESAYUNOS',
      subtitle: 'Para empezar el dia con algo rico.',
      icon: IconKikaCroissant,
      art: 'breakfast',
    }
  }

  if (key === 'almuerzos') {
    return {
      label: 'Almuerzos',
      sectionTitle: 'ALMUERZOS',
      subtitle: 'Cocina simple, fresca y con buen cafe.',
      icon: IconBurger,
      art: 'lunch',
    }
  }

  if (key === 'dulces') {
    return {
      label: 'Dulces',
      sectionTitle: 'DULCES',
      subtitle: 'Pasteleria para acompanar cualquier momento.',
      icon: IconKikaCake,
      art: 'sweet',
    }
  }

  return {
    label,
    sectionTitle: String(label ?? 'MENU').toUpperCase(),
    subtitle: 'Seleccion Florian para pedir ahora.',
    icon: IconServe,
    art: 'default',
  }
}

function FlorianProductVisual({ item, category }) {
  if (item?.video) {
    return (
      <video
        src={getVideoFrameSrc(item.video)}
        preload="auto"
        autoPlay
        muted
        loop
        playsInline
      />
    )
  }

  if (item?.hasCustomImage) {
    return <img src={item.image} alt={item.name} />
  }

  const meta = getFlorianCategoryMeta(category?.label ?? item?.categoryLabel ?? item?.badge)
  const Icon = meta.icon

  return (
    <span className={`florian-product-placeholder florian-product-placeholder-${meta.art}`} aria-hidden="true">
      <Icon />
    </span>
  )
}

function FlorianHeroFallback() {
  return (
    <div className="florian-hero-fallback" aria-hidden="true">
      <div className="florian-storefront">
        <span className="florian-storefront-roof" />
        <span className="florian-storefront-body" />
        <span className="florian-storefront-awning awning-one" />
        <span className="florian-storefront-awning awning-two" />
        <span className="florian-storefront-tree" />
      </div>
      <div className="florian-cup-art">
        <span className="florian-cup-coffee" />
        <span className="florian-cup-handle" />
        <span className="florian-cup-saucer" />
      </div>
    </div>
  )
}

function getKikaOptionIcon(label) {
  const key = slugify(label)

  if (key.includes('avellana')) return <IconKikaHazelnut />
  if (key.includes('coco')) return <IconKikaCoconut />
  if (key.includes('caramelo')) return <IconKikaCaramel />
  if (key.includes('pistacho')) return <IconKikaPistachio />
  if (key.includes('vainilla')) return <IconKikaVanilla />
  if (key.includes('almendra') || key.includes('avena')) return <IconKikaLeaf />
  if (key.includes('fria') || key.includes('hielo')) return <IconKikaCup />

  return <IconKikaCup />
}

function getTemplateProductOptionGroups(_templateId, dish) {
  return buildProductOptionGroups(dish)
}

function getKikaDetailDescription(dish) {
  const description = String(dish?.description ?? '').trim()

  if (description) {
    return description
  }

  const categoryKey = slugify(`${dish?.categoryLabel ?? ''} ${dish?.badge ?? ''}`)

  if (categoryKey.includes('bebida') || categoryKey.includes('cafeteria')) {
    return 'Bebida preparada al momento con ingredientes frescos y el estilo suave de Kika Café.'
  }

  if (categoryKey.includes('pasteleria')) {
    return 'Preparación artesanal, pensada para acompañar café, encuentros y momentos tranquilos.'
  }

  if (categoryKey.includes('panaderia')) {
    return 'Elaborado cada dia con ingredientes simples, textura suave y sabor casero.'
  }

  return 'Preparación seleccionada por Kika Café para disfrutar en cualquier momento del día.'
}

function KikaDetailHeroVisual({ dish, presentation }) {
  if (dish?.video) {
    return (
      <video
        src={getVideoFrameSrc(dish.video)}
        preload="auto"
        autoPlay={shouldAutoplayVideoPreview(presentation)}
        muted={presentation.preview?.mutedVideos ?? true}
        loop={shouldAutoplayVideoPreview(presentation)}
        playsInline
      />
    )
  }

  if (dish?.hasCustomImage) {
    return <img src={dish.image} alt={dish.name} className={getImageAnimationClass(dish)} />
  }

  return (
    <span className="kika-detail-hero-fallback" aria-hidden="true">
      <span className="kika-detail-fallback-plant" />
      <span className="kika-detail-fallback-glass">
        <span />
      </span>
      <span className="kika-detail-fallback-plate" />
    </span>
  )
}

function getProductKind(dish) {
  const category = `${dish.categoryLabel ?? ''} ${dish.badge ?? ''}`.toLowerCase()
  const fallback = `${dish.name ?? ''} ${dish.description ?? ''}`.toLowerCase()

  if (/pizza/.test(category)) return 'pizza'
  if (/empanada/.test(category)) return 'empanada'
  if (/(bebida|drink)/.test(category)) return 'bebida'
  if (/(postre|torta|helado|brownie|flan)/.test(category)) return 'postre'
  if (/(pasta|fideo|raviol|sorrentino|noqui)/.test(category)) return 'pasta'
  if (/(hamburguesa|burger)/.test(category)) return 'hamburguesa'
  if (/(carne|pollo|milanesa)/.test(category)) return 'carne'
  if (/(ensalada|veggie|vegetal|falafel|hummus)/.test(category)) return 'vegetal'

  if (/(pizza|muzza|mozzarella|fugazza|napolitana)/.test(fallback)) return 'pizza'
  if (/empanada/.test(fallback)) return 'empanada'
  if (/(bebida|agua|gaseosa|jugo|limonada|cerveza|vino|cafe|\bte\b)/.test(fallback)) {
    return 'bebida'
  }
  if (/(pasta|fideo|raviol|sorrentino|noqui)/.test(fallback)) return 'pasta'
  if (/(postre|torta|helado|brownie|flan)/.test(fallback)) return 'postre'
  if (/(ensalada|veggie|vegetal|falafel|hummus)/.test(fallback)) return 'vegetal'
  if (/(burger|hamburguesa)/.test(fallback)) return 'hamburguesa'
  if (/(carne|bife|filete|lomo|milanesa|pollo)/.test(fallback)) {
    return 'carne'
  }

  return 'comida'
}

function normalizeOptionEntry(option) {
  if (typeof option === 'string') {
    return {
      value: option,
      label: option,
      price: 0,
      quantity: 1,
      image: '',
      video: '',
      hasMedia: false,
      subtitle: '',
    }
  }

  return {
    value: String(option.value ?? option.label ?? ''),
    label: String(option.label ?? option.value ?? ''),
    price: Number(option.price ?? 0),
    quantity: Math.max(1, Number(option.quantity ?? 1)),
    image: option.image ?? '',
    video: option.video ?? '',
    hasMedia: Boolean(option.hasMedia ?? option.video ?? option.image),
    subtitle: option.subtitle ?? '',
  }
}

function buildProductOptionGroups(dish) {
  if (Array.isArray(dish?.optionGroups) && dish.optionGroups.length > 0) {
    return dish.optionGroups
  }

  return []
}

function isIncludedOptionGroup(group) {
  const key = slugify(`${group?.display ?? ''} ${group?.type ?? ''} ${group?.title ?? ''}`)
  return key.includes('included') || key.includes('incluye')
}

function getSelectableOptionGroups(groups = []) {
  return groups.filter((group) => !isIncludedOptionGroup(group))
}

function getIncludedOptionGroups(groups = []) {
  return groups.filter(isIncludedOptionGroup)
}

// --- Plan semanal -----------------------------------------------------------
// Algunos negocios (viandas, meal prep) venden un pack donde el cliente elige
// un producto para cada dia de la semana. Eso se modela con un grupo de
// opciones por dia (`kind: 'day'`), y se muestra como planificador en vez de
// como lista larga de chips.

const WEEKDAY_SEQUENCE = [
  { key: 'lunes', label: 'Lunes', short: 'Lun' },
  { key: 'martes', label: 'Martes', short: 'Mar' },
  { key: 'miercoles', label: 'Miercoles', short: 'Mie' },
  { key: 'jueves', label: 'Jueves', short: 'Jue' },
  { key: 'viernes', label: 'Viernes', short: 'Vie' },
  { key: 'sabado', label: 'Sabado', short: 'Sab' },
  { key: 'domingo', label: 'Domingo', short: 'Dom' },
]

function normalizeDayKey(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
}

function getGroupWeekday(group) {
  const explicit = normalizeDayKey(group?.day)
  const fromTitle = normalizeDayKey(group?.title)

  return (
    WEEKDAY_SEQUENCE.find((day) => day.key === explicit) ??
    WEEKDAY_SEQUENCE.find((day) => day.key === fromTitle) ??
    null
  )
}

function getWeeklyPlanDays(groups = []) {
  return groups
    .map((group) => {
      const weekday = getGroupWeekday(group)

      if (!weekday && String(group?.kind ?? '') !== 'day') {
        return null
      }

      return {
        group,
        weekday: weekday ?? {
          key: slugify(group.title),
          label: group.title,
          short: String(group.title).slice(0, 3),
        },
      }
    })
    .filter(Boolean)
}

// Un dia puede estar configurado como single (un plato) o multiple (varios).
// Estas dos funciones normalizan esa diferencia para que el planificador lea
// siempre una lista: sin esto, un grupo multiple guarda [] y `Boolean([])` es
// true, con lo cual los dias figuraban elegidos sin que el cliente eligiera.
function getDaySelectedValues(group, selections) {
  const value = selections?.[group.id]

  if (Array.isArray(value)) {
    return value.filter(Boolean)
  }

  return value ? [value] : []
}

// Precio de entrada de un pack: si el producto no tiene precio propio, sale de
// la vianda mas barata que se pueda elegir.
function getPlanStartingPrice(dish, days) {
  const base = dish.unitPrice ?? toNumericPrice(dish.price)

  if (base > 0) {
    return 0
  }

  const precios = days
    .flatMap((entry) => entry.group.options.map((option) => Number(option?.price || 0)))
    .filter((precio) => precio > 0)

  return precios.length ? Math.min(...precios) : 0
}

function getDaySelectedOptions(group, selections) {
  const values = getDaySelectedValues(group, selections)

  if (!values.length) {
    return []
  }

  const options = group.options.map(normalizeOptionEntry)
  return values.map((value) => options.find((option) => option.value === value)).filter(Boolean)
}

function WeeklyPlanDetail({
  dish,
  days,
  selections,
  onSelectOption,
  currencySymbol,
  extraTotal,
  quantity,
  onQuantityChange,
  onClose,
  onAdd,
  addDisabled,
  addLabel,
}) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [activeTag, setActiveTag] = useState('')

  const activeEntry = days[activeIndex] ?? days[0]
  const activeGroup = activeEntry.group
  const activeValues = getDaySelectedValues(activeGroup, selections)
  const activeIsMultiple = isGroupMultiple(activeGroup)
  const basePrice = dish.unitPrice ?? toNumericPrice(dish.price)

  const activeOptions = useMemo(
    () =>
      activeGroup.options.map((rawOption) => ({
        ...normalizeOptionEntry(rawOption),
        tag: String(rawOption?.tag ?? '').trim(),
      })),
    [activeGroup],
  )
  const tags = useMemo(() => {
    const unique = []
    activeOptions.forEach((option) => {
      if (option.tag && !unique.includes(option.tag)) {
        unique.push(option.tag)
      }
    })
    return unique
  }, [activeOptions])

  const visibleOptions = activeTag
    ? activeOptions.filter((option) => option.tag === activeTag)
    : activeOptions

  const chosenDays = days.filter((entry) => getDaySelectedValues(entry.group, selections).length)
  const missingRequired = days.filter(
    (entry) => entry.group.required && !getDaySelectedValues(entry.group, selections).length,
  )
  const progress = Math.round((chosenDays.length / days.length) * 100)

  function handlePick(option) {
    onSelectOption(activeGroup, option.value)
    setActiveTag('')

    // En un dia de seleccion multiple el cliente puede seguir sumando platos,
    // asi que no se avanza solo; en uno de un plato, si se acaba de elegir, se
    // salta al proximo dia que todavia no tiene nada.
    if (activeIsMultiple || activeValues.includes(option.value)) {
      return
    }

    const nextPending = days.findIndex(
      (entry, index) =>
        index > activeIndex && !getDaySelectedValues(entry.group, selections).length,
    )

    if (nextPending >= 0) {
      setActiveIndex(nextPending)
    }
  }

  return (
    <section className="weekly-plan">
      <header className="weekly-plan-head">
        <button type="button" className="floating-button light" onClick={onClose} aria-label="Volver">
          <IconBack />
        </button>
        <div className="weekly-plan-headline">
          <span className="weekly-plan-eyebrow">Arma tu semana</span>
          <h2>{conCortes(dish.name)}</h2>
        </div>
      </header>

      <div className="weekly-plan-progress">
        <div className="weekly-plan-progress-track">
          <span style={{ width: `${progress}%` }} />
        </div>
        <p>
          {missingRequired.length === 0
            ? chosenDays.length === days.length
              ? 'Semana completa'
              : `${chosenDays.length} de ${days.length} dias elegidos`
            : `${chosenDays.length} de ${days.length} dias · falta ${missingRequired[0].weekday.label.toLowerCase()}`}
        </p>
      </div>

      <nav className="weekly-plan-rail" aria-label="Dias de la semana">
        {days.map((entry, index) => {
          const elegidas = getDaySelectedValues(entry.group, selections).length
          const classes = [
            'weekly-plan-day',
            index === activeIndex ? 'active' : '',
            elegidas ? 'filled' : '',
            entry.group.required ? 'required' : 'optional',
          ]
            .filter(Boolean)
            .join(' ')

          return (
            <button
              key={entry.group.id}
              type="button"
              className={classes}
              onClick={() => {
                setActiveIndex(index)
                setActiveTag('')
              }}
              aria-current={index === activeIndex}
            >
              <span className="weekly-plan-day-short">{entry.weekday.short}</span>
              <span className="weekly-plan-day-state" aria-hidden="true">
                {elegidas > 1 ? `${elegidas}` : elegidas ? '✓' : entry.group.required ? '•' : '+'}
              </span>
            </button>
          )
        })}
      </nav>

      <div className="weekly-plan-body">
        <div className="weekly-plan-day-head">
          <h3>{activeEntry.weekday.label}</h3>
          <p>
            {activeGroup.required
              ? 'Elegi la vianda de este dia'
              : activeIsMultiple
                ? 'Día opcional: podés sumar más de una vianda'
                : 'Dia opcional: sumalo solo si lo necesitas'}
          </p>
        </div>

        {tags.length > 1 ? (
          <div className="weekly-plan-filters" role="tablist">
            <button
              type="button"
              className={activeTag ? '' : 'active'}
              onClick={() => setActiveTag('')}
            >
              Todas
            </button>
            {tags.map((tag) => (
              <button
                key={tag}
                type="button"
                className={activeTag === tag ? 'active' : ''}
                onClick={() => setActiveTag(tag)}
              >
                {tag}
              </button>
            ))}
          </div>
        ) : null}

        <div className="weekly-plan-grid">
          {visibleOptions.map((option) => {
            const isSelected = activeValues.includes(option.value)

            return (
              <button
                key={option.value}
                type="button"
                className={`weekly-plan-option ${isSelected ? 'selected' : ''}`}
                onClick={() => handlePick(option)}
              >
                <span className="weekly-plan-option-media">
                  {option.image ? <img src={option.image} alt="" loading="lazy" /> : null}
                  {isSelected ? (
                    <span className="weekly-plan-option-check" aria-hidden="true">
                      ✓
                    </span>
                  ) : null}
                </span>
                <span className="weekly-plan-option-body">
                  <strong>{option.label}</strong>
                  {option.subtitle ? <small>{option.subtitle}</small> : null}
                </span>
                <span className="weekly-plan-option-price">
                  {option.price > 0 ? `+${formatPrice(option.price, currencySymbol)}` : 'Incluida'}
                </span>
              </button>
            )
          })}
        </div>

        {!activeGroup.required && activeValues.length ? (
          <button
            type="button"
            className="weekly-plan-clear"
            onClick={() => activeValues.forEach((value) => onSelectOption(activeGroup, value))}
          >
            Quitar el {activeEntry.weekday.label.toLowerCase()}
          </button>
        ) : null}
      </div>

      <div className="weekly-plan-summary">
        <div className="weekly-plan-summary-head">
          <h3>Tu semana</h3>
          <div className="weekly-plan-quantity">
            <button
              type="button"
              onClick={() => onQuantityChange(Math.max(1, quantity - 1))}
              aria-label="Menos packs"
            >
              <IconMinus />
            </button>
            <span>{quantity}</span>
            <button type="button" onClick={() => onQuantityChange(quantity + 1)} aria-label="Mas packs">
              <IconPlus />
            </button>
          </div>
        </div>

        <ul>
          {days.map((entry, index) => {
            const elegidas = getDaySelectedOptions(entry.group, selections)
            const extraDelDia = elegidas.reduce((total, option) => total + Number(option.price || 0), 0)

            return (
              <li key={entry.group.id} className={elegidas.length ? 'filled' : ''}>
                <button
                  type="button"
                  onClick={() => {
                    setActiveIndex(index)
                    setActiveTag('')
                  }}
                >
                  <span className="weekly-plan-summary-day">{entry.weekday.label}</span>
                  <span className="weekly-plan-summary-dish">
                    {elegidas.length
                      ? elegidas.map((option) => option.label).join(' + ')
                      : entry.group.required
                        ? 'Sin elegir'
                        : 'Sin vianda'}
                  </span>
                  {extraDelDia > 0 ? (
                    <span className="weekly-plan-summary-price">
                      +{formatPrice(extraDelDia, currencySymbol)}
                    </span>
                  ) : null}
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      <footer className="weekly-plan-footer">
        <div className="weekly-plan-total">
          <span>Total</span>
          <strong>{formatPrice((basePrice + extraTotal) * quantity, currencySymbol)}</strong>
        </div>
        <button type="button" className="weekly-plan-add" disabled={addDisabled} onClick={onAdd}>
          {addLabel}
        </button>
      </footer>
    </section>
  )
}

function getGroupSelectionLimit(group) {
  if (group.selection === 'multiple') {
    if (group.maxSelect && Number(group.maxSelect) > 0) {
      return Number(group.maxSelect)
    }
    if (group.selectionLimit && Number(group.selectionLimit) > 0) {
      return Number(group.selectionLimit)
    }
    return null
  }

  if (group.selectionLimit && Number(group.selectionLimit) > 1) {
    return Number(group.selectionLimit)
  }

  return 1
}

function isGroupMultiple(group) {
  const limit = getGroupSelectionLimit(group)
  return group.selection === 'multiple' || (typeof limit === 'number' && limit > 1)
}

function buildInitialSelections(groups) {
  return Object.fromEntries(
    groups.map((group) => {
      if (isGroupMultiple(group)) {
        return [group.id, []]
      }

      return [group.id, '']
    }),
  )
}

function buildSelectionSummary(groups, selections) {
  return groups
    .map((group) => {
      const value = selections[group.id]
      const options = group.options.map(normalizeOptionEntry)

      if (Array.isArray(value)) {
        if (group.kind === 'cantidades') {
          return value.length ? `${group.title}: ${[...new Set(value)].map((entry) =>
            `${value.filter((v) => v === entry).length}× ${options.find((o) => o.value === entry)?.label ?? entry}`
          ).join(', ')}` : null
        }
        const labels = value
          .map((entry) => options.find((option) => option.value === entry)?.label ?? entry)
          .filter(Boolean)
        return labels.length ? `${group.title}: ${labels.join(', ')}` : null
      }

      const label = options.find((option) => option.value === value)?.label ?? value
      return label ? `${group.title}: ${label}` : null
    })
    .filter(Boolean)
    .join(' | ')
}

// Lo que una opcion le cambia al precio. Puede restar: la milanesa Junior sale
// $3.500 menos que la XL, que es el precio del producto.
function formatearDiferencia(precio, currencySymbol) {
  return precio < 0 ? `-${formatPrice(-precio, currencySymbol)}` : formatPrice(precio, currencySymbol)
}

function getOptionPrice(group, optionLabel) {
  const option = group.options.map(normalizeOptionEntry).find((entry) => entry.value === optionLabel)

  if (!option) {
    return 0
  }

  return Number(option.price || 0)
}

function calculateSelectionsExtraTotal(groups, selections) {
  return groups.reduce((total, group) => {
    const value = selections[group.id]

    if (Array.isArray(value)) {
      return (
        total +
        value.reduce((groupTotal, optionLabel) => groupTotal + getOptionPrice(group, optionLabel), 0)
      )
    }

    return total + (value ? getOptionPrice(group, value) : 0)
  }, 0)
}

function isSelectionValid(group, value) {
  if (isGroupMultiple(group)) {
    const selectedCount = Array.isArray(value) ? value.length : 0
    const selectionLimit = getGroupSelectionLimit(group)
    const min = Number(group.minSelect || (group.required ? 1 : 0))
    const max = typeof selectionLimit === 'number' ? selectionLimit : null

    if (group.required && selectedCount < Math.max(1, min)) {
      return false
    }

    if (selectedCount < min) {
      return false
    }

    if (max && selectedCount > max) {
      return false
    }

    return true
  }

  if (group.required) {
    return Boolean(value)
  }

  return true
}

function areSelectionsValid(groups, selections) {
  return groups.every((group) => (
    (group.kind !== 'cantidades' || group.cantidadObjetivo > 0)
    && isSelectionValid(group, selections[group.id])
  ))
}

function getDetailNote(dish) {
  const kind = getProductKind(dish)
  const text = `${dish.categoryLabel ?? ''} ${dish.name ?? ''} ${dish.description ?? ''}`.toLowerCase()

  if (/(bucket|box|combo|duo|familiar|individual|maxi)/.test(text)) {
    return 'Vamos a enviar tu combo con la guarnición y las salsas que elijas.'
  }

  if (kind === 'carne') {
    return 'Vamos a enviar tu punto de cocción y los acompañamientos tal como los elegiste.'
  }

  if (kind === 'hamburguesa') {
    return 'Vamos a preparar tu burger con el punto, combo y extras que elegiste.'
  }

  if (kind === 'bebida') {
    return 'Tu preferencia de temperatura y extras se suma al pedido.'
  }

  if (kind === 'pizza') {
    return 'Vamos a preparar tu pizza con el tamaño, la masa y extras que elegiste.'
  }

  if (kind === 'empanada') {
    return 'Vamos a enviar tus empanadas con la salsa y cocción elegidas.'
  }

  return 'Las preferencias que elijas se guardan en el detalle del pedido.'
}

function buildWhatsappNumberPreview(phone) {
  if (String(phone ?? '').startsWith('menu-sin-telefono-')) {
    return 'WhatsApp del chat'
  }

  const digits = String(phone ?? '').replace(/\D/g, '')
  return digits ? `+${digits}` : ''
}

function getFavoriteProductFromOrders(orders) {
  const productTotals = new Map()

  orders.forEach((order) => {
    const items = Array.isArray(order.items) ? order.items : []

    items.forEach((item) => {
      const name = String(item.name ?? '').trim()

      if (!name) return

      const key = name.toLowerCase()
      const current = productTotals.get(key) ?? { name, quantity: 0 }
      productTotals.set(key, {
        name: current.name,
        quantity: current.quantity + Math.max(1, Number(item.quantity ?? 1)),
      })
    })
  })

  return [...productTotals.values()].sort((first, second) => second.quantity - first.quantity)[0] ?? null
}

// Favoritos del cliente. Viven en SU telefono y por cuenta: marcar un pan en
// la panaderia no tiene por que aparecer en la pizzeria de al lado. No van al
// servidor porque no hay con que identificar a quien mira el menu: recien se
// sabe quien es cuando deja el telefono al pedir.
const CLAVE_FAVORITOS = 'capta:favoritos'

function leerFavoritos(almacen, cuenta) {
  try {
    const crudo = almacen?.getItem(`${CLAVE_FAVORITOS}:${cuenta}`)
    const lista = crudo ? JSON.parse(crudo) : []
    return Array.isArray(lista) ? lista.filter(Boolean).map(String) : []
  } catch {
    return []
  }
}

function guardarFavoritos(almacen, cuenta, lista) {
  try {
    almacen?.setItem(`${CLAVE_FAVORITOS}:${cuenta}`, JSON.stringify(lista))
  } catch {
    // Navegacion privada o almacenamiento bloqueado: los favoritos duran lo
    // que la visita, que es mejor que romper el menu.
  }
}

function openWhatsappOrderChat(url, targetWindow) {
  if (!url) {
    if (targetWindow && !targetWindow.closed) {
      targetWindow.close()
    }

    return
  }

  if (targetWindow && !targetWindow.closed) {
    targetWindow.location.href = url
    targetWindow.focus()
    return
  }

  const opened = window.open(url, '_blank', 'noopener,noreferrer')

  if (!opened) {
    window.location.href = url
  }
}

const socialLinkDefinitions = [
  { key: 'instagram', label: 'Instagram', icon: IconInstagram },
  { key: 'facebook', label: 'Facebook', icon: IconFacebook },
  { key: 'tiktok', label: 'TikTok', icon: IconTiktok },
  { key: 'whatsapp', label: 'WhatsApp', icon: IconWhatsapp },
  { key: 'website', label: 'Web', icon: IconWebsite },
]

function normalizeSocialUsername(value) {
  return String(value ?? '')
    .trim()
    .replace(/^@+/, '')
    .replace(/^\/+|\/+$/g, '')
}

function normalizeSocialUrl(key, value) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw)) return raw

  if (key === 'instagram') {
    const username = normalizeSocialUsername(raw)
    return username ? `https://instagram.com/${encodeURIComponent(username)}` : ''
  }

  if (key === 'tiktok') {
    const username = normalizeSocialUsername(raw)
    return username ? `https://www.tiktok.com/@${encodeURIComponent(username)}` : ''
  }

  if (key === 'facebook') {
    const username = normalizeSocialUsername(raw)
    return username ? `https://facebook.com/${encodeURIComponent(username)}` : ''
  }

  if (key === 'whatsapp') {
    const digits = raw.replace(/\D/g, '')
    return digits ? `https://wa.me/${digits}` : ''
  }

  if (key === 'website') {
    return `https://${raw.replace(/^\/+/, '')}`
  }

  return ''
}

function getMenuSocialLinks(presentation) {
  const rawLinks = presentation?.theme?.socialLinks
  const links = rawLinks && typeof rawLinks === 'object' && !Array.isArray(rawLinks) ? rawLinks : {}

  return socialLinkDefinitions
    .map((definition) => {
      const href = normalizeSocialUrl(definition.key, links[definition.key])
      return href ? { ...definition, href } : null
    })
    .filter(Boolean)
}

function renderDetailOptionMedia(option, presentation) {
  const entry = normalizeOptionEntry(option)

  if (entry.video) {
    return (
      <video
        src={getVideoFrameSrc(entry.video)}
        preload="auto"
        autoPlay={shouldAutoplayVideoPreview(presentation)}
        muted={presentation.preview?.mutedVideos ?? true}
        loop={shouldAutoplayVideoPreview(presentation)}
        playsInline
      />
    )
  }

  if (entry.image) {
    return <img src={entry.image} alt={entry.label} />
  }

  return null
}

function getHostOptionKind(group) {
  const key = slugify(group.id || group.title || '')

  if (key.includes('salsa')) return 'sauce'
  if (key.includes('bebida')) return 'drink'
  if (key.includes('guarnicion') || key.includes('acompa')) return 'side'
  return 'default'
}

function buildCartRecommendations(cartItems, allItems) {
  const cartIds = new Set(cartItems.map((item) => item.id))
  const cartCategories = new Set(cartItems.map((item) => item.categoryLabel).filter(Boolean))

  const crossSell = allItems.filter(
    (item) => !cartIds.has(item.id) && !cartCategories.has(item.categoryLabel),
  )
  const sameFlow = allItems.filter((item) => !cartIds.has(item.id))

  return (crossSell.length ? crossSell : sameFlow).slice(0, 4)
}

function findPairingProduct(allItems, cartItems, matchers) {
  const cartIds = new Set(cartItems.map((item) => item.id))

  return allItems.find((item) => {
    if (cartIds.has(item.id)) return false

    const text = slugify(`${item.categoryLabel ?? ''} ${item.name ?? ''} ${item.description ?? ''}`)
    return matchers.some((matcher) => text.includes(matcher))
  })
}

function buildCartPairingSuggestions(cartItems, allItems) {
  const text = cartItems
    .map((item) => `${item.categoryLabel ?? ''} ${item.name ?? ''} ${item.notes ?? ''}`.toLowerCase())
    .join(' ')

  const suggestions = []

  if (/(carne|bife|filete|lomo|burger|hamburguesa|milanesa|pollo)/.test(text)) {
    suggestions.push(
      ['papa', 'papas', 'frita', 'fries'],
      ['ensalada'],
      ['gaseosa', 'coca', 'sprite', 'fanta', 'bebida', 'agua'],
    )
  }

  if (/pizza/.test(text)) {
    suggestions.push(
      ['faina'],
      ['dip', 'salsa'],
      ['limonada', 'bebida'],
    )
  }

  if (/(pasta|raviol|sorrentino|fideo|ñoqui|noqui)/.test(text)) {
    suggestions.push(
      ['queso'],
      ['pan-de-ajo', 'ajo'],
      ['tonica', 'bebida', 'agua'],
    )
  }

  if (/(postre|torta|helado|brownie|flan)/.test(text)) {
    suggestions.push(
      ['cafe'],
      ['agua-con-gas', 'agua'],
    )
  }

  if (!suggestions.length) {
    suggestions.push(
      ['bebida', 'gaseosa', 'coca', 'sprite', 'agua'],
      ['postre', 'torta', 'helado', 'brownie', 'flan'],
      ['salsa', 'dip'],
    )
  }

  const uniqueProducts = new Map()

  suggestions.forEach((matchers) => {
    const product = findPairingProduct(allItems, cartItems, matchers)
    if (product) uniqueProducts.set(product.id, product)
  })

  return [...uniqueProducts.values()].slice(0, 4)
}

function getGelatoFormats() {
  return [
    {
      id: 'kilo',
      title: 'Helado por kilo',
      description: 'Elegi tu tamano y combina tus sabores favoritos.',
      accent: '#ff5a92',
      tint: '#ffe8f0',
      icon: '⚖',
      image: '/gelato/hero-kilo.png',
      video: '/gelato/hero-kilo.mp4',
      action: 'Abrir formato',
      enabled: true,
    },
    {
      id: 'conos',
      title: 'Conos y copas',
      description: 'Clasicos, irresistibles y perfectos para cualquier momento.',
      accent: '#b96ed8',
      tint: '#f4eaff',
      icon: '🍦',
      image: '/gelato/hero-cone.png',
      secondaryImage: '/gelato/hero-copa.png',
      action: 'Abrir formato',
      enabled: true,
    },
    {
      id: 'promos',
      title: 'Promos y combos',
      description: 'Descubri nuestras promociones y ahorra mas.',
      accent: '#ff9e1b',
      tint: '#fff5dc',
      icon: '✨',
      image: '/gelato/hero-promos.png',
      action: 'Abrir formato',
      enabled: true,
    },
  ]
}

function getGelatoFlavorAsset(flavorName) {
  const key = slugify(flavorName ?? '')

  if (key.includes('frut') || key.includes('fresa') || key.includes('frutilla')) {
    return '/gelato/flavor-fresa.png'
  }

  if (key.includes('cookie') || key.includes('oreo') || key.includes('cream')) {
    return '/gelato/flavor-cookies.png'
  }

  if (key.includes('menta')) {
    return '/gelato/flavor-menta.png'
  }

  if (key.includes('vainilla') || key.includes('americana') || key.includes('crema')) {
    return '/gelato/flavor-vainilla.png'
  }

  return '/gelato/flavor-chocolate.png'
}

function getPizzeriaDishTitle(item) {
  return String(item?.name ?? '')
    .replace(/^pizza\s+/i, '')
    .replace(/^empanada\s+/i, '')
    .replace(/^hamburguesa\s+/i, '')
    .trim()
}

// La barra de esta plantilla solo conocia pizzas, empanadas, bebidas y postres;
// el resto caia en la bandeja generica y una carta amplia quedaba con la misma
// figura repetida. Se busca de arriba hacia abajo, asi que lo mas especifico va
// primero.
const ICONOS_DE_CATEGORIA_PIZZERIA = [
  [/pizza/, IconPizzaOutline],
  [/empanada/, IconEmpanada],
  [/bebida|trago|vino|cerveza/, IconDrink],
  [/postre|helado/, IconDessert],
  [/torta|cheesecake|brownie/, IconTorta],
  // Antes que las minutas: "lomito" tiene adentro "lomo".
  [/sandwich|lomito|baguette|pebete/, IconKikaSandwich],
  [/hamburgues|burger/, IconBurger],
  [/minuta|milanesa|bife|lomo|carne|parrilla|pollo/, IconSteak],
  [/pasta|noqui|sorrentino|ravioles|tallarines|canelones/, IconPasta],
  [/papa|fritas/, IconFries],
  [/ensalada/, IconKikaSalad],
  [/kids|nino|infantil|menu-chico/, IconDrumstick],
  // Varios bocados en una tabla: se distingue del bol de ensaladas y pastas.
  [/tapeo|picada|entrada|compartir|para-picar/, IconGrilla],
  [/guarnicion|adicional/, IconSideDish],
]

function getPizzeriaCategoryIcon(label) {
  const key = slugify(label)
  if (isPromoCategoryLabel(label)) return IconTicket

  const encontrado = ICONOS_DE_CATEGORIA_PIZZERIA.find(([patron]) => patron.test(key))
  return encontrado ? encontrado[1] : IconServe
}

function getPizzeriaCategoryLabel(label) {
  const key = slugify(label)
  if (key.includes('pizza')) return 'Pizzas'
  if (key.includes('empanada')) return 'Empanadas'
  if (isPromoCategoryLabel(label)) return 'Promos'
  if (key.includes('bebida')) return 'Bebidas'
  if (key.includes('postre')) return 'Postres'
  return label
}

function shouldShowPizzeriaCategory(category) {
  const key = slugify(category.label)
  return !key.includes('hamburgues') && !key.includes('burger')
}

function getPizzeriaOrderedCategories(categories) {
  // Si el local eligio el orden desde el dashboard, manda ese: viene resuelto
  // del backend. El orden de abajo es el de una pizzeria (y esconde las
  // hamburguesas), que en una carta amplia no corresponde.
  if (categories.some((category) => category?.ordenElegido)) {
    return categories
  }

  const order = ['pizza', 'empanada', 'promo', 'oferta', 'descuento', 'bebida', 'postre']

  return categories.filter(shouldShowPizzeriaCategory).sort((left, right) => {
    const leftKey = slugify(left.label)
    const rightKey = slugify(right.label)
    const leftIndex = order.findIndex((token) => leftKey.includes(token))
    const rightIndex = order.findIndex((token) => rightKey.includes(token))

    return (leftIndex === -1 ? 99 : leftIndex) - (rightIndex === -1 ? 99 : rightIndex)
  })
}

function getBurgerCategoryLabel(label) {
  const key = slugify(label)
  if (key.includes('hamburgues') || key.includes('burger')) return 'Hamburguesas'
  if (isPromoCategoryLabel(label)) return 'Promos'
  if (key.includes('combo')) return 'Combos'
  if (key.includes('entrada') || key.includes('papa')) return 'Entradas'
  if (key.includes('bebida')) return 'Bebidas'
  if (key.includes('postre')) return 'Postres'
  return label
}

// getBurgerCategoryLabel simplifica nombres largos ("Bebida con alcohol" ->
// "Bebidas") pensado para cartas chicas de hamburgueseria. En una carta mas
// amplia (pizzeria, bar) dos categorias reales distintas pueden colapsar al
// mismo texto simplificado ("Bebidas" y "Bebidas con alcohol" -> ambas
// "Bebidas"), dejando dos chips identicos e indistinguibles. Si el nombre
// simplificado de una categoria coincide con el de otra categoria real de la
// misma cuenta, se muestra el nombre real en vez del simplificado.
function getBurgerCategoryChipLabel(category, allCategories) {
  const simplified = getBurgerCategoryLabel(category.label)
  const collides = allCategories.some(
    (other) => other.id !== category.id && getBurgerCategoryLabel(other.label) === simplified,
  )

  return collides ? category.label : simplified
}

function getBurgerCategoryIcon(label) {
  const key = slugify(label)
  if (key.includes('hamburgues') || key.includes('burger')) return IconBurger
  if (isPromoCategoryLabel(label)) return IconTicket
  if (key.includes('combo')) return IconBurger
  if (key.includes('entrada') || key.includes('papa')) return IconFries
  if (key.includes('bebida')) return IconDrink
  if (key.includes('postre')) return IconDessert
  return IconServe
}

function getBurgerDishParts(item, { marcaPropia = false } = {}) {
  const name = String(item?.name ?? '').replace(/^hamburguesa\s+/i, '').trim()
  const words = name.split(/\s+/).filter(Boolean)

  if (words.length <= 1) {
    // "Clasica" completa el nombre de una hamburgueseria ("Brasa Clasica").
    // En un local con marca propia es un apellido inventado: una pizza
    // "Anchoas" salia "Anchoas Clasica".
    return [name || 'Brasa', marcaPropia ? '' : 'Clasica']
  }

  return [words.slice(0, -1).join(' '), words.at(-1)]
}

function getBlueBurgerTitle(item) {
  return (
    String(item?.name ?? '')
      .replace(/^hamburguesa\s+/i, '')
      .replace(/\s+burger$/i, '')
      .trim() || 'Clasica Burger'
  )
}

function getHostCategoryLabel(label) {
  const key = slugify(label)
  if (isPromoCategoryLabel(label)) return 'Promos'
  if (key.includes('combo')) return 'Combos'
  if (key.includes('pollo')) return 'Pollo frito'
  if (key.includes('hamburgues') || key.includes('burger')) return 'Burgers'
  if (key.includes('guarnicion') || key.includes('papa') || key.includes('acompa')) return 'Guarniciones'
  if (key.includes('bebida')) return 'Bebidas'
  if (key.includes('extra') || key.includes('salsa')) return 'Extras'
  return label
}

function getHostCategoryIcon(label) {
  const key = slugify(label)
  if (isPromoCategoryLabel(label)) return HostIconFlame
  if (key.includes('combo')) return HostIconFlame
  if (key.includes('pollo')) return HostIconDrumstick
  if (key.includes('hamburgues') || key.includes('burger')) return HostIconBurger
  if (key.includes('guarnicion') || key.includes('papa') || key.includes('acompa')) return HostIconFries
  if (key.includes('bebida')) return HostIconDrink
  if (key.includes('extra') || key.includes('salsa')) return HostIconPlusCircle
  return HostIconCloche
}

function getHostOrderedCategories(categories) {
  const order = ['promo', 'oferta', 'descuento', 'combo', 'pollo', 'hamburgues', 'burger', 'guarnicion', 'papa', 'bebida', 'extra', 'salsa']

  return [...categories].sort((left, right) => {
    const leftKey = slugify(left.label)
    const rightKey = slugify(right.label)
    const leftIndex = order.findIndex((token) => leftKey.includes(token))
    const rightIndex = order.findIndex((token) => rightKey.includes(token))

    return (leftIndex === -1 ? 99 : leftIndex) - (rightIndex === -1 ? 99 : rightIndex)
  })
}

function getHostSectionSubtitle(label) {
  const key = slugify(label)
  if (isPromoCategoryLabel(label)) return 'Promos especiales para aprovechar hoy'
  if (key.includes('combo')) return 'Lo mejor para compartir (o no)'
  if (key.includes('pollo')) return 'Crujiente real, recien hecho para vos'
  if (key.includes('hamburgues') || key.includes('burger')) return 'Burgers con actitud y mucho sabor'
  if (key.includes('guarnicion') || key.includes('papa') || key.includes('acompa')) {
    return 'El acompanamiento ideal para sumar al pedido'
  }
  if (key.includes('bebida')) return 'El complemento perfecto para cada combo'
  if (key.includes('extra') || key.includes('salsa')) return 'Salsas y extras para llevar el combo mas lejos'
  return 'Todo el sabor de la casa listo para pedir'
}

function shouldUseHostCategorySet(accountId, templateId, categories = []) {
  if (templateId === 'host') {
    return true
  }

  if (templateId !== 'burger') {
    return false
  }

  const normalizedAccountId = slugify(accountId || '')

  if (
    normalizedAccountId === 'host' ||
    normalizedAccountId === 'host-demo' ||
    normalizedAccountId.startsWith('host-')
  ) {
    return true
  }

  const keys = categories.map((category) => slugify(category.label))
  return keys.some((key) => key.includes('pollo')) && keys.some((key) => key.includes('salsa'))
}

function getHostBadgeText(item, index, categoryLabel) {
  const nameKey = slugify(item?.name ?? '')
  const categoryKey = slugify(categoryLabel ?? '')

  if (index === 0) return 'Mas elegido'
  if (nameKey.includes('duo') || nameKey.includes('para-2')) return 'Para 2'
  if (nameKey.includes('individual') || nameKey.includes('para-1')) return 'Para 1'
  if (nameKey.includes('familiar') || nameKey.includes('maxi')) return 'Maxi Host'
  if (categoryKey.includes('burger') || categoryKey.includes('hamburgues')) return 'Host burger'
  if (categoryKey.includes('bebida')) return 'Bien fria'
  return 'Host'
}

function getHostDisplayTitle(item) {
  return String(item?.name ?? 'Combo Host').replace(/^combo\s+/i, 'Combo ').trim() || 'Combo Host'
}

function HostMediaPlaceholder() {
  return (
    <div className="host-dish-placeholder" aria-hidden="true">
      <IconDrumstick />
    </div>
  )
}

function getSaborPampaCategoryMeta(label) {
  const key = slugify(label)

  if (isPromoCategoryLabel(label)) {
    return { label: 'Promos', icon: IconSpark, tone: 'promo' }
  }

  if (key.includes('sugerencia') || key.includes('chef')) {
    return { label, icon: IconChefHat, tone: 'chef' }
  }

  if (key.includes('sandwich')) {
    return { label, icon: IconKikaSandwich, tone: 'sandwich' }
  }

  if (key.includes('para-pedir') || key.includes('pedido') || key.includes('combo')) {
    return { label: 'Para pedir', icon: IconCart, tone: 'pedido' }
  }

  if (key.includes('hamburgues') || key.includes('burger')) {
    return { label, icon: IconBurger, tone: 'burger' }
  }

  // "Craft Dog", "Panchos", "Hot dogs": todos lo mismo.
  if (key.includes('pancho') || key.includes('hot-dog') || key.includes('hotdog') || key.includes('dog') || key.includes('salchich')) {
    return { label, icon: IconPancho, tone: 'pancho' }
  }

  if (key.includes('kids') || key.includes('ninos') || key.includes('infantil') || key.includes('peque')) {
    return { label, icon: IconKids, tone: 'kids' }
  }

  if (key.includes('tapeo') || key.includes('tapas') || key.includes('picada') || key.includes('tabla') || key.includes('compartir')) {
    return { label, icon: IconTapeo, tone: 'tapeo' }
  }

  if (key.includes('empanada')) {
    return { label, icon: IconEmpanada, tone: 'empanada' }
  }

  if (key.includes('milanesa')) {
    return { label, icon: IconMilanesa, tone: 'milanesa' }
  }

  if (key.includes('suprema')) {
    return { label, icon: IconDrumstick, tone: 'pollo' }
  }

  if (key.includes('carne')) {
    return { label, icon: IconSteak, tone: 'carne' }
  }

  if (key.includes('pollo')) {
    return { label, icon: IconDrumstick, tone: 'pollo' }
  }

  if (key.includes('pasta')) {
    return { label, icon: IconPasta, tone: 'pasta' }
  }

  if (key.includes('pizza') || key.includes('fugazzeta') || key.includes('fugazza')) {
    return { label, icon: IconPizzaOutline, tone: 'pizza' }
  }

  if (key.includes('calzon')) {
    return { label, icon: IconEmpanada, tone: 'empanada' }
  }

  if (key.includes('helado')) {
    return { label, icon: IconDessert, tone: 'helado' }
  }

  if (key.includes('tarta')) {
    return { label, icon: IconTart, tone: 'tarta' }
  }

  if (key.includes('tortilla') || key.includes('omelette')) {
    return { label, icon: IconOmelette, tone: 'omelette' }
  }

  if (key.includes('ensalada')) {
    return { label, icon: IconKikaSalad, tone: 'ensalada' }
  }

  if (key.includes('guarnicion') || key.includes('acompan')) {
    return { label, icon: IconSideDish, tone: 'guarnicion' }
  }

  if (key.includes('papa')) {
    return { label, icon: IconFries, tone: 'papa' }
  }

  if (key.includes('salsa')) {
    return { label, icon: IconSauce, tone: 'salsa' }
  }

  if (key.includes('postre') || key.includes('dulce')) {
    return { label, icon: IconKikaCake, tone: 'postre' }
  }

  if (key.includes('bebida')) {
    return { label, icon: HostIconDrink, tone: 'bebida' }
  }

  if (key.includes('verdura') || key.includes('vegetal')) {
    return { label, icon: IconKikaLeaf, tone: 'verdura' }
  }

  return { label, icon: IconServe, tone: 'default' }
}

function getSaborPampaSectionSubtitle(label, sinGenerico = false) {
  const key = slugify(label)

  if (isPromoCategoryLabel(label)) return 'Opciones destacadas para pedir hoy.'
  if (key.includes('empanada')) return 'Masa casera, rellenos abundantes y mucho sabor.'
  if (key.includes('sandwich')) return 'Pan fresco, sabores caseros y combinaciones generosas.'
  if (key.includes('burger') || key.includes('hamburgues')) return 'Burgers con identidad de casa.'
  if (key.includes('ensalada')) return 'Frescas, completas y listas para acompañar.'
  // Un kiosco o un super no sirven "platos caseros": su cuenta apaga la frase.
  return sinGenerico ? '' : 'Platos caseros preparados para volver.'
}

function shouldShowSaborPampaBulkActions(item) {
  const key = slugify(`${item?.categoryLabel ?? ''} ${item?.name ?? ''}`)

  return key.includes('empanada') || (key.includes('sandwich') && key.includes('miga'))
}

function getSaborPampaBadgeText(item, index, categoryLabel) {
  const itemKey = slugify(item?.name ?? '')
  const categoryKey = slugify(categoryLabel ?? '')

  if (isDailyMenuCategoryLabel(categoryLabel)) return categoryLabel
  if (isDailyMenuItem({ ...item, categoryLabel })) return item?.nombreMenuDelDia || 'Menu del dia'
  if (isPromoCategoryLabel(categoryLabel) || itemKey.includes('promo')) return 'Promo'
  if (index === 0) return 'Recomendado'
  if (itemKey.includes('combo')) return 'Combo'
  if (categoryKey.includes('empanada')) return 'Casero'
  return ''
}

function isDarkSolidColor(value) {
  const raw = String(value ?? '').trim()
  const match = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)

  if (!match) {
    return false
  }

  const hex = match[1].length === 3
    ? match[1].split('').map((digit) => digit + digit).join('')
    : match[1]
  const red = Number.parseInt(hex.slice(0, 2), 16)
  const green = Number.parseInt(hex.slice(2, 4), 16)
  const blue = Number.parseInt(hex.slice(4, 6), 16)
  const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255

  return luminance < 0.18
}

function isHostLikeAccount(accountId, templateId) {
  const accountKey = slugify(accountId ?? '')
  return templateId === 'host' || accountKey === 'host' || accountKey.startsWith('host-')
}

function getThemeBackground(theme, templateId, accountId) {
  if (isHostLikeAccount(accountId, templateId) && isDarkSolidColor(theme.background)) {
    return '#000000'
  }

  return theme.background
}

function getMenuPageBackground(theme, templateId, accountId) {
  if (theme.pageBackground) {
    return isHostLikeAccount(accountId, templateId) && isDarkSolidColor(theme.pageBackground)
      ? '#000000'
      : theme.pageBackground
  }

  const background = getThemeBackground(theme, templateId, accountId)

  if (isDarkSolidColor(background)) {
    return background
  }

  return `linear-gradient(180deg, ${theme.surfaceAlt} 0%, ${background} 100%)`
}

function getPresentationStyles(presentation, accountId) {
  const theme = presentation.theme
  const templateId = presentation.template ?? presentation.layout
  const forceHostBlack = isHostLikeAccount(accountId, templateId)
  const contentBackground =
    forceHostBlack && isDarkSolidColor(theme.contentBackground)
      ? '#000000'
      : theme.contentBackground

  return {
    '--menu-page-background': getMenuPageBackground(theme, templateId, accountId),
    '--theme-bg': getThemeBackground(theme, templateId, accountId),
    '--theme-surface': theme.surface,
    '--theme-surface-alt': theme.surfaceAlt,
    '--theme-text': theme.text,
    '--theme-muted': theme.muted,
    '--theme-primary': theme.primary,
    '--theme-primary-text': theme.primaryText,
    '--theme-accent': theme.accent,
    '--theme-border': theme.border,
    '--theme-shadow': theme.shadow,
    '--font-display': `"${theme.displayFont}", serif`,
    '--font-body': `"${theme.bodyFont}", sans-serif`,
    '--custom-hero-background': theme.heroBackground || undefined,
    // Color de los iconos sobre la cabecera (los sellos de panaderia): con una
    // marca gris sobre fondo oscuro, el color de la marca no se ve.
    '--custom-hero-accent': theme.heroAccent || undefined,
    '--custom-hero-radius': theme.heroRadius || undefined,
    '--custom-hero-min-height': theme.heroMinHeight || undefined,
    '--custom-header-object-fit': theme.headerObjectFit || undefined,
    '--custom-content-background': contentBackground || undefined,
    '--custom-category-bg': theme.categoryBackground || undefined,
    '--custom-category-active-bg': theme.categoryActiveBackground || undefined,
    '--custom-category-text': theme.categoryText || undefined,
    '--custom-category-active-text': theme.categoryActiveText || undefined,
    '--custom-category-border': theme.categoryBorder || undefined,
    '--custom-category-radius': theme.categoryRadius || undefined,
    '--custom-card-bg': theme.cardBackground || undefined,
    '--custom-card-text': theme.cardText || undefined,
    '--custom-card-muted': theme.cardMuted || undefined,
    // El nombre del plato. El CSS ya lo esperaba pero nadie lo definia, asi que
    // caia en el color del precio y el nombre y el precio salian iguales.
    '--custom-card-title': theme.cardTitle || undefined,
    '--custom-card-price': theme.cardPrice || undefined,
    '--custom-card-border': theme.cardBorder || undefined,
    '--custom-card-radius': theme.cardRadius || undefined,
    '--custom-card-shadow': theme.cardShadow || undefined,
    '--custom-product-image-height': theme.productImageHeight || undefined,
    '--custom-add-bg': theme.addButtonBackground || undefined,
    '--custom-add-text': theme.addButtonText || undefined,
  }
}

function shouldRenderPreviewVideo(item, presentation) {
  return Boolean(
    item.video && presentation.preview?.productMedia !== 'image-only',
  )
}

function shouldAutoplayVideoPreview(presentation) {
  return presentation.preview?.productMedia !== 'image-only'
}

function shouldForceVideoPreviewForBurgerHost(accountId, templateId, categories = []) {
  return shouldUseHostCategorySet(accountId, templateId, categories)
}

function HeroImageSlider({ images, video, imageClassName, alt, placeholderClassName, usePoster = true }) {
  const safeImages = normalizeImageList(images)
  const safeVideo = String(video ?? '').trim()
  const [activeIndex, setActiveIndex] = useState(0)
  const visibleIndex = safeImages.length ? activeIndex % safeImages.length : 0

  useEffect(() => {
    if (safeVideo || safeImages.length <= 1) return undefined

    const intervalId = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % safeImages.length)
    }, 4500)

    return () => window.clearInterval(intervalId)
  }, [safeImages.length, safeVideo])

  if (safeVideo) {
    return (
      <div className="hero-image-slider hero-video-shell" data-video="true">
        <video
          className={`${imageClassName} hero-slider-video is-active`}
          src={getVideoFrameSrc(safeVideo)}
          poster={usePoster ? safeImages[0] : undefined}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-label={alt}
        />
      </div>
    )
  }

  if (!safeImages.length) {
    return placeholderClassName ? <div className={placeholderClassName} aria-hidden="true" /> : null
  }

  return (
    <div className="hero-image-slider" data-slider={safeImages.length > 1 ? 'true' : 'false'}>
      {safeImages.map((image, index) => (
        <img
          key={image}
          className={`${imageClassName} hero-slider-image ${index === visibleIndex ? 'is-active' : ''}`}
          src={image}
          alt={alt}
        />
      ))}
      {safeImages.length > 1 ? (
        <div className="hero-slider-dots" aria-hidden="true">
          {safeImages.map((image, index) => (
            <span key={image} className={index === visibleIndex ? 'is-active' : ''} />
          ))}
        </div>
      ) : null}
    </div>
  )
}

function HeaderVideo({ src, className = '', poster, label }) {
  const safeSrc = String(src ?? '').trim()

  if (!safeSrc) {
    return null
  }

  return (
    <video
      className={className}
      src={getVideoFrameSrc(safeSrc)}
      poster={poster}
      autoPlay
      muted
      loop
      playsInline
      preload="metadata"
      aria-label={label}
    />
  )
}

function hasProductMedia(item) {
  return Boolean(item?.video || item?.hasCustomImage)
}

function getVideoFrameSrc(videoUrl) {
  if (!videoUrl) {
    return videoUrl
  }

  if (videoUrl.includes('#t=')) {
    return videoUrl
  }

  return `${videoUrl}#t=0.001`
}

function getImageAnimationClass(item) {
  const animation = String(item?.imageAnimation ?? '').trim()

  if (!['zoom-loop', 'spin-loop', 'float-loop'].includes(animation)) {
    return ''
  }

  return `product-image-animation product-image-animation-${animation}`
}

function TemplateHero({ templateId, presentation, heroDish, onCommunityAction, textos }) {
  // Las palabras por defecto dependen del rubro: un kiosco no tiene platos ni
  // carta. Si el local cargo su propia presentacion, manda la suya.
  const t = textos ?? textosDelMenu('restaurante')
  const standaloneHeroImages = getHeroImages(presentation)
  const hasStandaloneHeroImage = standaloneHeroImages.length > 0
  const heroVideo = getHeroVideo(presentation)
  const hasStandaloneHeroMedia = hasStandaloneHeroImage || Boolean(heroVideo)
  const isDailyHero = isDailyMenuItem(heroDish)

  if (
    templateId !== 'almendra' &&
    templateId !== 'florian' &&
    templateId !== 'sabor-pampa' &&
    !heroDish &&
    !hasStandaloneHeroMedia
  ) {
    return null
  }

  if (templateId === 'gelato') {
    return (
      <section
        className={`hero-content hero-content-gelato ${presentation.theme?.hideHeroText ? 'sin-saludo' : ''}`}
      >
        {/* Imagen de cabecera QUE CARGO EL LOCAL. Suele venir con el logo
            adentro, asi que reemplaza al logo y no se suma.
            Se miran solo las del local y no getHeroImages(), que cae a la foto
            del preset: ahi la heladeria de la plantilla terminaba con un plato
            de carne como cabecera. */}
        {(presentation.hero?.images?.[0] || presentation.theme?.headerImages?.[0]) ? (
          <img
            className="gelato-header-image"
            src={presentation.hero?.images?.[0] || presentation.theme?.headerImages?.[0]}
            alt={presentation.branding?.wordmark ?? ''}
          />
        ) : presentation.theme?.logoImage ? (
          <img
            className="gelato-brand-image"
            src={presentation.theme.logoImage}
            alt={presentation.branding?.wordmark ?? ''}
          />
        ) : (
          <div className="gelato-brand-texto">
            <strong>{presentation.branding?.wordmark ?? ''}</strong>
            {presentation.branding?.subtitle ? <span>{presentation.branding.subtitle}</span> : null}
          </div>
        )}

        {/* Un local con banner propio puede querer solo el banner: el saludo
            encima es ruido. Va por un interruptor y no por dejar el texto en
            blanco, porque el armado de la presentacion descarta los valores
            vacios a proposito (para que un campo sin completar no borre el
            preset), asi que un titulo vacio nunca llega hasta aca. */}
        {presentation.theme?.hideHeroText ? null : (
          <div className="gelato-welcome">
            <h1>{presentation.hero?.title ?? 'Hola!'}</h1>
            <p>{presentation.hero?.accent ?? 'Que se te antoja hoy?'}</p>
          </div>
        )}
      </section>
    )
  }

  if (templateId === 'pizzeria') {
    // La cabecera de esta plantilla es SOLO una imagen, y la que trae el preset
    // tiene impreso el nombre de la pizzeria para la que se dibujo. El local que
    // cargo su propio nombre no puede salir con la marca de otro: en ese caso se
    // arma la cabecera con SU nombre, en el mismo estilo.
    //
    // La del preset es un archivo del proyecto ('/pizzeria/…') y la que sube el
    // local es una URL: solo la segunda cuenta como cabecera propia.
    const imagenesPropias = getHeroImages(presentation, '').filter(
      (src) => src && !String(src).startsWith('/'),
    )
    // Solo el nombre que cargo el local: el heredado del preset es de otra marca.
    const marca = presentation.branding?.esPropio
      ? String(presentation.branding?.wordmark || '').trim()
      : ''

    // El logo del local manda sobre el nombre escrito: si lo subio, es su marca
    // dibujada. Sobre la banda oscura va la version clara, cuando existe.
    const logo = presentation.branding?.logoBanda || presentation.branding?.logo || ''

    if (!imagenesPropias.length && (marca || logo)) {
      return (
        <section className="hero-content hero-content-pizzeria hero-pizzeria-texto">
          <div className="pizzeria-header-texto">
            <div className="pizzeria-header-banda">
              {logo ? (
                <img className="pizzeria-header-logo" src={logo} alt={marca || 'Logo del local'} />
              ) : (
                <>
                  <strong>{marca}</strong>
                  {presentation.branding?.subtitle ? (
                    <span>{presentation.branding.subtitle}</span>
                  ) : null}
                </>
              )}
            </div>
            <h1>{presentation.hero?.title ?? 'NUESTRO MENÚ'}</h1>
            {presentation.hero?.accent ? <em>{presentation.hero.accent}</em> : null}
          </div>
        </section>
      )
    }

    return (
      <section className="hero-content hero-content-pizzeria">
        <HeroImageSlider
          // Con portada propia se muestra SOLO esa. getHeroImages agrega el
          // preset como respaldo, y el preset tiene "LA BUONA" impreso: el
          // slider terminaba alternando la portada del local con la marca de
          // otra pizzeria.
          images={
            imagenesPropias.length
              ? imagenesPropias
              : getHeroImages(presentation, '/pizzeria/header.png')
          }
          video={heroVideo}
          imageClassName="pizzeria-header-image"
          alt={marca ? `${marca}. ${presentation.hero?.title ?? 'Nuestro menu'}.` : 'Nuestro menu'}
        />
      </section>
    )
  }

  if (templateId === 'burger') {
    // Igual que la pizzeria: la cabecera del preset (/burger/header.png) tiene
    // "GRILL HOUSE" dibujado. Un local con nombre propio y sin portada subida
    // lleva una cabecera armada con SU nombre (o su logo).
    const portadasPropias = getBurgerHeroImages(presentation, '').filter(
      (src) => src && !String(src).startsWith('/'),
    )
    const marcaBurger = presentation.branding?.esPropio
      ? String(presentation.branding?.wordmark || '').trim()
      : ''
    const logoBurger = presentation.branding?.esPropio
      ? presentation.branding?.logoBanda || presentation.branding?.logo || ''
      : ''

    if (!portadasPropias.length && (marcaBurger || logoBurger)) {
      return (
        <section className="hero-content hero-content-burger hero-burger-texto">
          <div className="burger-header-texto">
            {logoBurger ? (
              <img className="burger-header-logo" src={logoBurger} alt={marcaBurger || 'Logo del local'} />
            ) : (
              <strong>{marcaBurger}</strong>
            )}
            {/* Solo el subtitulo que cargo el local: el del preset es de otra
                marca. El titulo "Nuestro menu" ya lo pone la plantilla abajo. */}
            {presentation.branding?.subtituloPropio && presentation.branding?.subtitle ? (
              <span>{presentation.branding.subtitle}</span>
            ) : null}
          </div>
        </section>
      )
    }

    return (
      <section className="hero-content hero-content-burger">
        <HeroImageSlider
          images={getBurgerHeroImages(presentation, heroDish?.image ?? '/dishes/hero-clean-cut.png')}
          video={heroVideo}
          imageClassName="burger-header-image"
          alt={
            presentation.branding?.esPropio && presentation.branding?.wordmark
              ? `${String(presentation.branding.wordmark).trim()}. Nuestro menu.`
              : 'Grill House Burger Co. Hechas para gustar.'
          }
        />
      </section>
    )
  }

  if (templateId === 'host') {
    const heroImages = getHeroImages(
      presentation,
      getHostHeroArtImage(presentation, heroDish) || undefined,
    )

    return (
      <section className="hero-content hero-content-host">
        <HeroImageSlider
          images={heroImages}
          video={heroVideo}
          imageClassName="host-header-image"
          alt={presentation.branding?.wordmark ?? heroDish?.name ?? 'Host'}
          placeholderClassName="host-hero-placeholder"
        />
      </section>
    )
  }

  if (templateId === 'blue-burger') {
    return (
      <section className="hero-content hero-content-blue-burger">
        <HeroImageSlider
          images={getBurgerHeroImages(presentation, heroDish?.image ?? '/dishes/hero-clean-cut.png')}
          video={heroVideo}
          imageClassName="blue-burger-header-image"
          alt={`${presentation.branding?.wordmark ?? 'JBurger'} menu`}
        />
      </section>
    )
  }

  if (templateId === 'kika') {
    const hasKikaHeroVideo = Boolean(heroVideo)

    return (
      <section className={`hero-content hero-content-kika ${hasKikaHeroVideo ? 'has-video' : ''}`}>
        <HeroImageSlider
          images={getHeroImages(presentation, '/kika/header.png')}
          video={heroVideo}
          imageClassName="kika-header-image"
          alt="Kika Cafe. Tu nuevo lugar favorito."
          usePoster={!hasKikaHeroVideo}
        />
        {hasKikaHeroVideo ? (
          <>
            <img className="kika-hero-bottom-asset" src="/kika/asset.png" alt="" aria-hidden="true" />
            <KikaHeroOverlay />
          </>
        ) : null}
      </section>
    )
  }

  if (templateId === 'almendra') {
    const almendraHeroTitle =
      presentation.hero?.title === 'DISFRUTA' ? 'DISFRUTÁ' : presentation.hero?.title ?? 'DISFRUTÁ'

    return (
      <section className="hero-content hero-content-almendra">
        <div className="almendra-brand-lockup">
          <img src={presentation.theme?.logoImage || '/almendra/logo.png'} alt={presentation.branding?.wordmark ?? 'Almendra'} />
        </div>

        <div className="almendra-hero-media" aria-hidden={!hasStandaloneHeroMedia}>
          <HeroImageSlider
            images={standaloneHeroImages}
            video={heroVideo}
            imageClassName="almendra-header-image"
            alt="Almendra cafe de especialidad. Header preparado para imagen o video."
            placeholderClassName="almendra-hero-placeholder"
            usePoster={false}
          />
        </div>

        <div className="almendra-hero-copy">
          <h1>
            <span>{almendraHeroTitle}</span>
            <span>{presentation.hero?.accent ?? 'LO SIMPLE,'}</span>
            <span>{presentation.hero?.description ?? 'LO ESENCIAL.'}</span>
          </h1>
          <i aria-hidden="true" />
          <p>Café de especialidad, hecho con dedicación.</p>
        </div>

        <button
          type="button"
          className="almendra-community-card"
          onClick={onCommunityAction}
          aria-label="Sumarte a la comunidad Almendra"
        >
          <img src="/almendra/puntos.png" alt="Sumate a nuestra comunidad Almendra y acumulá puntos." />
        </button>
      </section>
    )
  }

  if (templateId === 'florian') {
    const florianHeroImages = getHeroImages(presentation)
    const hasFlorianHeroMedia = heroVideo || florianHeroImages.length > 0

    return (
      <section className={`hero-content hero-content-florian ${hasFlorianHeroMedia ? 'has-media' : 'no-media'}`}>
        {hasFlorianHeroMedia ? (
          <div className="florian-hero-media" aria-hidden="true">
            <HeroImageSlider
              images={florianHeroImages}
              video={heroVideo}
              imageClassName="florian-header-image"
              alt="Florian cafe de especialidad."
              usePoster={false}
            />
          </div>
        ) : (
          <FlorianHeroFallback />
        )}

        <div className="florian-hero-brand">
          <strong>FLORIAN</strong>
          <span>CAFE DE ESPECIALIDAD</span>
        </div>

        <span className="florian-location-pill">
          <IconKikaPin />
          Gral. Frias 1
        </span>

        <div className="florian-hero-copy">
          <h1>
            <span>{presentation.hero?.title ?? 'BUEN CAFE,'}</span>
            <strong>{presentation.hero?.accent ?? 'BUENOS MOMENTOS.'}</strong>
          </h1>
          <span className="florian-bean-divider" aria-hidden="true" />
          <p>
            {presentation.hero?.description ??
              'Cafe de especialidad y cocina simple, hecha con pasion en Chivilcoy.'}
          </p>
          <button type="button" className="florian-location-button">
            <IconKikaPin />
            Ver ubicacion
          </button>
        </div>
      </section>
    )
  }

  if (templateId === 'sabor-pampa') {
    const features = [
      { icon: IconServe, title: 'Pedi facil', text: 'y rapido' },
      { icon: IconCart, title: 'Elaboracion', text: 'diaria' },
      { icon: IconLeafMark, title: 'Ingredientes', text: 'seleccionados' },
      { icon: IconHeart, title: 'Hecho', text: 'con amor' },
    ]

    return (
      <section className="hero-content hero-content-sabor-pampa">
        <div className="pampa-hero-media" aria-hidden="true">
          <HeroImageSlider
            images={standaloneHeroImages}
            video={heroVideo}
            imageClassName="pampa-header-media"
            alt="Sabor a Pampa. Header preparado para imagen o video."
            placeholderClassName="pampa-hero-placeholder"
            usePoster={false}
          />
        </div>

        {/* Otro local con esta plantilla y sin logo propio (Craft Burguer) no
            puede salir con el logo de Sabor a Pampa: con banner propio (que ya
            trae la marca) no va nada encima; sin banner, su nombre escrito.
            Y si la foto NO trae la marca (Chicha), el local prende
            marcaSobreLaFoto y su nombre va igual arriba de la foto. */}
        {!presentation.theme?.logoImage &&
        presentation.branding?.esPropio &&
        presentation.branding?.wordmark &&
        !/pampa/i.test(presentation.branding.wordmark) ? (
          standaloneHeroImages.length && presentation.theme?.marcaSobreLaFoto !== true ? null : (
          <div className="pampa-brand-lockup pampa-brand-texto">
            <strong>{presentation.branding.wordmark}</strong>
            {presentation.branding?.subtituloPropio && presentation.branding?.subtitle ? (
              <span>{presentation.branding.subtitle}</span>
            ) : null}
          </div>
          )
        ) : (
          <div className="pampa-brand-lockup">
            <img
              src={presentation.theme?.logoImage || '/sabor-a-pampa/logo.png'}
              alt={presentation.branding?.wordmark ?? 'Sabor a Pampa'}
            />
          </div>
        )}

        <div className="pampa-hero-copy">
          <h1>{presentation.hero?.title ?? 'CASERO, GOURMET'}</h1>
          <p className="pampa-hero-script">{presentation.hero?.accent ?? 'y hecho con amor'}</p>
          <p>{presentation.hero?.description ?? 'Platos que reconfortan, sabores que te hacen volver.'}</p>
        </div>

        <div className="pampa-feature-strip" aria-label="Beneficios Sabor a Pampa">
          {features.map((feature) => {
            const FeatureIcon = feature.icon

            return (
              <span key={feature.title}>
                <FeatureIcon />
                <strong>{feature.title}</strong>
                <small>{feature.text}</small>
              </span>
            )
          })}
        </div>
      </section>
    )
  }

  if (templateId === 'pizzeria') {
    return (
      <section className="hero-content hero-content-pizzeria">
        <div className="pizzeria-hero-crest">
          <PizzeriaLogo />
        </div>

        <div className="pizzeria-hero-copy">
          <h1>{presentation.hero?.title ?? 'NUESTRO MENÚ'}</h1>
          <p>{presentation.hero?.accent ?? 'Sabor que te hace volver'}</p>
          <span className="pizzeria-hero-underline" aria-hidden="true" />
        </div>
      </section>
    )
  }

  if (templateId === 'panaderia') {
    // La foto ya trae la curva recortada abajo, asi que va como imagen y no
    // como fondo: recortarla por CSS le comeria el pan.
    const foto = standaloneHeroImages[0] || presentation.hero?.image
    const chips = [
      { Icon: IconEspiga, texto: presentation.hero?.chip1 || 'Masa madre' },
      { Icon: IconCorazonPan, texto: presentation.hero?.chip2 || 'Hecho con dedicación' },
      { Icon: IconPinPanaderia, texto: presentation.hero?.chip3 || 'Chivilcoy, Bs. As.' },
    ]

    return (
      <section className={`pan-hero ${heroVideo ? 'con-video' : ''}`}>
        {/* Con video cargado manda el video, igual que en Kika. La foto queda
            de poster: se ve mientras el video baja, asi la cabecera no arranca
            en negro. */}
        {heroVideo ? (
          <HeaderVideo className="pan-hero-foto" src={heroVideo} poster={foto} label="" />
        ) : foto ? (
          <img className="pan-hero-foto" src={foto} alt="" aria-hidden="true" />
        ) : null}
        <div className="pan-hero-velo" aria-hidden="true" />

        {/* La onda que cierra la cabecera. La foto la trae recortada; el video
            no, asi que va como recurso encima: arriba es transparente (se ve el
            video) y abajo es el mismo crema del panel, asi empalma sin corte. */}
        {heroVideo ? (
          <img className="pan-hero-onda" src="/panacea/asset.png" alt="" aria-hidden="true" />
        ) : null}

        <div className="pan-hero-copy">
          {/* Con logo cargado va el logo; sin logo, el nombre en el circulo. */}
          {presentation.branding?.logo ? (
            <span className="pan-hero-logo con-imagen">
              <img src={presentation.branding.logo} alt={presentation.branding?.wordmark || ''} />
            </span>
          ) : (
            <span className="pan-hero-logo">{presentation.branding?.wordmark || 'PANACEA'}</span>
          )}
          <h1>
            {presentation.hero?.title || 'Panadería artesanal'}
            {/* Sin bajada cargada no se inventa una: el texto de respaldo era
                el de la panaderia para la que se dibujo la plantilla. */}
            {presentation.hero?.accent ? <em>{presentation.hero.accent}</em> : null}
          </h1>
          <ul className="pan-hero-chips">
            {chips.map(({ Icon, texto }) => (
              <li key={texto}>
                <Icon />
                <span>{texto}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    )
  }

  if (templateId === 'bistro') {
    // El epigrafe describe la imagen de la cabecera. Si el local cargo la suya
    // (su logo, una foto de la casa), el plato destacado no la describe: quedaba
    // el logo de Racing con "Especial Bondiola $16.900" debajo.
    const heroPropia = Boolean(presentation.hero?.image)

    return (
      <section className="hero-content hero-content-bistro">
        <div className="hero-copy hero-copy-bistro">
          <span className="hero-kicker">{isDailyHero ? 'MENU DEL DIA' : t.kicker}</span>
          <h1>
            <span className="hero-line">{presentation.hero?.title ?? t.heroTitulo}</span>
            <span className="hero-accent">{presentation.hero?.accent ?? t.heroAcento}</span>
          </h1>
          <p>
            {presentation.hero?.description ?? t.heroTexto}
          </p>
        </div>

        <div className="hero-bistro-media">
          {heroVideo ? (
            <HeaderVideo
              src={heroVideo}
              poster={getHeroImage(presentation, heroDish)}
              label={heroDish?.name ?? presentation.branding?.wordmark ?? 'Header'}
            />
          ) : (
            <img src={getHeroImage(presentation, heroDish)} alt={heroDish?.name ?? 'Header'} />
          )}
          {/* El epigrafe existe para nombrar el plato de la foto. Con imagen
              propia no hay plato que nombrar, y repetir ahi la marca la deja
              escrita tres veces en la misma pantalla. */}
          {heroPropia ? null : (
            <div className="hero-bistro-caption">
              <strong>{heroDish?.name ?? presentation.branding?.wordmark ?? (isDailyHero ? (heroDish?.nombreMenuDelDia || 'Menu del dia') : 'Menu destacado')}</strong>
              <span>{heroDish?.price ?? ''}</span>
            </div>
          )}
        </div>
      </section>
    )
  }

  if (templateId === 'luxe') {
    return (
      <section className="hero-content hero-content-luxe">
        <div className="hero-luxe-media">
          {heroVideo ? (
            <HeaderVideo
              src={heroVideo}
              poster={getHeroImage(presentation, heroDish)}
              label={heroDish?.name ?? presentation.branding?.wordmark ?? 'Header'}
            />
          ) : (
            <img src={getHeroImage(presentation, heroDish)} alt={heroDish?.name ?? 'Header'} />
          )}
        </div>
        <div className="hero-copy hero-copy-luxe">
          <span className="hero-kicker">EXPERIENCIA</span>
          <h1>
            <span className="hero-line">{presentation.hero?.title ?? 'Una carta'}</span>
            <span className="hero-accent">{presentation.hero?.accent ?? 'con atmosfera'}</span>
          </h1>
          <p>
            {presentation.hero?.description ??
              'Visual nocturno, foco en el producto y una experiencia mas cinematica.'}
          </p>
        </div>
      </section>
    )
  }

  return (
    <section className="hero-content">
      <div className="hero-copy">
        <h1>
          <span className="hero-line">{presentation.hero?.title ?? 'Buen sabor,'}</span>
          <span className="hero-accent">{presentation.hero?.accent ?? 'buen momento'}</span>
        </h1>
        <div className="hero-divider" />
        <p>
          {presentation.hero?.description ?? 'Descubre nuestra seleccion de platos hechos para ti.'}
        </p>
      </div>

      <div className="hero-plate">
        {heroVideo ? (
          <HeaderVideo
            src={heroVideo}
            poster={getHeroImage(presentation, heroDish)}
            label={heroDish?.name ?? presentation.branding?.wordmark ?? 'Header'}
          />
        ) : (
          <img src={getHeroImage(presentation, heroDish)} alt={heroDish?.name ?? 'Header'} />
        )}
      </div>
    </section>
  )
}

function MenuLoadingScreen({ accountId }) {
  if (slugify(accountId) === 'dolce') {
    return (
      <main className="dolce-loading">
        <div className="dolce-loading-content" role="status">
          <span className="dolce-loading-logo">
            <img src="/dolce/logo.jpg" alt="Dolce" width="120" height="120" />
          </span>
          <p>Cargando menú…</p>
          <span className="dolce-loading-track" aria-hidden="true" />
        </div>
      </main>
    )
  }

  const loadingTemplate = getLoadingTemplate(accountId)
  const loadingCopy = {
    burger: {
      title: 'BRASA',
      subtitle: 'burger co.',
      icon: <IconFlame />,
      kicker: 'A la parrilla',
      headline: 'Encendiendo la cocina',
      message: 'Estamos cargando hamburguesas, combos y promos con todo el sabor de la casa.',
      chips: ['Hamburguesas', 'Combos', 'Bebidas'],
      section: 'NUESTRO MENU',
    },
    host: {
      title: 'HOST',
      subtitle: 'crispy house',
      icon: <IconFlame />,
      kicker: 'Crispy chicken',
      headline: 'Subiendo el calor',
      message: 'Estamos preparando combos, pollo frito, burgers y extras para que elijas sin esperar.',
      chips: ['Combos', 'Pollo frito', 'Burgers'],
      section: 'COMBOS',
    },
    kika: {
      title: 'KIKA',
      subtitle: 'cafe',
      icon: <IconKikaCup />,
      kicker: 'Café y pastelería',
      headline: 'Preparando tu momento',
      message: 'Estamos sirviendo café, pastelería y panadería para que elijas tranquilo.',
      chips: ['Cafetería', 'Pastelería', 'Panadería'],
      section: 'KIKA CAFE',
    },
    florian: {
      title: 'FLORIAN',
      subtitle: 'cafe de especialidad',
      icon: <IconKikaCup />,
      kicker: 'Cafe de especialidad',
      headline: 'Preparando buen cafe',
      message: 'Estamos cargando cafes, frios, desayunos y dulces para pedir sin vueltas.',
      chips: ['Cafes', 'Frios', 'Dulces'],
      section: 'CAFES CLASICOS',
    },
    'sabor-pampa': {
      title: 'Sabor a Pampa',
      subtitle: 'cocina casera',
      icon: <IconEmpanada />,
      kicker: 'Cocina casera',
      headline: 'Preparando el menu',
      message: 'Estamos cargando categorias, destacados y pedidos con el sabor de la casa.',
      chips: ['Promos', 'Empanadas', 'Burgers'],
      section: 'NUESTRO MENU',
    },
    gelato: {
      title: 'Dolce',
      subtitle: 'heladeria',
      icon: <IconDessert />,
      kicker: 'Helado artesanal',
      headline: 'Sirviendo sabores',
      message: 'Preparamos el menu con formatos, tamanos y sabores para que empieces a elegir.',
      chips: ['Por kilo', 'Conos', 'Promos'],
      section: 'SABORES',
    },
    pizzeria: {
      title: 'La Buona',
      subtitle: 'pizzeria',
      icon: <IconPizzaOutline />,
      kicker: 'Horno encendido',
      headline: 'Calentando el horno',
      message: 'Estamos dejando listas las pizzas, empanadas y bebidas para tu pedido.',
      chips: ['Pizzas', 'Empanadas', 'Bebidas'],
      section: 'NUESTRO MENU',
    },
    luxe: {
      title: "Sandra's",
      subtitle: 'rose',
      icon: <IconSpark />,
      kicker: 'Experiencia premium',
      headline: 'Encendiendo la noche',
      message: 'Montamos la carta, las sugerencias y los destacados para una experiencia impecable.',
      chips: ['Entrantes', 'Principales', 'Postres'],
      section: 'SELECCION',
    },
    bistro: {
      title: 'Bruder',
      subtitle: 'bistro',
      icon: <IconServe />,
      kicker: 'Cocina de casa',
      headline: 'Preparando la mesa',
      message: 'Cargamos el menu, las categorias y los productos para que elijas sin esperar.',
      chips: ['Especiales', 'Platos', 'Bebidas'],
      section: 'RECOMENDADOS',
    },
    default: {
      title: 'capta',
      subtitle: 'digital menu',
      icon: <IconLeafMark />,
      kicker: 'Menu digital',
      headline: 'Cargando tu experiencia',
      message: 'Estamos dejando listo el menu, las categorias y el carrito para que empieces a pedir.',
      chips: ['Menu', 'Destacados', 'Carrito'],
      section: 'PRODUCTOS',
    },
  }
  const copy = loadingCopy[loadingTemplate] ?? loadingCopy.default
  const previewRows = Array.from({ length: 3 }, (_, index) => index)

  if (loadingTemplate === 'host') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-host-minimal">
          <div className="host-loading-minimal" role="status" aria-live="polite" aria-label="Cargando menu">
            <div className="host-loading-brand">
              <img src="/assets/host-logo-transparent.png" alt="HOST" />
            </div>
            <div className="host-loading-ring" aria-hidden="true">
              <span className="host-loading-ring-orbit" />
              <span className="host-loading-spinner">
                <span className="host-loading-spinner-core">
                  <IconFlame />
                </span>
              </span>
            </div>
            <div className="host-loading-copy">
              <strong>Cargando menú</strong>
            </div>
            <div className="host-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'kika') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-kika-simple">
          <div className="kika-loading-simple" role="status" aria-live="polite" aria-label="Cargando menu de Kika">
            <div className="kika-loading-brand">
              <strong>KIKA</strong>
              <span>cafe</span>
            </div>

            <div className="kika-loading-cup" aria-hidden="true">
              <span className="kika-loading-steam steam-one" />
              <span className="kika-loading-steam steam-two" />
              <span className="kika-loading-steam steam-three" />
              <IconKikaCup />
            </div>

            <p>Cargando menú</p>

            <div className="kika-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'almendra') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-almendra-simple">
          <div className="almendra-loading-simple" role="status" aria-live="polite" aria-label="Cargando menu de Almendra">
            <div className="almendra-loading-brand">
              <img src="/almendra/logo.png" alt="Almendra" />
            </div>

            <p>Cargando menu</p>

            <div className="almendra-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'punto-waffle') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-waffle">
          <div className="waffle-loading" role="status" aria-live="polite" aria-label="Cargando menu de Punto Waffle">
            <div className="waffle-loading-sello" aria-hidden="true">
              <span className="waffle-loading-arco" />
              <span className="waffle-loading-grilla">
                {Array.from({ length: 9 }, (_, i) => (
                  <i key={i} />
                ))}
              </span>
            </div>

            <div className="waffle-loading-marca">
              <strong>PUNTO WAFFLE</strong>
              <span>waffles y bombitas</span>
            </div>

            <p>Cargando menú</p>

            <div className="waffle-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'copetin') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-copetin">
          <div className="copetin-loading" role="status" aria-live="polite" aria-label="Cargando menu de El Copetin">
            <div className="copetin-loading-sello" aria-hidden="true">
              <span className="copetin-loading-arco" />
              <img src="/copetin-sandwich/icono.png" alt="" width="256" height="256" />
            </div>

            <div className="copetin-loading-marca">
              <strong>El Copetín</strong>
              <span>en sandwich</span>
            </div>

            <p>Cargando menú</p>

            <div className="copetin-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'ipplis') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-ipplis">
          <div className="ipplis-loading" role="status" aria-live="polite" aria-label="Cargando menu de Ipplis">
            <img className="ipplis-loading-logo" src="/ipplis/logo.png" alt="" width="520" height="296" />

            <p>Cargando menú</p>

            <div className="ipplis-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'yo-helados') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-yo-helados">
          <div className="yo-loading" role="status" aria-live="polite" aria-label="Cargando menu de Yo Heladerias">
            <div className="yo-loading-sello" aria-hidden="true">
              <span className="yo-loading-arco" />
              <img src="/yo-helados/logo.jpg" alt="" width="256" height="256" />
            </div>

            <div className="yo-loading-marca">
              <strong>YO HELADERÍAS</strong>
              <span>heladería</span>
            </div>

            <p>Cargando menú</p>

            <div className="yo-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'grupo-lea') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-grupo-lea">
          <div className="lea-loading" role="status" aria-live="polite" aria-label="Cargando menu de GRUPO L.E.A">
            <div className="lea-loading-sello" aria-hidden="true">
              <span className="lea-loading-arco" />
              <img src="/grupo-lea/icono.png" alt="" width="256" height="256" />
            </div>

            <div className="lea-loading-marca">
              <strong>GRUPO L.E.A</strong>
              <span>distribuidora de helados</span>
            </div>

            <p>Cargando menú</p>

            <div className="lea-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'argenta') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-argenta">
          <div className="argenta-loading" role="status" aria-live="polite" aria-label="Cargando menu de La Argenta">
            <div className="argenta-loading-sello" aria-hidden="true">
              <span className="argenta-loading-arco" />
              <span className="argenta-loading-icono">
                <IconEmpanada />
              </span>
            </div>

            <div className="argenta-loading-marca">
              <strong>LA ARGENTA</strong>
              <span>empanadas y tartas</span>
            </div>

            <p>Cargando menú</p>

            <div className="argenta-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'milkey') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-milkey">
          <div className="mk-loading" role="status" aria-live="polite" aria-label="Cargando menú de Milkey Helados">
            <span className="mk-loading-toldo" aria-hidden="true" />
            <MilkeyLogo className="mk-loading-logo" />
            <p>Cargando menú</p>
            <div className="mk-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'florian') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-florian-logo">
          <div className="fl-loading" role="status" aria-live="polite" aria-label="Cargando menu de Florian">
            <img src="/florian/logo.png" alt="Florian, café de especialidad" width="512" height="512" />

            <p>Cargando menú</p>

            <div className="fl-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'delivery-de-kiosco') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-delivery-kiosco">
          <div className="dk-loading" role="status" aria-live="polite" aria-label="Cargando catalogo de Delivery de Kiosco">
            <img src="/delivery-de-kiosco/logo.webp" alt="Delivery de Kiosco" width="600" height="600" />

            <p>Cargando productos</p>

            <div className="dk-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'moli-express') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-moli-express">
          <div className="dk-loading" role="status" aria-live="polite" aria-label="Cargando catalogo de Moli express">
            <img src="/moli-express/logo.webp" alt="Moli express" width="600" height="600" />

            <p>Cargando productos</p>

            <div className="dk-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'kiosco') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-kiosco">
          <div className="kiosco-loading" role="status" aria-live="polite" aria-label="Cargando menu de Kiosco 9 de Julio">
            <div className="kiosco-loading-sello" aria-hidden="true">
              <span className="kiosco-loading-arco" />
              <span className="kiosco-loading-icono">
                <IconCart />
              </span>
            </div>

            <div className="kiosco-loading-marca">
              <strong>Kiosco</strong>
              <span>9 de Julio</span>
            </div>

            <p>Cargando productos</p>

            <div className="kiosco-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'sabor-pampa') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-sabor-pampa-simple">
          <div className="pampa-loading-simple" role="status" aria-live="polite" aria-label="Cargando menu de Sabor a Pampa">
            <div className="pampa-loading-brand">
              <strong>sabor a pampa</strong>
            </div>

            <div className="pampa-loading-plate" aria-hidden="true">
              <span className="pampa-loading-glow" />
              <span className="pampa-loading-icon">
                <IconEmpanada />
              </span>
            </div>

            <div className="pampa-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'troka') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-troka">
          <div className="troka-loading" role="status" aria-live="polite" aria-label="Cargando menu de Troka">
            {/* El sello del local es redondo, asi que lo que gira es un arco
                por afuera: sumarle un segundo circulo adentro seria pelearle
                al logo. El fondo es el mismo marron del sello, para que el
                logo se apoye sin recorte visible. */}
            <div className="troka-loading-sello">
              <span className="troka-loading-arco" aria-hidden="true" />
              <img src="/troka/logo.webp" alt="Troka helados" width="420" height="420" />
            </div>

            <p>Cargando menú</p>

            <div className="troka-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'babson') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-babson">
          <div className="babson-loading" role="status" aria-live="polite" aria-label="Cargando menu de Babson">
            {/* La banda con la arcada es lo primero que se ve del menu: la
                pantalla de carga la repite entera, asi la espera y el menu son
                la misma pieza. El logo va en su version clara porque el fondo
                es el mismo azul que la tinta del logo. */}
            <div className="babson-loading-banda">
              <img src="/babson/logo-claro.webp" alt="Resto bar Babson" width="900" height="384" />
            </div>

            <p>Cargando menú</p>

            <div className="babson-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'dallys') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-dallys">
          <div className="dallys-loading" role="status" aria-live="polite" aria-label="Cargando menu de Dally's Pizza">
            {/* Repite la cabecera del menu (banda azul con la curva abajo y el
                logo en su version clara), igual que la de Babson. */}
            <div className="dallys-loading-banda">
              <img src="/dallys/logo-claro.webp" alt="Dally's Pizza" width="900" height="322" />
            </div>

            <p>Cargando menú</p>

            <div className="dallys-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'ambrosia') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-ambrosia">
          <div className="ambrosia-loading" role="status" aria-live="polite" aria-label="Cargando menu de Ambrosia">
            {/* Repite la cabecera del menu: banda verde con la curva abajo y el
                logo en su version clara (aro y letras blancos). */}
            <div className="ambrosia-loading-banda">
              <img src="/ambrosia/logo-claro.webp" alt="Ambrosia" width="500" height="500" />
            </div>

            <p>Cargando menú</p>

            <div className="ambrosia-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'panacea') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-panacea">
          <div className="panacea-loading" role="status" aria-live="polite" aria-label="Cargando menu de Panacea">
            {/* El sello es el mismo que abre el menu. Su archivo ya trae el
                crema #fbf7f1 de fondo, el mismo de esta pantalla, asi que
                apoya sin que se le vea el recuadro. */}
            <img
              className="panacea-loading-sello"
              src="/panacea/icono.png"
              alt="Panacea"
              width="512"
              height="512"
            />

            <div className="panacea-loading-marca">
              <strong>Panadería artesanal</strong>
            </div>

            <p>Cargando</p>

            <div className="panacea-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'cian') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-cian">
          <div className="cian-loading" role="status" aria-live="polite" aria-label="Cargando menu de Boutique Cian">
            {/* El sello sale del banner del local: viene sobre el fondo oscuro
                de la panaderia, y el CSS le desvanece los bordes contra el
                mismo oscuro de esta pantalla. */}
            <img
              className="cian-loading-sello"
              src="/boutique-cian/icono.png"
              alt="Boutique Cian"
              width="256"
              height="256"
            />

            <p className="cian-loading-marca">Panadería y pastelería</p>

            <div className="cian-loading-progress" aria-hidden="true">
              <span />
            </div>

            <p className="cian-loading-nota">Recién horneado, todos los días</p>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'bruder') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-bruder">
          <div className="bruder-loading" role="status" aria-live="polite" aria-label="Cargando menu de Pizzeria Bruder">
            {/* El sello es el mismo del menu y del ícono; ya trae su negro de
                fondo, el mismo de esta pantalla, asi apoya sin recuadro. */}
            <div className="bruder-loading-sello">
              <span className="bruder-loading-arco" aria-hidden="true" />
              <img src="/bruderpizza/icono.png" alt="Pizzería Brüder" width="512" height="512" />
            </div>

            <p>Cargando menú</p>

            <div className="bruder-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'chicha') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-chicha">
          <div className="chicha-loading" role="status" aria-live="polite" aria-label="Cargando menu de Chicha Pizza">
            {/* El sello de la marca sale del banner del local, recortado en
                redondo: es lo que la gente reconoce de ellos. El aro que gira
                va por afuera para no pelearle al sello. */}
            <div className="chicha-loading-sello">
              <span className="chicha-loading-arco" aria-hidden="true" />
              <img src="/chicha/sello.png" alt="Pizzería Chicha" width="420" height="420" />
            </div>

            <p>Cargando menú</p>

            <div className="chicha-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'craft') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-craft">
          <div className="craft-loading" role="status" aria-live="polite" aria-label="Cargando menu de Craft Burguer">
            {/* El unico archivo de marca que hay es la foto del cartel del
                local, que sobre negro se ve como un recuadro gris. Asi que la
                marca se escribe, con la misma tipografia y el mismo dorado del
                menu, y lo que se mueve es el aro del sello. */}
            <div className="craft-loading-sello" aria-hidden="true">
              <span className="craft-loading-arco" />
              <span className="craft-loading-icono">
                <IconBurger />
              </span>
            </div>

            <div className="craft-loading-marca">
              <strong>CRAFT BURGER</strong>
              <span>&amp; coffee</span>
            </div>

            <p>Cargando menú</p>

            <div className="craft-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'racing') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-racing">
          <div className="racing-loading" role="status" aria-live="polite" aria-label="Cargando menu de Racing">
            {/* El logo va en su version clara: el fondo es el mismo celeste que
                la mitad del logo, y en la version comun "RACING" desapareceria. */}
            <img
              className="racing-loading-logo"
              src="/racing/logo-claro.png"
              alt="Racing Resto Bar"
              width="1774"
              height="887"
            />

            <p>Cargando menú</p>

            <div className="racing-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadingTemplate === 'toto') {
    return (
      <div className="app-shell">
        <div className="phone-surface menu-loading-screen loading-toto-simple">
          <div className="toto-loading-simple" role="status" aria-live="polite" aria-label="Cargando menu de Lo de Toto">
            <div className="toto-loading-brand">
              <strong>lo de toto</strong>
              <span>pizza bar</span>
            </div>

            <div className="toto-loading-oven" aria-hidden="true">
              <span className="toto-loading-ember" />
              <span className="toto-loading-icon">
                <IconFlame />
              </span>
            </div>

            <div className="toto-loading-progress" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Un local sin pantalla de carga propia: la de Capta Delivery.
  if (loadingTemplate === 'default') return <CargandoCapta />

  return (
    <div className="app-shell">
      <div className={`phone-surface menu-loading-screen loading-${loadingTemplate}`}>
        <div className="menu-loader-orbit" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div className="menu-loading-shell" role="status" aria-live="polite">
          <div className="menu-loading-topbar">
            <span className="menu-loading-top-icon" aria-hidden="true">
              <IconMenu />
            </span>
            <div className="menu-loading-brand-lockup">
              <span className="menu-loading-mark">{copy.icon}</span>
              <div className="menu-loading-brand-copy">
                <strong>{copy.title}</strong>
                <p>{copy.subtitle}</p>
              </div>
            </div>
            <span className="menu-loading-top-icon" aria-hidden="true">
              <IconCart />
            </span>
          </div>

          <section className="menu-loading-hero-card">
            <div className="menu-loading-hero-copy">
              <span className="menu-loading-kicker">{copy.kicker}</span>
              <h2>{copy.headline}</h2>
              <p>{copy.message}</p>
              <div className="menu-loading-bar" aria-hidden="true">
                <span />
              </div>
              <div className="menu-loading-chip-row" aria-hidden="true">
                {copy.chips.map((chip) => (
                  <span key={chip}>{chip}</span>
                ))}
              </div>
            </div>

            <div className="menu-loading-visual" aria-hidden="true">
              <span className="menu-loading-visual-glow" />
              <span className="menu-loading-visual-card menu-loading-visual-card-back" />
              <span className="menu-loading-visual-card menu-loading-visual-card-front" />
              <span className="menu-loading-visual-icon">{copy.icon}</span>
            </div>
          </section>

          <div className="menu-loading-category-row" aria-hidden="true">
            {copy.chips.map((chip, index) => (
              <span key={chip} className={index === 0 ? 'active' : ''}>
                {chip}
              </span>
            ))}
          </div>

          <section className="menu-loading-feed" aria-hidden="true">
            <div className="menu-loading-section-head">
              <span />
              <strong>{copy.section}</strong>
              <span />
            </div>

            <div className="menu-loading-list">
              {previewRows.map((row) => (
                <article key={row} className="menu-loading-item">
                  <span className="menu-loading-item-media" />
                  <div className="menu-loading-item-copy">
                    <span className="menu-loading-item-title" />
                    <span className="menu-loading-item-line short" />
                    <span className="menu-loading-item-line" />
                    <div className="menu-loading-item-footer">
                      <span className="menu-loading-item-price" />
                      <span className="menu-loading-item-button" />
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <div className="menu-loading-dock" aria-hidden="true">
            <span className="menu-loading-dock-item active" />
            <span className="menu-loading-dock-item" />
            <span className="menu-loading-dock-core" />
            <span className="menu-loading-dock-item" />
            <span className="menu-loading-dock-item" />
          </div>
        </div>
      </div>
    </div>
  )
}

function SocialMenuDrawer({ open, links, accountName, onClose }) {
  if (!open) return null

  return (
    <div className="social-menu-overlay" role="presentation" onClick={onClose}>
      <aside
        className="social-menu-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Redes del negocio"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="social-menu-handle" aria-hidden="true" />
        <div className="social-menu-heading">
          <span>Redes</span>
          <h2>{accountName || 'Menu digital'}</h2>
          <p>Conecta con el negocio desde sus canales oficiales.</p>
        </div>

        <div className="social-menu-links">
          {links.length ? (
            links.map((link) => {
              const LinkIcon = link.icon

              return (
                <a key={link.key} href={link.href} target="_blank" rel="noopener noreferrer">
                  <span className="social-menu-link-icon">
                    <LinkIcon />
                  </span>
                  <span>{link.label}</span>
                  <IconExternalLink />
                </a>
              )
            })
          ) : (
            <p className="social-menu-empty">Este negocio todavia no cargo sus redes.</p>
          )}
        </div>

        <button type="button" className="social-menu-close" onClick={onClose}>
          Volver al menu
        </button>
      </aside>
    </div>
  )
}

function InstallAppPrompt({
  open,
  accountName,
  loyaltyEnabled,
  platform,
  canInstall,
  showSteps,
  style,
  onInstall,
  onClose,
}) {
  if (!open) return null

  const isIos = platform === 'ios'
  const benefits = loyaltyEnabled
    ? ['Menu siempre a mano', 'Pedidos mas rapidos', 'Tus puntos y canjes en un toque']
    : ['Menu siempre a mano', 'Pedidos mas rapidos', 'Acceso directo desde el celular']
  const buttonLabel = canInstall ? 'Instalar app' : isIos ? 'Ver como instalar' : 'Como instalar'

  return (
    <div className="install-app-overlay" role="presentation" style={style} onClick={onClose}>
      <section
        className="install-app-card"
        role="dialog"
        aria-modal="true"
        aria-label={`Instalar app de ${accountName || 'este negocio'}`}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="install-app-close"
          aria-label="Cerrar aviso de instalacion"
          onClick={onClose}
        >
          x
        </button>

        <div className="install-app-hero">
          <span className="install-app-icon" aria-hidden="true">
            <IconCart />
          </span>
          <div>
            <span>App del local</span>
            <h2>Instala {accountName || 'este menu'} en tu celular</h2>
            <p>
              Entra directo al menu, arma pedidos mas rapido
              {loyaltyEnabled ? ' y consulta tus puntos sin buscar el link.' : ' sin buscar el link.'}
            </p>
          </div>
        </div>

        <div className="install-app-benefits">
          {benefits.map((benefit) => (
            <span key={benefit}>{benefit}</span>
          ))}
        </div>

        {showSteps ? (
          <div className="install-app-steps">
            {isIos ? (
              <>
                <p>En iPhone se instala desde Safari:</p>
                <ol>
                  <li>Toca el boton compartir.</li>
                  <li>Elegí "Agregar a pantalla de inicio".</li>
                  <li>Confirmá con "Agregar".</li>
                </ol>
              </>
            ) : (
              <>
                <p>Si no aparece el instalador automatico:</p>
                <ol>
                  <li>Abrí el menu del navegador.</li>
                  <li>Elegí "Instalar app" o "Agregar a pantalla principal".</li>
                  <li>Confirmá la instalación.</li>
                </ol>
              </>
            )}
          </div>
        ) : null}

        <div className="install-app-actions">
          <button type="button" className="install-app-primary" onClick={onInstall}>
            <IconPlus />
            <span>{buttonLabel}</span>
          </button>
          <button type="button" className="install-app-secondary" onClick={onClose}>
            Ahora no
          </button>
        </div>
      </section>
    </div>
  )
}

function TemplateCategorySelector({
  accountId,
  templateId,
  categories,
  currentCategory,
  onSelectCategory,
  searchQuery = '',
  onSearchQueryChange,
  isSearchOpen = false,
  onOpenSearch,
  onCloseSearch,
  modoKiosco = false,
}) {
  if (templateId === 'gelato') {
    return null
  }

  if (templateId === 'burger') {
    const useHostCategorySet = shouldUseHostCategorySet(accountId, templateId, categories)
    // El orden ya viene resuelto del backend (menuCategories del dashboard,
    // o category.asc por defecto): antes se pisaba con un heuristico fijo
    // (hamburguesa/combo/entrada/bebida/postre primero) que no dejaba
    // ordenar la carta a mano para cuentas con un menu mas amplio.
    const orderedCategories = useHostCategorySet ? getHostOrderedCategories(categories) : categories

    return (
      <div className="burger-menu-head">
        <div className="burger-menu-title-row">
          <h2>NUESTRO MENU</h2>
          {isSearchOpen || searchQuery ? (
            <form
              className="burger-search-form"
              role="search"
              onSubmit={(event) => event.preventDefault()}
            >
              <IconSearch />
              <input
                value={searchQuery}
                onChange={(event) => onSearchQueryChange?.(event.target.value)}
                placeholder="Buscar productos..."
                aria-label="Buscar productos"
                autoFocus
              />
              <button
                type="button"
                className="burger-search-clear"
                aria-label="Cerrar busqueda"
                onClick={() => {
                  onSearchQueryChange?.('')
                  onCloseSearch?.()
                }}
              >
                x
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="burger-search-button"
              aria-label="Buscar"
              onClick={onOpenSearch}
            >
              <IconSearch />
            </button>
          )}
        </div>

        <div className="burger-category-row">
          {orderedCategories.filter((category) => !category?.hiddenFromBar).map((category) => {
            const Icon = useHostCategorySet
              ? getHostCategoryIcon(category.label)
              : getBurgerCategoryIcon(category.label)
            const isActive = category.id === currentCategory?.id

            return (
              <button
                key={category.id}
                type="button"
                className={`burger-category-pill ${isActive ? 'active' : ''}`}
                onClick={() => onSelectCategory(category.id)}
              >
                <Icon />
                <span>
                  {useHostCategorySet
                    ? getHostCategoryLabel(category.label)
                    : getBurgerCategoryChipLabel(category, orderedCategories)}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  if (templateId === 'host') {
    const orderedCategories = getHostOrderedCategories(categories)

    return (
      <div className="host-category-shell" data-host-categories>
        <div className="host-category-row">
          {orderedCategories.filter((category) => !category?.hiddenFromBar).map((category) => {
            const Icon = getHostCategoryIcon(category.label)
            const isActive = category.id === currentCategory?.id

            return (
              <button
                key={category.id}
                type="button"
                className={`host-category-pill ${isActive ? 'active' : ''}`}
                onClick={() => onSelectCategory(isActive ? '' : category.id)}
              >
                <Icon />
                <span>{getHostCategoryLabel(category.label)}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  if (templateId === 'panaderia') {
    const visibles = categories.filter((category) => !category?.hiddenFromBar)
    return (
      <div className="pan-cat-row" aria-label="Categorias">
        {visibles.map((category) => {
          const Icon = iconoDeCategoriaPanaderia(category.label)
          const activa = category.id === currentCategory?.id
          return (
            <button
              key={category.id}
              type="button"
              className={`pan-cat ${activa ? 'active' : ''}`}
              onClick={() => onSelectCategory(category.id)}
            >
              <span className="pan-cat-icono"><Icon /></span>
              <span className="pan-cat-label">{category.label}</span>
            </button>
          )
        })}
        {/* "Ver todo" limpia el filtro, igual que tocar la categoria activa. */}
        <button
          type="button"
          className={`pan-cat ${currentCategory ? '' : 'active'}`}
          onClick={() => onSelectCategory(null)}
        >
          <span className="pan-cat-icono"><IconGrilla /></span>
          <span className="pan-cat-label">Ver todo</span>
        </button>
      </div>
    )
  }

  if (templateId === 'kika') {
    return (
      <div className="kika-category-row" aria-label="Categorias de Kika">
        {getKikaPrimaryCategories(categories).filter((category) => !category?.hiddenFromBar).map((category) => {
          const meta = getKikaCategoryMeta(category.label)
          const Icon = meta.icon
          const isActive = category.id === currentCategory?.id

          return (
            <button
              key={category.id}
              type="button"
              className={`kika-category-button ${isActive ? 'active' : ''}`}
              onClick={() => onSelectCategory(category.id)}
            >
              <span className="kika-category-icon">
                <Icon />
              </span>
              <span>{meta.label}</span>
            </button>
          )
        })}
      </div>
    )
  }

  if (templateId === 'almendra') {
    return (
      <div className="almendra-menu-head" aria-label="Categorias de Almendra">
        <div className="almendra-menu-title">
          <IconKikaLeaf />
          <h2>Explorá nuestro menú</h2>
        </div>
        <div className="almendra-category-row">
          {getAlmendraOrderedCategories(categories).filter((category) => !category?.hiddenFromBar).map((category) => {
            const meta = getAlmendraCategoryMeta(category.label)
            const Icon = meta.icon
            const isActive = category.id === currentCategory?.id

            return (
              <button
                key={category.id}
                type="button"
                className={`almendra-category-button ${isActive ? 'active' : ''}`}
                onClick={() => onSelectCategory(category.id)}
              >
                <span className="almendra-category-icon">
                  <Icon />
                </span>
                <span>{meta.label}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  if (templateId === 'florian') {
    const orderedCategories = getFlorianOrderedCategories(categories)

    return (
      <div className="florian-category-shell" aria-label="Categorias de Florian">
        {orderedCategories.filter((category) => !category?.hiddenFromBar).map((category) => {
          const meta = getFlorianCategoryMeta(category.label)
          const Icon = meta.icon
          const isActive = category.id === currentCategory?.id

          return (
            <button
              key={category.id}
              type="button"
              className={`florian-category-button ${isActive ? 'active' : ''}`}
              onClick={() => onSelectCategory(category.id)}
            >
              <span className="florian-category-icon">
                <Icon />
              </span>
              <span>{meta.label}</span>
            </button>
          )
        })}
      </div>
    )
  }

  if (templateId === 'sabor-pampa') {
    const orderedCategories = categories

    // Kiosco: el buscador es lo primero que se usa con mil productos, asi que
    // va siempre abierto y de ancho completo, y las categorias en una sola
    // fila que se desliza y queda fija arriba al bajar.
    if (modoKiosco) {
      const visibles = orderedCategories.filter((category) => !category?.hiddenFromBar)
      return (
        <div className="pampa-menu-head kiosco-head" aria-label="Buscador y categorias">
          <form
            className="kiosco-search"
            role="search"
            onSubmit={(event) => event.preventDefault()}
          >
            <IconSearch />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchQueryChange?.(event.target.value)}
              placeholder="Buscar producto"
              aria-label="Buscar producto"
              enterKeyHint="search"
            />
            {searchQuery ? (
              <button
                type="button"
                className="kiosco-search-clear"
                aria-label="Borrar busqueda"
                onClick={() => onSearchQueryChange?.('')}
              >
                ×
              </button>
            ) : null}
          </form>

          <div className="kiosco-categorias" role="tablist" aria-label="Categorias">
            {visibles.map((category) => {
              const isActive = category.id === currentCategory?.id
              return (
                <button
                  key={category.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`kiosco-categoria${isActive ? ' active' : ''}`}
                  onClick={() => onSelectCategory(category.id)}
                >
                  {category.label}
                </button>
              )
            })}
          </div>
        </div>
      )
    }

    return (
      <div className="pampa-menu-head" aria-label="Categorias de Sabor a Pampa">
        <div className="pampa-menu-title-row">
          <div className="pampa-menu-title">
            <span aria-hidden="true" />
            <h2>Nuestro menu</h2>
            <span aria-hidden="true" />
          </div>

          {isSearchOpen || searchQuery ? null : (
            <button
              type="button"
              className="pampa-search-button"
              aria-label="Buscar productos"
              onClick={onOpenSearch}
            >
              <IconSearch />
            </button>
          )}
        </div>

        {isSearchOpen || searchQuery ? (
          <form
            className="pampa-search-form"
            role="search"
            onSubmit={(event) => event.preventDefault()}
          >
            <IconSearch />
            <input
              value={searchQuery}
              onChange={(event) => onSearchQueryChange?.(event.target.value)}
              placeholder="Buscar productos..."
              aria-label="Buscar productos"
              autoFocus
            />
            <button
              type="button"
              className="pampa-search-clear"
              aria-label="Cerrar busqueda"
              onClick={() => {
                onSearchQueryChange?.('')
                onCloseSearch?.()
              }}
            >
              x
            </button>
          </form>
        ) : null}

        <div className="pampa-category-row">
          {orderedCategories.filter((category) => !category?.hiddenFromBar).map((category) => {
            const meta = getSaborPampaCategoryMeta(category.label)
            const Icon = meta.icon
            const isActive = category.id === currentCategory?.id

            return (
              <button
                key={category.id}
                type="button"
                className={`pampa-category-pill ${isActive ? 'active' : ''}`}
                data-tone={meta.tone}
                onClick={() => onSelectCategory(category.id)}
              >
                <span className="pampa-category-icon">
                  <Icon />
                </span>
                <span>{meta.label}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  if (templateId === 'pizzeria') {
    const orderedCategories = getPizzeriaOrderedCategories(categories)
    // La barra se diseño como una pastilla de 4 categorias fijas. Con mas, el
    // texto se encimaba hasta no leerse: a partir de 5 pasa a deslizarse de
    // costado, que es como se recorre en el resto de las plantillas.
    const barraQueSeDesliza =
      orderedCategories.filter((category) => !category?.hiddenFromBar).length > 4

    return (
      <div className={`pizzeria-category-row${barraQueSeDesliza ? ' pizzeria-category-row-desliza' : ''}`}>
        {orderedCategories.filter((category) => !category?.hiddenFromBar).map((category) => {
          const key = slugify(category.label)
          const isActive = category.id === currentCategory?.id
          const categoryKind = key.includes('pizza')
            ? 'pizzas'
            : key.includes('empanada')
              ? 'empanadas'
              : key.includes('bebida')
                ? 'bebidas'
                : key.includes('postre')
                  ? 'postres'
                  : 'otros'
          const Icon = getPizzeriaCategoryIcon(category.label)

          return (
            <button
              key={category.id}
              type="button"
              className={`pizzeria-category-pill pizzeria-category-pill-${categoryKind} ${isActive ? 'active' : ''}`}
              onClick={() => onSelectCategory(category.id)}
            >
              <span className="pizzeria-category-icon">
                <Icon />
              </span>
              <span>{getPizzeriaCategoryLabel(category.label)}</span>
            </button>
          )
        })}
      </div>
    )
  }

  if (templateId === 'bistro') {
    return (
      <div className="bistro-category-row">
        {categories.filter((category) => !category?.hiddenFromBar).map((category) => {
          const Icon = getCategoryIcon(category.label)
          const isActive = category.id === currentCategory?.id

          return (
            <button
              key={category.id}
              type="button"
              className={`bistro-category-chip ${isActive ? 'active' : ''}`}
              onClick={() => onSelectCategory(category.id)}
            >
              <span className="bistro-category-icon">
                <Icon />
              </span>
              <span>{category.label}</span>
              <small>{category.items.length}</small>
            </button>
          )
        })}
      </div>
    )
  }

  if (templateId === 'luxe') {
    return (
      <div className="luxe-category-row">
        {categories.filter((category) => !category?.hiddenFromBar).map((category) => {
          const isActive = category.id === currentCategory?.id

          return (
            <button
              key={category.id}
              type="button"
              className={`luxe-category-pill ${isActive ? 'active' : ''}`}
              onClick={() => onSelectCategory(category.id)}
            >
              {category.label}
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <div className="category-row">
      {categories.filter((category) => !category?.hiddenFromBar).map((category) => {
        const Icon = getCategoryIcon(category.label)
        const isActive = category.id === currentCategory?.id

        return (
          <button
            key={category.id}
            type="button"
            className={`category-chip ${isActive ? 'active' : ''}`}
            onClick={() => onSelectCategory(category.id)}
          >
            <span className="category-icon">
              <Icon />
            </span>
            <span className="category-label">{category.label}</span>
          </button>
        )
      })}
    </div>
  )
}

function TemplateMenuCollection({
  accountId,
  templateId,
  categories,
  currentCategory,
  categoryItems,
  presentation,
  renderProductMedia,
  onOpenDish,
  onAddItem,
  onSelectCategory,
  onOpenCart,
  onOpenLoyalty,
  onOpenCommunity,
  onOpenSocialMenu,
  onNavigateHome,
  onNavigatePromos,
  gelatoFormats,
  gelatoSizeOptions = [],
  configHeladeria = null,
  onOpenGelatoBuilder,
  onAbrirPromo,
  searchQuery = '',
  isSearchActive = false,
  // `searchQuery` llega diferido (para no filtrar en cada tecla); el campo se
  // controla con el valor inmediato o se veria escribir con retraso.
  searchValue = '',
  onSearchQueryChange,
  isSearchOpen = false,
  onOpenSearch,
  onCloseSearch,
  loyaltySettings = null,
  pointsName = 'puntos',
  orderCount = 0,
  currencySymbol = '$',
  // Los favoritos viven en MenuApp. La card de burger los usaba sin recibirlos
  // y toda la plantilla quedaba en blanco (ReferenceError al dibujar).
  esFavorito = () => false,
  alternarFavorito = () => {},
}) {
  const [activeFeaturedIndex, setActiveFeaturedIndex] = useState(0)
  if (templateId === 'panaderia') {
    // Destacados: los que tienen FOTO propia.
    //
    // No hay una marca de "destacado" en el producto, y los productos llegan
    // ordenados por nombre, asi que tomar el primero de cada categoria dejaba
    // arriba lo que empezara con A —un agua mineral entre los destacados—. La
    // foto si la elige el local: subirle una a un producto es exactamente
    // decir "este quiero mostrar".
    const todas = categories.filter((c) => c?.items?.length)
    // Los agotados no van de destacados: arriba de todo tiene que haber algo que se pueda pedir.
    const conFoto = todas.flatMap((c) => c.items).filter((i) => i?.hasCustomImage && i?.availableForOrder !== false)
    const destacados = isSearchActive || currentCategory
      ? []
      : (conFoto.length ? conFoto : todas.flatMap((c) => c.items.slice(0, 1))).slice(0, 6)

    const secciones = isSearchActive
      ? [{ id: 'busqueda', label: `Resultados para "${searchQuery}"`, items: categoryItems }]
      : currentCategory
        ? [{ ...currentCategory, items: categoryItems }]
        : todas

    // Un producto agotado (stock estricto) se ve asi en la lista: apagado, con su cartel, y sin boton de agregar.
    // Antes la tarjeta se veia igual que las demas y recien al tocar "+" avisaba que no habia.
    const Tarjeta = ({ item, ancha }) => {
      const sinStock = item.availableForOrder === false && !item.fueraDeHorario
      return (
      <article className={`pan-card ${ancha ? 'ancha' : ''} ${item.hasCustomImage ? '' : 'sin-foto'} ${sinStock ? 'sin-stock' : ''}`}>
        {item.hasCustomImage ? (
          <button type="button" className="pan-card-foto" onClick={() => onOpenDish(item)} aria-label={`Ver ${item.name}`}>
            {renderProductMedia(item)}
          </button>
        ) : null}
        <div className="pan-card-cuerpo">
          <button type="button" className="pan-card-copy" onClick={() => onOpenDish(item)}>
            <h3>{conCortes(item.name)}</h3>
            {item.description ? <p>{item.description}</p> : null}
          </button>
          <div className="pan-card-pie">
            <strong>{item.price}</strong>
            {sinStock ? (
              <span className="pan-sin-stock" role="status">Sin stock</span>
            ) : (
              <button
                type="button"
                className="pan-add"
                onClick={() => onAddItem(item)}
                aria-label={`Agregar ${item.name}`}
              >
                <span aria-hidden="true">+</span>
              </button>
            )}
          </div>
        </div>
      </article>
      )
    }

    return (
      <section className={`pan-collection ${orderCount > 0 ? 'con-pedido' : ''}`}>
        {isSearchOpen || searchValue ? (
          <form className="pan-busqueda" role="search" onSubmit={(e) => e.preventDefault()}>
            <IconSearch />
            <input
              type="search"
              autoFocus
              value={searchValue}
              onChange={(event) => onSearchQueryChange?.(event.target.value)}
              placeholder="Buscar en la panadería"
              aria-label="Buscar productos"
            />
            <button type="button" onClick={onCloseSearch} aria-label="Cerrar búsqueda">
              <span aria-hidden="true">×</span>
            </button>
          </form>
        ) : null}

        {isSearchActive && !categoryItems.length ? (
          <p className="pan-busqueda-vacia">No encontramos nada con “{searchQuery}”.</p>
        ) : null}

        {destacados.length ? (
          <>
            <div className="pan-section-head">
              <h2><IconEspiga />Destacados</h2>
            </div>
            <div className="pan-destacados">
              {destacados.map((item) => <Tarjeta key={`d-${item.id}`} item={item} ancha />)}
            </div>

            <div className="pan-banner">
              <span className="pan-banner-icono"><IconCorazonPan /></span>
              <div>
                <strong>Hacé tu pedido</strong>
                <em>de forma fácil y rápida</em>
                <p>Retirá en nuestra panadería o coordiná tu envío.</p>
              </div>
            </div>
          </>
        ) : null}

        {secciones.map((seccion) => {
          const Icon = iconoDeCategoriaPanaderia(seccion.label)
          return (
            <div key={seccion.id} className="pan-seccion">
              <div className="pan-section-head">
                <h2><Icon />{seccion.label}</h2>
                {!currentCategory && !isSearchActive && seccion.items.length > 3 ? (
                  <button type="button" onClick={() => onSelectCategory(seccion.id)}>
                    Ver todo <span aria-hidden="true">›</span>
                  </button>
                ) : null}
              </div>
              <div className="pan-lista">
                {(currentCategory || isSearchActive ? seccion.items : seccion.items.slice(0, 4))
                  .map((item) => <Tarjeta key={item.id} item={item} />)}
              </div>
            </div>
          )
        })}

        <nav
          className={`pan-bottom-nav ${orderCount > 0 ? 'con-pedido' : ''}`}
          aria-label="Navegación del catálogo"
        >
          <button type="button" className="active" onClick={onNavigateHome}>
            <IconHome /><span>Inicio</span>
          </button>
          <button
            type="button"
            className={isSearchOpen || searchValue ? 'active' : ''}
            onClick={onOpenSearch}
          >
            <IconSearch /><span>Buscar</span>
          </button>
          <button
            type="button"
            className={orderCount > 0 ? 'has-order' : ''}
            onClick={onOpenCart}
          >
            <IconKikaBag />
            {orderCount > 0 ? <strong className="pan-nav-badge">{orderCount}</strong> : null}
            <span>Mi pedido</span>
          </button>
          <button type="button" onClick={onOpenSocialMenu}>
            <IconKikaUsers /><span>Nosotros</span>
          </button>
        </nav>
      </section>
    )
  }

  if (templateId === 'kika') {
    const sections = isSearchActive
      ? [
          {
            id: 'busqueda',
            label: `Resultados para "${searchQuery}"`,
            items: categoryItems,
          },
        ]
      : currentCategory
        ? [
            {
              ...currentCategory,
              items: categoryItems,
            },
          ]
        : categories.map((category) => ({
            ...category,
            items: category.items ?? [],
          }))
    const glutenTarget =
      categories.find((category) => slugify(category.label).includes('sin-gluten')) ??
      currentCategory

    return (
      <section className="section-block section-block-kika" data-menu-categories>
        {isSearchActive ? (
          <p className="kika-search-results">
            {categoryItems.length
              ? `${categoryItems.length} resultado${categoryItems.length === 1 ? '' : 's'} para "${searchQuery}"`
              : `No encontramos productos para "${searchQuery}"`}
          </p>
        ) : null}

        {!isSearchActive ? (
          <button
            type="button"
            className="kika-community-banner"
            onClick={onOpenCommunity}
            aria-label="Sumarte a la comunidad Kika"
          >
            <img src="/kika/banner2.png" alt="Sumate a la comunidad Kika" />
          </button>
        ) : null}

        {sections.map((section) => {
          const meta = getKikaCategoryMeta(section.label)
          const visibleItems = section.items
          const isCompact = !isSearchActive && !currentCategory

          if (!visibleItems.length) {
            return null
          }

          return (
            <article
              key={section.id}
              className={`kika-menu-section ${isCompact ? 'is-compact' : 'is-featured'}`}
              data-kika-section={section.id}
            >
              <div className="kika-section-head">
                <div>
                  <h2>
                    {meta.sectionTitle}
                    <span aria-hidden="true">
                      <IconKikaLeaf />
                    </span>
                  </h2>
                  <p>{meta.subtitle}</p>
                </div>
              </div>

              <div className={`kika-card-row ${isCompact ? 'compact' : 'featured'}`}>
                {visibleItems.map((item) => {
                  const productPoints = getProductLoyaltyPoints(item, loyaltySettings)
                  const hasProductPoints = Boolean(loyaltySettings?.enabled && productPoints > 0)

                  return (
                    <article key={item.id} className="kika-product-card">
                      <button
                        type="button"
                        className="kika-product-media"
                        onClick={() => onOpenDish(item)}
                        aria-label={`Ver ${item.name}`}
                      >
                        <KikaProductVisual item={item} category={section} />
                      </button>
                      <div className="kika-product-body">
                        <button
                          type="button"
                          className="kika-product-copy"
                          onClick={() => onOpenDish(item)}
                        >
                          <h3>{conCortes(item.name)}</h3>
                          {hasProductPoints ? (
                            <span className="kika-product-points">
                              +{productPoints} {pointsName}
                            </span>
                          ) : null}
                          {item.description ? <p>{item.description}</p> : null}
                        </button>
                        <button
                          type="button"
                          className="kika-favorite"
                          onClick={() => onAddItem(item)}
                          aria-label={`Agregar ${item.name}`}
                        >
                          <span aria-hidden="true">+</span>
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            </article>
          )
        })}

        {!isSearchActive ? (
          <button
            type="button"
            className="kika-gluten-banner"
            onClick={() => onSelectCategory?.(glutenTarget?.id)}
          >
            <span>
              <IconKikaLeaf />
            </span>
            <strong>
              Opciones sin gluten
              <small>y saludables</small>
            </strong>
            <em>{'>'}</em>
          </button>
        ) : null}

        <nav className="kika-bottom-nav" aria-label="Navegacion del menu">
          <button type="button" className="active" onClick={onNavigateHome}>
            <IconHome />
            <span>Inicio</span>
          </button>
          <button type="button" onClick={onNavigatePromos}>
            <IconKikaBook />
            <span>Menu</span>
          </button>
          <button
            type="button"
            className={orderCount > 0 ? 'has-order' : ''}
            onClick={onOpenCart}
          >
            <IconKikaBag />
            {orderCount > 0 ? <strong className="kika-nav-badge">{orderCount}</strong> : null}
            <span>Pedidos</span>
          </button>
          <button type="button" onClick={onOpenLoyalty}>
            <IconAward />
            <span>Premios</span>
          </button>
          <button type="button" onClick={onOpenSocialMenu}>
            <IconKikaUsers />
            <span>Nosotros</span>
          </button>
        </nav>
      </section>
    )
  }

  if (templateId === 'almendra') {
    const allItems = categories.flatMap((category) =>
      (category.items ?? []).map((item) => ({
        ...item,
        categoryLabel: item.categoryLabel ?? category.label,
      })),
    )
    const sections = isSearchActive
      ? [
          {
            id: 'busqueda',
            label: 'Resultados',
            items: categoryItems,
          },
        ]
      : currentCategory
        ? [
            {
              ...currentCategory,
              items: categoryItems,
            },
          ]
        : [
            {
              id: 'almendra-all',
              label: categories[0]?.label ?? 'Cafe',
              items: allItems,
            },
          ]

    return (
      <section className="section-block section-block-almendra" data-menu-categories>
        {isSearchActive ? (
          <p className="almendra-search-results">
            {categoryItems.length
              ? `${categoryItems.length} resultado${categoryItems.length === 1 ? '' : 's'} para "${searchQuery}"`
              : `No encontramos productos para "${searchQuery}"`}
          </p>
        ) : null}

        {sections.map((section) => {
          const sectionMeta = getAlmendraCategoryMeta(section.label)
          const visibleItems = section.items ?? []

          if (!visibleItems.length) {
            return isSearchActive ? (
              <p key={section.id} className="almendra-empty-category">
                No hay productos para mostrar.
              </p>
            ) : null
          }

          return (
            <article key={section.id} className="almendra-menu-section">
              <div className="almendra-section-head">
                <h2>
                  {isSearchActive ? 'Resultados' : sectionMeta.sectionTitle}
                  <IconKikaLeaf />
                </h2>
                <p>{isSearchActive ? 'Coincidencias de nuestra carta.' : sectionMeta.subtitle}</p>
              </div>

              <div className="almendra-product-list">
                {visibleItems.map((item) => (
                  <article key={item.id} className="almendra-product-item">
                    <button
                      type="button"
                      className="almendra-product-media"
                      onClick={() => onOpenDish(item)}
                      aria-label={`Ver ${item.name}`}
                    >
                      <AlmendraProductVisual item={item} category={{ label: item.categoryLabel ?? section.label }} />
                    </button>

                    <button
                      type="button"
                      className="almendra-product-copy"
                      onClick={() => onOpenDish(item)}
                    >
                      <h3>{conCortes(item.name)}</h3>
                      {item.description ? <p>{item.description}</p> : <p>Preparado con dedicacion.</p>}
                    </button>

                    <strong className="almendra-product-price">{item.price}</strong>

                    <button
                      type="button"
                      className="almendra-add-button"
                      onClick={() => onAddItem(item)}
                      aria-label={`Agregar ${item.name}`}
                    >
                      <IconPlus />
                    </button>
                  </article>
                ))}
              </div>
            </article>
          )
        })}

        {!isSearchActive ? (
          <article className="almendra-store-banner">
            <span className="almendra-store-media" aria-hidden="true">
              <IconAlmendraMark />
            </span>
            <div>
              <h3>Lleva la experiencia</h3>
              <p>Productos seleccionados para disfrutar en casa o regalar.</p>
            </div>
            <button type="button" onClick={onOpenSocialMenu}>
              Ver tienda
              <span>{'->'}</span>
            </button>
          </article>
        ) : null}

        <p className="almendra-footer-note">Gracias por ser parte de esta historia.</p>
      </section>
    )
  }

  if (templateId === 'florian') {
    const selectedCategory = currentCategory ?? categories[0] ?? null
    const sectionMeta = getFlorianCategoryMeta(selectedCategory?.label)

    return (
      <section className="section-block section-block-florian" data-menu-categories>
        {isSearchActive ? (
          <p className="florian-search-results">
            {categoryItems.length
              ? `${categoryItems.length} resultado${categoryItems.length === 1 ? '' : 's'} para "${searchQuery}"`
              : `No encontramos productos para "${searchQuery}"`}
          </p>
        ) : null}

        <div className="florian-section-head">
          <div>
            <h2>{isSearchActive ? 'RESULTADOS' : sectionMeta.sectionTitle}</h2>
            <span aria-hidden="true" />
          </div>
          <p>{isSearchActive ? 'Coincidencias del menu.' : sectionMeta.subtitle}</p>
        </div>

        {categoryItems.length ? (
          <div className="florian-product-grid">
            {categoryItems.map((item) => (
              <article key={item.id} className="florian-product-card">
                <button
                  type="button"
                  className="florian-product-media"
                  onClick={() => onOpenDish(item)}
                  aria-label={`Ver ${item.name}`}
                >
                  <FlorianProductVisual item={item} category={selectedCategory} />
                </button>

                <div className="florian-product-body">
                  <button
                    type="button"
                    className="florian-product-copy"
                    onClick={() => onOpenDish(item)}
                  >
                    <h3>{conCortes(item.name)}</h3>
                    {item.description ? <p>{item.description}</p> : null}
                  </button>
                  <div className="florian-product-footer">
                    <strong>{item.price}</strong>
                    <button
                      type="button"
                      className="florian-add-button"
                      onClick={() => onAddItem(item)}
                      aria-label={`Agregar ${item.name}`}
                    >
                      <IconPlus />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="florian-empty-category">Todavia no hay productos en esta categoria.</p>
        )}

        {!isSearchActive ? (
          <>
            <article className="florian-takeaway-banner">
              <span className="florian-takeaway-cup" aria-hidden="true">
                <IconKikaCup />
              </span>
              <div>
                <h3>¿Vas con prisa?</h3>
                <p>Pedi para llevar y disfruta donde quieras.</p>
              </div>
              <button type="button" onClick={onOpenCart}>
                Pedir ahora
                <span>{'>'}</span>
              </button>
            </article>

            <div className="florian-benefits" aria-label="Beneficios Florian">
              <span>
                <IconLeafMark />
                Granos seleccionados
              </span>
              <span>
                <IconHeart />
                Hecho con pasion
              </span>
              <span>
                <IconKikaCup />
                Experiencia Florian
              </span>
            </div>
          </>
        ) : null}

        <nav className="florian-bottom-nav" aria-label="Navegacion del menu">
          <button type="button" className="active" onClick={onNavigateHome}>
            <IconHome />
            <span>Inicio</span>
          </button>
          <button type="button" onClick={onNavigatePromos}>
            <IconKikaBook />
            <span>Menu</span>
          </button>
          <button type="button" onClick={onNavigatePromos}>
            <IconTicket />
            <span>Promos</span>
          </button>
          <button type="button" onClick={onNavigateHome}>
            <IconKikaPin />
            <span>Ubicacion</span>
          </button>
        </nav>
      </section>
    )
  }


  if (templateId === 'sabor-pampa') {
    const orderedCategories = categories
    const selectedCategory = currentCategory
    const getItemsWithCategoryLabel = (category) =>
      (category?.items ?? []).map((item) => ({
        ...item,
        categoryLabel: item.categoryLabel ?? category.label,
      }))
    const dailyMenuCategories = orderedCategories.filter((category) => isDailyMenuCategory(category))
    // Sin los botones "Menu gourmet / saludable / especial" (se sacaron a
    // pedido de Sabor a Pampa): el menu del dia se muestra entero.
    const dailyMenuItems = dailyMenuCategories.flatMap(cat => getItemsWithCategoryLabel(cat))
    const hasAnyDailyMenuItems = dailyMenuItems.length > 0

    const selectedCategoryItems = selectedCategory ? getItemsWithCategoryLabel(selectedCategory) : []
    const homeCategorySections = orderedCategories
      .map((category) => ({
        ...category,
        items: getItemsWithCategoryLabel(category),
      }))
      .filter((category) => category.items.length && (!hasAnyDailyMenuItems || !isDailyMenuCategory(category)))
    const homeItems = homeCategorySections.flatMap((category) => category.items)
    const highlightedItems = isSearchActive
      ? categoryItems
      : [
          ...(categories.find((category) => isPromoCategoryLabel(category.label))?.items ?? []),
          ...(selectedCategory ? selectedCategoryItems : homeItems),
        ].filter(Boolean)
    const uniqueHighlightedItems = highlightedItems.filter(
      (item, index, list) => list.findIndex((entry) => entry.id === item.id) === index,
    )
    const uniqueDailyMenuItems = dailyMenuItems.filter(
      (item, index, list) => list.findIndex((entry) => entry.id === item.id) === index,
    )
    const featuredItems = hasAnyDailyMenuItems ? uniqueDailyMenuItems : uniqueHighlightedItems.slice(0, 4)
    const featuredTitle = hasAnyDailyMenuItems ? (dailyMenuCategories[0]?.label || 'Menu del dia') : 'Destacados'
    const listItems = isSearchActive ? categoryItems : selectedCategoryItems

    // Tarjetas de la plantilla de hamburgueserias (theme_overrides.tarjetasBurger):
    // el local puede usar la portada y el resto de Sabor a Pampa y conservar sus
    // tarjetas de siempre (corazon, foto, titulo, precio y boton de agregar).
    const renderTarjetaBurger = (item) => {
      const [title, accent] = getBurgerDishParts(item, {
        marcaPropia: Boolean(presentation?.branding?.esPropio),
      })
      const sinMedia = !(item.video || item.hasCustomImage)
      return (
        <article key={item.id} className={`burger-dish-card ${sinMedia ? 'no-media' : ''}`}>
          <button
            type="button"
            className={`burger-favorite ${esFavorito(item) ? 'favorito' : ''}`}
            aria-label={esFavorito(item) ? `Quitar ${item.name} de favoritos` : `Guardar ${item.name} en favoritos`}
            aria-pressed={esFavorito(item)}
            onClick={() => alternarFavorito(item)}
          >
            <IconHeart />
          </button>

          {!sinMedia ? (
            <button type="button" className="burger-dish-media" onClick={() => onOpenDish(item)} aria-label={`Ver ${item.name}`}>
              {renderProductMedia(item)}
            </button>
          ) : null}

          <div className="burger-dish-body">
            <button type="button" className="burger-dish-copy" onClick={() => onOpenDish(item)}>
              <h3>
                <span>{title}</span>
                {accent ? <strong>{accent}</strong> : null}
              </h3>
              <p>{item.description}</p>
            </button>

            <div className="burger-dish-footer">
              <strong>{item.price}</strong>
              <button type="button" className="burger-add-button" onClick={() => onAddItem(item)} aria-label={`Agregar ${item.name}`}>
                <IconPlus />
              </button>
            </div>
          </div>
        </article>
      )
    }

    const renderPampaProductCards = (items, { showRibbon = true } = {}) => presentation.theme?.tarjetasBurger ? (
      <div className="burger-card-grid">{items.map(renderTarjetaBurger)}</div>
    ) : (
      <div className="pampa-product-list">
        {items.map((item, index) => {
          const productMedia = renderProductMedia(item)
          const hasMedia = Boolean(productMedia)
          const shouldShowRibbon = showRibbon && index === 0

          return (
            <article
              key={item.id}
              className={`pampa-product-card${hasMedia ? '' : ' no-media'}${
                !hasMedia && shouldShowRibbon ? ' has-ribbon' : ''
              }`}
            >
              {hasMedia ? (
                <button
                  type="button"
                  className="pampa-product-media"
                  onClick={() => onOpenDish(item)}
                  aria-label={`Ver ${item.name}`}
                >
                  {shouldShowRibbon ? <span className="pampa-favorite-ribbon">Mas pedida</span> : null}
                  {productMedia}
                </button>
              ) : shouldShowRibbon ? (
                <span className="pampa-favorite-ribbon">Mas pedida</span>
              ) : null}

              <div className="pampa-product-body">
                <button
                  type="button"
                  className="pampa-product-copy"
                  onClick={() => onOpenDish(item)}
                >
                  <h3>{conCortes(item.name)}</h3>
                  {item.categoryLabel ? (
                    <span className="pampa-product-category">{item.categoryLabel}</span>
                  ) : null}
                  {item.description ? <p>{item.description}</p> : null}
                </button>
                <div className="pampa-product-footer">
                  <strong>{item.price}</strong>
                  <button
                    type="button"
                    className="pampa-add-button"
                    onClick={() => onAddItem(item)}
                    aria-label={`Agregar ${item.name}`}
                  >
                    <IconPlus />
                  </button>
                </div>
              </div>
            </article>
          )
        })}
      </div>
    )

    const renderPampaProductSection = ({
      id,
      title,
      subtitle,
      items,
      showRibbon = true,
      isHomeSection = false,
      onVerTodo = null,
    }) => (
      <article key={id} className={`pampa-product-section${isHomeSection ? ' is-home-section' : ''}`}>
        <div className="pampa-section-heading">
          <h2>{title}</h2>
          <span aria-hidden="true" />
          {onVerTodo ? (
            <button type="button" className="kiosco-ver-todo" onClick={onVerTodo}>
              Ver todo
            </button>
          ) : null}
        </div>
        {subtitle ? <p>{subtitle}</p> : null}

        {items.length ? (
          renderPampaProductCards(items, { showRibbon })
        ) : (
          <p className="pampa-empty-category">Todavia no hay productos en esta categoria.</p>
        )}
      </article>
    )

    return (
      <section className="section-block section-block-sabor-pampa" data-menu-categories>
        {isSearchActive ? (
          <p className="pampa-search-results">
            {categoryItems.length
              ? `${categoryItems.length} resultado${categoryItems.length === 1 ? '' : 's'} para "${searchQuery}"`
              : `No encontramos productos para "${searchQuery}"`}
          </p>
        ) : null}

        {!isSearchActive && !presentation.theme?.modoKiosco && (featuredItems.length || hasAnyDailyMenuItems) ? (
          <article className="pampa-featured-section">
            <div className="pampa-section-heading">
              <h2>{featuredTitle}</h2>
              <span aria-hidden="true" />
            </div>

            <div 
              className="pampa-featured-row"
              onScroll={(e) => {
                const child = e.target.firstElementChild
                if (!child) return
                const scrollLeft = e.target.scrollLeft
                const width = child.offsetWidth + 16
                const newActive = Math.round(scrollLeft / width)
                if (newActive !== activeFeaturedIndex) {
                  setActiveFeaturedIndex(newActive)
                }
              }}
            >
              {featuredItems.map((item, index) => {
                const productMedia = renderProductMedia(item)
                const hasMedia = Boolean(productMedia)

                return (
                  <article key={item.id} className={`pampa-featured-card${hasMedia ? '' : ' no-media'}`}>
                    {hasMedia ? (
                      <button
                        type="button"
                        className="pampa-featured-media"
                        onClick={() => onOpenDish(item)}
                        aria-label={`Ver ${item.name}`}
                      >
                        {(() => {
                          const badge = getSaborPampaBadgeText(item, index, item.categoryLabel)
                          return badge ? <span className="pampa-card-badge">{badge}</span> : null
                        })()}
                        {productMedia}
                      </button>
                    ) : (
                      (() => {
                        const badge = getSaborPampaBadgeText(item, index, item.categoryLabel)
                        return badge ? <span className="pampa-card-badge">{badge}</span> : null
                      })()
                    )}
                    <button
                      type="button"
                      className="pampa-featured-copy"
                      onClick={() => onOpenDish(item)}
                    >
                      <h3>{conCortes(item.name)}</h3>
                      {item.categoryLabel ? (
                        <span className="pampa-product-category">{item.categoryLabel}</span>
                      ) : null}
                      {item.description ? <p>{item.description}</p> : null}
                      <strong>{item.price}</strong>
                    </button>
                  </article>
                )
              })}
            </div>

            <div className="pampa-slider-dots" aria-hidden="true">
              {featuredItems.map((item, index) => (
                <span key={item.id} className={index === activeFeaturedIndex ? 'active' : ''} />
              ))}
            </div>
          </article>
        ) : null}

        {isSearchActive || selectedCategory
          ? renderPampaProductSection({
              id: 'selected-products',
              title: isSearchActive ? 'Resultados' : selectedCategory?.label ?? 'Elegi tu favorita',
              subtitle: !isSearchActive ? getSaborPampaSectionSubtitle(selectedCategory?.label, presentation.theme?.sinSubtituloGenerico === true) : '',
              items: listItems,
            })
          : homeCategorySections.length
            ? homeCategorySections.map((category) =>
                renderPampaProductSection({
                  id: category.id,
                  title: category.label,
                  subtitle: getSaborPampaSectionSubtitle(category.label, presentation.theme?.sinSubtituloGenerico === true),
                  items: category.items,
                  showRibbon: false,
                  isHomeSection: true,
                  // Kiosco: cada categoria es un slider; "Ver todo" abre la grilla.
                  onVerTodo: presentation.theme?.modoKiosco ? () => onSelectCategory(category.id) : null,
                }),
              )
            : renderPampaProductSection({
                id: 'empty-products',
                title: 'Nuestro menu',
                subtitle: '',
                items: [],
              })}

      </section>
    )
  }

  if (templateId === 'burger') {
    const promoTarget = findExplicitPromosCategory(categories)
    const comboBannerSrc = isHostLikeAccount(accountId, templateId)
      ? '/host/banner.png'
      : '/burger/footer.png'
    const comboBannerAlt = isHostLikeAccount(accountId, templateId)
      ? 'Banner promocional Host.'
      : 'El match perfecto. Combo clasico.'
    // Sin promos, combos ni bebidas no hay adonde mandar al cliente, y el
    // banner es arte de otra marca ("El match perfecto. Combo clasico.")
    // anunciando algo que este local no vende. Antes caia en currentCategory,
    // que ademas es la categoria que ya esta mirando.
    // Con marca propia tampoco: el banner muestra un combo con Coca-Cola de
    // otra marca, aunque el local tenga bebidas.
    const comboTarget = presentation?.branding?.esPropio
      ? null
      : promoTarget ??
      findCombosCategory(categories) ??
      categories.find((category) => slugify(category.label).includes('bebida')) ??
      null

    // Recien entrando (sin categoria ni busqueda activa) se arma una seccion
    // por categoria, cada una con su titulo, en vez de un unico grid con
    // solo los productos de la primera categoria. Sin esto el cliente
    // aterrizaba viendo unicamente "Hamburguesas" y el resto de la carta
    // quedaba escondido hasta tocar otro chip.
    const showAllSections = !isSearchActive && !currentCategory
    const sections = showAllSections
      ? categories
          .filter((category) => !category?.hiddenFromBar && category.items?.length)
          .map((category) => ({
            id: category.id,
            // Mismo texto que su chip (getBurgerCategoryChipLabel ya
            // resuelve colisiones tipo "Bebidas" vs "Bebidas con alcohol").
            label: getBurgerCategoryChipLabel(category, categories),
            items: category.items,
          }))
      : [{ id: currentCategory?.id ?? 'resultados', label: currentCategory?.label ?? '', items: categoryItems }]

    function renderBurgerCard(item) {
      const [title, accent] = getBurgerDishParts(item, {
        marcaPropia: Boolean(presentation?.branding?.esPropio),
      })
      const hasActualMedia = Boolean(item.video || item.hasCustomImage)
      // Sin foto/video real, la caja de media quedaba vacia (el fallback de
      // renderProductMedia no dibuja nada, solo el <button> hueco). Antes
      // esto solo se corregia para cuentas detectadas como Host; se aplica
      // a cualquier producto sin media, sea la cuenta que sea.
      const hideEmptyMedia = !hasActualMedia

      return (
        <article key={item.id} className={`burger-dish-card ${hideEmptyMedia ? 'no-media' : ''}`}>
          <button
            type="button"
            className={`burger-favorite ${esFavorito(item) ? 'favorito' : ''}`}
            aria-label={esFavorito(item) ? `Quitar ${item.name} de favoritos` : `Guardar ${item.name} en favoritos`}
            aria-pressed={esFavorito(item)}
            onClick={() => alternarFavorito(item)}
          >
            <IconHeart />
          </button>

          {!hideEmptyMedia ? (
            <button
              type="button"
              className="burger-dish-media"
              onClick={() => onOpenDish(item)}
              aria-label={`Ver ${item.name}`}
            >
              {renderProductMedia(item)}
            </button>
          ) : null}

          <div className="burger-dish-body">
            <button type="button" className="burger-dish-copy" onClick={() => onOpenDish(item)}>
              <h3>
                <span>{title}</span>
                {accent ? <strong>{accent}</strong> : null}
              </h3>
              <p>{item.description}</p>
            </button>

            <div className="burger-dish-footer">
              <strong>{item.price}</strong>
              <button
                type="button"
                className="burger-add-button"
                onClick={() => onAddItem(item)}
                aria-label={`Agregar ${item.name}`}
              >
                <IconPlus />
              </button>
            </div>
          </div>
        </article>
      )
    }

    return (
      <section className="section-block section-block-burger">
        {isSearchActive ? (
          <p className="burger-search-results">
            {categoryItems.length
              ? `${categoryItems.length} resultado${categoryItems.length === 1 ? '' : 's'} para "${searchQuery}"`
              : `No encontramos productos para "${searchQuery}"`}
          </p>
        ) : null}

        {sections.map((section) =>
          section.items.length ? (
            <div key={section.id} className="burger-section">
              {showAllSections ? <h2 className="burger-section-title">{section.label}</h2> : null}
              <div className="burger-card-grid">{section.items.map(renderBurgerCard)}</div>
            </div>
          ) : null,
        )}

        {comboTarget && !isSearchActive ? (
          <article className="burger-combo-banner burger-footer-banner" data-burger-promos>
            <button
              type="button"
              onClick={() => {
                onSelectCategory?.(comboTarget?.id)
                onNavigatePromos?.()
              }}
              aria-label="Ver combo clasico"
            >
              <img src={comboBannerSrc} alt={comboBannerAlt} />
            </button>
          </article>
        ) : null}

        <nav
          className={`burger-bottom-nav ${promoTarget ? 'has-secondary-action' : 'no-secondary-action'}`}
          aria-label="Navegacion del menu"
        >
          <button type="button" className="active bottom-nav-home" onClick={onNavigateHome}>
            <IconFlame />
            <span>Inicio</span>
          </button>
          <button type="button" className="burger-bottom-primary" onClick={onOpenCart}>
            <IconFlame />
          </button>
          {promoTarget ? (
            <button
              type="button"
              className="bottom-nav-promo"
              onClick={() => {
                onSelectCategory?.(promoTarget.id)
                onNavigatePromos?.()
              }}
            >
              <IconTicket />
              <span>Promos</span>
            </button>
          ) : null}
          <button type="button" className="bottom-nav-points" onClick={onOpenLoyalty}>
            <IconAward />
            <span>Mis puntos</span>
          </button>
        </nav>
      </section>
    )
  }

  if (templateId === 'blue-burger') {
    const highlightedItems = categoryItems.slice(0, 3)
    const comboCategory = findCombosCategory(categories) ?? findExplicitPromosCategory(categories)
    const comboTarget =
      comboCategory ??
      categories.find((category) => slugify(category.label).includes('bebida') && category.items?.length) ??
      null

    return (
      <section className="section-block section-block-blue-burger" data-menu-categories>
        <div className="blue-burger-section-title">
          <span aria-hidden="true" />
          <h2>Nuestras hamburguesas</h2>
          <span aria-hidden="true" />
        </div>

        <div className="blue-burger-list">
          {highlightedItems.map((item, index) => (
            <article key={item.id} className="blue-burger-card">
              <button
                type="button"
                className="blue-burger-card-media"
                onClick={() => onOpenDish(item)}
                aria-label={`Ver ${item.name}`}
              >
                {index === 0 ? <span className="blue-burger-card-badge">Mas pedida</span> : null}
                {slugify(item.name).includes('veggie') ? (
                  <span className="blue-burger-card-badge is-veggie">Veggie</span>
                ) : null}
                {renderProductMedia(item)}
              </button>

              <div className="blue-burger-card-body">
                <button
                  type="button"
                  className="blue-burger-card-copy"
                  onClick={() => onOpenDish(item)}
                >
                  <h3>{getBlueBurgerTitle(item)}</h3>
                  <p>{item.description}</p>
                  <strong>{item.price}</strong>
                </button>
                <button
                  type="button"
                  className="blue-burger-add-button"
                  onClick={() => onAddItem(item)}
                  aria-label={`Agregar ${item.name}`}
                >
                  <IconPlus />
                </button>
              </div>
            </article>
          ))}
        </div>

        {comboTarget ? (
          <article className="blue-burger-combo-card" data-burger-promos>
            <div>
              <h3>Combos que te encantan</h3>
              <button
                type="button"
                onClick={() => {
                  onSelectCategory?.(comboTarget.id)
                  onNavigatePromos?.()
                }}
              >
                <IconTicket />
                Ver combos
              </button>
            </div>
            <div className="blue-burger-combo-art" aria-hidden="true">
              <IconFries />
              <IconDrink />
            </div>
          </article>
        ) : null}

        <nav
          className={`blue-burger-bottom-nav ${comboTarget ? 'has-secondary-action' : 'no-secondary-action'}`}
          aria-label="Navegacion del menu"
        >
          <button type="button" className="active bottom-nav-home" onClick={onNavigateHome}>
            <IconHome />
            <span>Inicio</span>
          </button>
          {comboTarget ? (
            <button
              type="button"
              className="bottom-nav-promo"
              onClick={() => {
                onSelectCategory?.(comboTarget.id)
                onNavigatePromos?.()
              }}
            >
              <IconFries />
              <span>Combos</span>
            </button>
          ) : null}
          <button type="button" className="bottom-nav-points" onClick={onOpenLoyalty}>
            <IconAward />
            <span>Mis puntos</span>
          </button>
          <button type="button" className="bottom-nav-cart" onClick={onOpenCart}>
            <IconCart />
            <span>Contacto</span>
          </button>
        </nav>
      </section>
    )
  }

  if (templateId === 'host') {
    const highlightedItems = categoryItems
    const promoTarget = findExplicitPromosCategory(categories)
    const extrasTarget =
      categories.find((category) => {
        const key = slugify(category.label)
        return key.includes('extra') || key.includes('salsa')
      }) ??
      categories.find((category) => {
        const key = slugify(category.label)
        return key.includes('guarnicion') || key.includes('papa')
      }) ??
      currentCategory
    const hostBannerImage = getHostHeroArtImage(
      presentation,
      highlightedItems[0] ?? currentCategory?.items?.[0] ?? null,
    )

    return (
      <section className="section-block section-block-host" data-menu-categories>
        <div className="host-section-head">
          <div className="host-section-heading-row">
            <span className="host-section-flame-wrap">
              <span className="host-section-flame">
                <IconFlame />
              </span>
              <span className="host-section-flame-line" aria-hidden="true" />
            </span>
            <div className="host-section-title-copy">
              <h2>{String(currentCategory?.label ?? 'Combos').toUpperCase()}</h2>
              <p>{getHostSectionSubtitle(currentCategory?.label)}</p>
            </div>
          </div>
        </div>

        <div className="host-card-grid">
          {highlightedItems.map((item, index) => {
            const productMedia = renderProductMedia(item)

            return (
              <article key={item.id} className={`host-dish-card ${productMedia ? '' : 'no-media'}`}>
                <span className="host-dish-badge">{getHostBadgeText(item, index, currentCategory?.label)}</span>

                {productMedia ? (
                  <button
                    type="button"
                    className="host-dish-media"
                    onClick={() => onOpenDish(item)}
                    aria-label={`Ver ${item.name}`}
                  >
                    {productMedia}
                  </button>
                ) : null}

                <div className="host-dish-body">
                  <button
                    type="button"
                    className="host-dish-copy"
                    onClick={() => onOpenDish(item)}
                  >
                    <h3>{getHostDisplayTitle(item)}</h3>
                    <p>{item.description}</p>
                  </button>

                  <div className="host-dish-footer">
                    <strong>{item.price}</strong>
                    <button
                      type="button"
                      className="host-add-button"
                      onClick={() => onAddItem(item)}
                      aria-label={`Agregar ${item.name}`}
                    >
                      <IconPlus />
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>

        <article className="host-extra-banner" data-host-extras>
          <div className="host-extra-copy">
            <h3>
              <span>EXTRA</span>
              <strong>CRYSPY?</strong>
            </h3>
            <p>Suma mas sabor a tu combo!</p>
            <button
              type="button"
              onClick={() => {
                onSelectCategory?.(extrasTarget?.id)
                onNavigatePromos?.()
              }}
            >
              Ver extras
              <span>{'>'}</span>
            </button>
          </div>
          <div className="host-extra-art" aria-hidden="true">
            <span className="host-extra-sauce host-extra-sauce-light" />
            <span className="host-extra-sauce host-extra-sauce-dark" />
            {hostBannerImage ? (
              <img src={hostBannerImage} alt="" />
            ) : (
              <HostMediaPlaceholder />
            )}
          </div>
        </article>

        <nav
          className={`host-bottom-nav ${promoTarget ? 'has-secondary-action' : 'no-secondary-action'}`}
          aria-label="Navegacion del menu"
        >
          <button type="button" className="active bottom-nav-home" onClick={onNavigateHome}>
            <IconHome />
            <span>Inicio</span>
          </button>
          {promoTarget ? (
            <button
              type="button"
              className="bottom-nav-promo"
              onClick={() => {
                onSelectCategory?.(promoTarget.id)
                onNavigatePromos?.()
              }}
            >
              <IconSpark />
              <span>Promos</span>
            </button>
          ) : null}
          <button type="button" className="host-bottom-primary" onClick={onOpenCart}>
            <IconFlame />
            <span>Pedi ahora</span>
          </button>
          <button type="button" className="bottom-nav-points" onClick={onOpenLoyalty}>
            <IconAward />
            <span>Mis puntos</span>
          </button>
        </nav>
      </section>
    )
  }

  if (templateId === 'pizzeria') {
    // Esta grilla es el unico listado de la plantilla: no hay "ver mas". Cortar
    // en 4 dejaba el resto de la categoria sin forma de llegar; no se notaba
    // porque los locales que la usaban tenian 3 o 4 productos por categoria.
    //
    // El cartel de bebidas es un dibujo fijo con un boton que lleva a esa
    // categoria: el local que no vende bebidas no lo lleva, porque el boton no
    // iria a ningun lado.
    const categoriaDeBebidas = categories.find((category) =>
      slugify(category.label).includes('bebida'),
    )

    // En la grilla el nombre va en mayusculas y grande, con la categoria a la
    // vista, asi que se le saca el prefijo ("Pizza de choclo" -> "DE CHOCLO").
    // En la lista el nombre se lee como texto corriente y cortado queda mal, asi
    // que ahi va entero.
    const enLista = presentation?.cards?.style === 'pizzeria-lista'
    const tituloDelPlato = (item) =>
      enLista ? String(item?.name ?? '').trim() : getPizzeriaDishTitle(item)

    // Sin categoria elegida se arma una seccion por categoria, cada una con su
    // titulo, en vez de una sola grilla con la primera. Es lo que ya hace la
    // plantilla de hamburguesas, por el mismo motivo: el cliente aterrizaba
    // viendo una categoria y el resto de la carta quedaba escondido.
    const secciones =
      !currentCategory && !isSearchActive
        ? categories
            .filter((category) => !category?.hiddenFromBar && category.items?.length)
            .map((category) => ({ id: category.id, label: category.label, items: category.items }))
        : [{ id: currentCategory?.id ?? 'resultados', label: '', items: categoryItems }]

    return (
      <>
        {secciones.map((seccion) => (
      <section key={seccion.id} className="section-block section-block-pizzeria">
        {seccion.label ? <h2 className="pizzeria-section-title">{seccion.label}</h2> : null}
        <div className="pizzeria-card-grid">
          {seccion.items.map((item) => (
            <article
              key={item.id}
              // El producto sin foto propia no lleva el recuadro de la imagen:
              // vacio quedaba un hueco. La card pasa a ser solo texto.
              className={`pizzeria-dish-card${hasProductMedia(item) ? '' : ' pizzeria-dish-card-texto'}`}
            >
              {hasProductMedia(item) ? (
                <button type="button" className="pizzeria-dish-media" onClick={() => onOpenDish(item)}>
                  {renderProductMedia(item)}
                </button>
              ) : null}

              <div className="pizzeria-dish-body">
                <button type="button" className="pizzeria-dish-copy" onClick={() => onOpenDish(item)}>
                  <h3>{tituloDelPlato(item)}</h3>
                  <p>{item.description}</p>
                </button>

                <div className="pizzeria-dish-footer">
                  <strong>{item.price}</strong>
                  <button
                    type="button"
                    className="pizzeria-add-button"
                    onClick={() => onAddItem(item)}
                    aria-label={`Agregar ${item.name}`}
                  >
                    <IconPlus />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
        ))}

        {/* El cartel de bebidas cierra la carta: va una sola vez al final, no
            debajo de cada categoria. */}
        {categoriaDeBebidas ? (
          <article className="pizzeria-drinks-banner">
            <img className="pizzeria-footer-art" src="/pizzeria/footer2.png" alt="" aria-hidden="true" />
            <button
              type="button"
              className="pizzeria-footer-hitbox"
              onClick={() => onSelectCategory?.(categoriaDeBebidas.id)}
              aria-label="Ver bebidas"
            />
            <div className="pizzeria-drinks-copy">
              <strong>¿ALGO PARA TOMAR?</strong>
              <button
                type="button"
                className="pizzeria-drinks-button"
                onClick={() => onSelectCategory?.(categoriaDeBebidas.id)}
              >
                VER BEBIDAS
                <span className="pizzeria-drinks-icon">
                  <IconDrink />
                </span>
              </button>
            </div>
          </article>
        ) : null}

        {/* Un dibujo de la marca que cierra la carta (theme.ilustracion, una
            direccion de imagen). Solo si el local lo cargo; va al final para no
            empujar los productos hacia abajo. */}
        {presentation?.theme?.ilustracion && !isSearchActive ? (
          <div className="pizzeria-ilustracion" aria-hidden="true">
            <img src={presentation.theme.ilustracion} alt="" loading="lazy" decoding="async" />
          </div>
        ) : null}
      </>
    )
  }

  if (templateId === 'gelato') {
    // Con un solo tipo cargado, la pantalla de "elegi tipo" es un paso de mas:
    // una sola tarjeta que lleva a los tamaños. En ese caso se muestran los
    // tamaños directamente, que es lo primero que el cliente tiene que decidir.
    if (gelatoFormats.length <= 1 && gelatoSizeOptions.length) {
      const portada = configHeladeria.portada
      // Las categorias se buscan por nombre; si el local la renombro, el atajo
      // simplemente no lleva a ningun lado en vez de romper la pantalla.
      const irACategoria = (nombre) => {
        const destino = categories.find((c) => slugify(c.label) === slugify(nombre))
        const el = destino ? document.getElementById(`carta-${destino.id}`) : null
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
      return (
        <section className="section-block">
          {portada ? (
            <div className="gelato-portada">
              {portada.hero ? (
                <img className="gelato-portada-hero" src={portada.hero} alt={portada.alt} />
              ) : null}
              {portada.kicker || portada.titulo || portada.subtitulo ? (
                <header className="gelato-portada-head">
                  {portada.kicker ? (
                    <span className="gelato-tamanos-kicker">
                      {portada.kicker}
                      <i aria-hidden="true" />
                    </span>
                  ) : null}
                  {portada.titulo ? <h2>{portada.titulo}</h2> : null}
                  {portada.subtitulo ? <p>{portada.subtitulo}</p> : null}
                </header>
              ) : null}
              {portada.atajos.length ? (
                <div className="gelato-atajos">
                  {portada.atajos.map((atajo) => (
                    <button
                      key={atajo.label}
                      type="button"
                      className="gelato-atajo"
                      onClick={() => irACategoria(atajo.categoria)}
                    >
                      {atajo.imagen ? <img src={atajo.imagen} alt="" aria-hidden="true" /> : null}
                      <span>
                        {atajo.label}
                        <i aria-hidden="true">→</i>
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
              {portada.destacados.length ? (
                <div className="gelato-destacados">
                  <div className="gelato-destacados-head">
                    <h2>{portada.tituloLista || 'Nuestros productos'}</h2>
                    <button
                      type="button"
                      onClick={() =>
                        document
                          .querySelector('.gelato-carta-categoria')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      }
                    >
                      Ver todos ›
                    </button>
                  </div>
                  {portada.destacados.map((card) => (
                    <button
                      key={card.titulo}
                      type="button"
                      className="gelato-destacado"
                      onClick={() => irACategoria(card.categoria)}
                    >
                      {card.imagen ? <img src={card.imagen} alt="" aria-hidden="true" /> : null}
                      <span className="gelato-destacado-copy">
                        <strong>{card.titulo}</strong>
                        {card.subtitulo ? <small>{card.subtitulo}</small> : null}
                        {card.chip ? <em>{card.chip}</em> : null}
                      </span>
                      <span className="gelato-destacado-flecha" aria-hidden="true">›</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          <header className="gelato-tamanos-head">
            <span className="gelato-tamanos-kicker">
              Armá tu pedido
              <i aria-hidden="true" />
            </span>
            <h2>Elegí tu tamaño</h2>
            <p>Después armás el pote con los gustos que quieras.</p>
          </header>
          {/* El sello y el tope de gustos los elige el local desde el sistema:
              sin datos de venta no hay forma de saber cual es el mas pedido, y
              marcar uno al azar seria decirle al cliente algo que no sabemos. */}
          <div className="gelato-size-list gelato-size-list-entrada">
            {gelatoSizeOptions.map((size) => {
              const sello = selloDeTamano(size, configHeladeria)

              return (
                <button
                  key={size.id}
                  type="button"
                  className={`gelato-size-card ${sello ? 'destacado' : ''}`}
                  onClick={() => onOpenGelatoBuilder('kilo', 3, size.id)}
                >
                  {sello ? (
                    <span className="gelato-size-badge">
                      <IconEstrella />
                      {sello}
                    </span>
                  ) : null}
                  {configHeladeria.sinFotos || configHeladeria.sinFotosTamanos ? null : (
                    <div className="gelato-size-visual">
                      <img src={size.image} alt="" aria-hidden="true" />
                    </div>
                  )}
                  <div className="gelato-size-copy">
                    <strong>{size.name}</strong>
                    <span>{size.price}</span>
                    <small>
                      <IconCucurucho />
                      Hasta {topeDeSabores(size, configHeladeria)} sabores
                    </small>
                  </div>
                  <span className="gelato-size-flecha" aria-hidden="true">›</span>
                </button>
              )
            })}
          </div>

          {/* PROMOS. Van abajo de los tamaños, que es lo primero que el cliente
              tiene que decidir: arriba competirian con la eleccion.

              El cartel entero es la promo —precio, condicion y letra chica van
              dibujados adentro—, asi que no se le escribe nada encima. La que
              se puede pedir es un boton de verdad; la que no, una imagen que no
              finge serlo. */}
          {configHeladeria.promos.length ? (
            <div className="gelato-promos">
              {configHeladeria.promos.map((promo) => {
                const cartel = (
                  <img
                    className="gelato-promo"
                    src={promo.imagen}
                    alt={promo.alt}
                    width={promo.ancho}
                    height={promo.alto}
                  />
                )

                return promoSePuedePedir(promo) ? (
                  <button
                    key={promo.imagen}
                    type="button"
                    className="gelato-promo-boton"
                    onClick={() => onAbrirPromo(promo)}
                  >
                    {cartel}
                  </button>
                ) : (
                  <span key={promo.imagen} className="gelato-promo-fijo">{cartel}</span>
                )
              })}
            </div>
          ) : null}

          {/* CARTA. Solo los locales que la prenden (heladeria.carta): el resto
              de sus categorias, como lista de productos con precio. */}
          {configHeladeria.carta
            ? categories
                .filter(
                  (category) =>
                    category?.items?.length &&
                    !category.soloEleccion &&
                    !slugify(category.label).includes('formato-tamano') &&
                    !category.items.some((item) => item.pideEleccion),
                )
                .map((category) => (
                  <div key={category.id} id={`carta-${category.id}`} className="gelato-carta-categoria">
                    <div className="gelato-carta-titulo">
                      <h2>{category.label}</h2>
                      <span>{category.items.length}</span>
                    </div>
                    <div className="gelato-carta-lista">
                      {category.items.map((item) => (
                        <div key={item.id} className="gelato-carta-fila">
                          {item.hasCustomImage ? (
                            <button
                              type="button"
                              className="gelato-carta-foto"
                              onClick={() => onOpenDish(item)}
                              aria-label={item.name}
                            >
                              <img src={item.image} alt="" loading="lazy" />
                            </button>
                          ) : null}
                          <button type="button" className="gelato-carta-info" onClick={() => onOpenDish(item)}>
                            <strong>{item.name}</strong>
                            {item.description ? <small>{item.description}</small> : null}
                          </button>
                          <span className="gelato-carta-precio">{item.price}</span>
                          <button
                            type="button"
                            className="gelato-carta-mas"
                            onClick={() => onAddItem(item)}
                            aria-label={`Agregar ${item.name}`}
                          >
                            <IconPlus />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
            : null}
        </section>
      )
    }

    return (
      <section className="section-block">
        <div className="gelato-format-stack">
          {gelatoFormats.map((format) => (
            <button
              key={format.id}
              type="button"
              className={`gelato-format-card ${format.enabled ? 'active' : 'disabled'}`}
              onClick={() => format.enabled && onOpenGelatoBuilder(format.id, 2)}
              disabled={!format.enabled}
            >
              <div className="gelato-format-copy">
                <h3>
                  {format.title.split(' ').slice(0, 1).join(' ')}
                  <br />
                  {format.title.split(' ').slice(1).join(' ')}
                </h3>
                <p>{format.description}</p>
              </div>

              <div className={`gelato-format-visual gelato-format-visual-${format.id}`}>
                <img className="gelato-format-image gelato-format-image-main" src={format.image} alt={format.title} />
                {format.secondaryImage ? (
                  <img
                    className="gelato-format-image gelato-format-image-secondary"
                    src={format.secondaryImage}
                    alt=""
                    aria-hidden="true"
                  />
                ) : null}
              </div>
            </button>
          ))}
        </div>

        <article className="gelato-loyalty-banner">
          <img
            className="gelato-loyalty-mascot"
            src="/gelato/heladito.png"
            alt=""
            aria-hidden="true"
          />
          <span className="gelato-loyalty-spark" aria-hidden="true">
            ♡
          </span>
          <div className="gelato-loyalty-copy">
            <strong>¡Acumulá puntos!</strong>
            <p>Por cada compra ganás puntos canjeables por helados gratis.</p>
          </div>
          <button type="button" className="gelato-loyalty-action" aria-label="Ver puntos">
            {'>'}
          </button>
        </article>
      </section>
    )
  }

  if (templateId === 'bistro') {
    const featuredItem = categoryItems[0]
    const secondaryItems = categoryItems.slice(1)

    return (
      <section className="section-block">
        <div className="section-heading">
          <h2>{(currentCategory?.label ?? 'Seleccion').toUpperCase()}</h2>
          <button type="button">Ver todo</button>
        </div>

        {featuredItem ? (
          // Sin foto, el recuadro de la imagen queda como un hueco blanco de
          // media pantalla arriba del producto: ahi la card es solo texto.
          <article className={`bistro-feature-card${hasProductMedia(featuredItem) ? '' : ' bistro-feature-card-texto'}`}>
            {hasProductMedia(featuredItem) ? (
              <button type="button" className="bistro-feature-media" onClick={() => onOpenDish(featuredItem)}>
                {renderProductMedia(featuredItem)}
              </button>
            ) : null}
            <div className="bistro-feature-body">
              <span className="bistro-feature-badge">DESTACADO</span>
              <button type="button" className="dish-main" onClick={() => onOpenDish(featuredItem)}>
                <h3>{conCortes(featuredItem.name)}</h3>
                {featuredItem.description ? <p>{featuredItem.description}</p> : null}
              </button>
              <div className="dish-footer">
                <strong>{featuredItem.price}</strong>
                <button
                  type="button"
                  className="add-button"
                  onClick={() => onAddItem(featuredItem)}
                  aria-label={`Agregar ${featuredItem.name}`}
                >
                  <IconPlus />
                </button>
              </div>
            </div>
          </article>
        ) : null}

        <div className="bistro-stack">
          {secondaryItems.map((item) => (
            <article key={item.id} className="bistro-stack-card">
              <button type="button" className="bistro-stack-main" onClick={() => onOpenDish(item)}>
                <h3>{conCortes(item.name)}</h3>
                {/* Sin descripcion el parrafo vacio igual ocupa una linea y
                    empuja el nombre por debajo del precio. */}
                {item.description ? <p>{item.description}</p> : null}
              </button>
              <div className="bistro-stack-side">
                <strong>{item.price}</strong>
                <button
                  type="button"
                  className="mini-add"
                  onClick={() => onAddItem(item)}
                  aria-label={`Agregar ${item.name}`}
                >
                  <IconPlus />
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    )
  }

  if (templateId === 'luxe') {
    return (
      <section className="section-block">
        <div className="section-heading">
          <h2>{(currentCategory?.label ?? 'Seleccion').toUpperCase()}</h2>
          <button type="button">Explorar</button>
        </div>

        <div className="luxe-card-grid">
          {categoryItems.map((item, index) => (
            <article key={item.id} className="luxe-card">
              <button type="button" className="luxe-card-media" onClick={() => onOpenDish(item)}>
                {renderProductMedia(item)}
                {index === 0 ? <span className="dish-badge">Signature</span> : null}
                {item.video && presentation.preview?.productMedia === 'image-with-video-chip' ? (
                  <span className="video-badge">
                    <IconPlay />
                    Video
                  </span>
                ) : null}
              </button>
              <div className="luxe-card-body">
                <button type="button" className="dish-main" onClick={() => onOpenDish(item)}>
                  <h3>{conCortes(item.name)}</h3>
                  <p>{item.description}</p>
                </button>
                <div className="dish-footer">
                  <strong>{item.price}</strong>
                  <button
                    type="button"
                    className="mini-add"
                    onClick={() => onAddItem(item)}
                    aria-label={`Agregar ${item.name}`}
                  >
                    <IconPlus />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    )
  }

  return (
    <section className="section-block">
      <div className="section-heading">
        <h2>{(currentCategory?.label ?? 'Entradas').toUpperCase()}</h2>
        <button type="button">Ver todas</button>
      </div>

      <div className="dish-list">
        {categoryItems.map((item, index) => {
          const planDays = getWeeklyPlanDays(getSelectableOptionGroups(item.optionGroups ?? []))
          const isPlan = planDays.length >= 2
          const planFixedDays = planDays.every((entry) => entry.group.required)
          const planBadgeLabel = planFixedDays
            ? `${planDays.length} dias a elegir`
            : `hasta ${planDays.length} dias`
          // Un pack a medida no tiene precio propio: lo arma el cliente eligiendo
          // viandas. Mostrar "$0" en la card confunde, asi que se muestra desde
          // cuanto sale la vianda mas barata.
          const planFromPrice = isPlan ? getPlanStartingPrice(item, planDays) : 0

          return (
            <article key={item.id} className={`dish-card ${isPlan ? 'dish-card-plan' : ''}`}>
              <button type="button" className="dish-media-button" onClick={() => onOpenDish(item)}>
                {renderProductMedia(item)}
                {isPlan ? (
                  <span className="dish-badge plan-badge">{planBadgeLabel}</span>
                ) : item.destacado ? (
                  /* Antes salia en el primero de cada categoria (o sea el
                     primero por orden alfabetico): no queria decir nada. */
                  <span className="dish-badge">Mas pedido</span>
                ) : null}
                {item.video && presentation.preview?.productMedia === 'image-with-video-chip' ? (
                  <span className="video-badge">
                    <IconPlay />
                    Video
                  </span>
                ) : null}
              </button>

              <div className="dish-body">
                <button type="button" className="dish-main" onClick={() => onOpenDish(item)}>
                  <h3>{conCortes(item.name)}</h3>
                  <p>{item.description}</p>
                </button>

                <div className="dish-footer">
                  <strong>
                    {planFromPrice > 0 ? `Desde ${formatPrice(planFromPrice, currencySymbol)}` : item.price}
                  </strong>
                  {isPlan ? (
                    <button type="button" className="plan-cta" onClick={() => onOpenDish(item)}>
                      Armar mi semana
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="add-button"
                      onClick={() => onAddItem(item)}
                      aria-label={`Agregar ${item.name}`}
                    >
                      <IconPlus />
                    </button>
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------
// MENU UNIFICADO DE CAPTA DELIVERY
//
// Cuando el cliente entra al menu de un local DESDE la vitrina (?vitrina=1),
// todos los menus se ven igual: la misma cabecera, las mismas categorias y las
// mismas tarjetas. El local solo pone lo suyo: nombre, logo y portada.
//
// Si entra directo al link del menu, esto no se usa: cada local se ve como lo
// armo. Los locales cuyo flujo depende de su plantilla (heladerias con armado
// de pote, mesas, burger) tampoco pasan por aca: no se les toca como se pide
// (PLANTILLAS_CON_FLUJO_PROPIO).
// ---------------------------------------------------------------------------
const PLANTILLAS_CON_FLUJO_PROPIO = ['kika', 'almendra', 'host', 'florian', 'burger', 'blue-burger']

const TEMA_CAPTA = {
  id: 'capta',
  background: '#f6f6f8',
  pageBackground: '#f6f6f8',
  contentBackground: '#f6f6f8',
  surface: '#ffffff',
  surfaceAlt: '#f1f1f4',
  text: '#17181c',
  muted: 'rgba(23, 24, 28, 0.62)',
  primary: '#f4511e',
  primaryText: '#ffffff',
  accent: '#f4511e',
  border: 'rgba(23, 24, 28, 0.09)',
  shadow: 'rgba(23, 24, 28, 0.08)',
  displayFont: 'Manrope',
  bodyFont: 'Manrope',
  categoryActiveBackground: '#17181c',
  categoryActiveText: '#ffffff',
  categoryText: '#17181c',
  cardBackground: '#ffffff',
  cardText: '#17181c',
  cardMuted: 'rgba(23, 24, 28, 0.62)',
  cardPrice: '#17181c',
  addButtonBackground: '#f4511e',
  addButtonText: '#ffffff',
  temaClaro: true,
}

/** La presentacion del local con el aspecto de Capta; marca y portada se conservan. */
function presentacionDeCapta(base) {
  // Una heladeria conserva su plantilla (el armado del pote y el resumen del
  // pedido dependen de ella) y su configuracion (theme.heladeria: carta, topes,
  // grupos, promos): solo se le cambian los colores.
  if ((base.template ?? base.layout) === 'gelato') {
    return { ...base, theme: { ...(base.theme || {}), ...TEMA_CAPTA, id: base.theme?.id ?? 'capta' } }
  }
  return {
    ...base,
    template: 'capta',
    layout: 'capta',
    theme: { ...TEMA_CAPTA },
    cards: { ...(base.cards || {}), style: 'capta' },
  }
}

/** Lo que una heladeria pide ANTES de la carta: el tamano (o el tipo) y las promos. */
function CaptaHeladeria({ gelatoFormats, gelatoSizeOptions, configHeladeria, onOpenGelatoBuilder, onAbrirPromo }) {
  const unSoloTipo = gelatoFormats.length <= 1 && gelatoSizeOptions.length

  return (
    <>
      <section className="cu-seccion">
        <h2>{unSoloTipo ? 'Elegí tu tamaño' : 'Armá tu pedido'}</h2>
        {unSoloTipo
          ? gelatoSizeOptions.map((size) => {
              const sello = selloDeTamano(size, configHeladeria)
              return (
                <article key={size.id} className="cu-fila">
                  <button type="button" className="cu-fila-texto" onClick={() => onOpenGelatoBuilder('kilo', 3, size.id)}>
                    <h3>{conCortes(size.name)}</h3>
                    <p>Hasta {topeDeSabores(size, configHeladeria)} sabores</p>
                    <strong>{size.price}</strong>
                    {sello ? <em className="cu-etiqueta">{sello}</em> : null}
                  </button>
                  <div className="cu-fila-lado">
                    <button
                      type="button"
                      className="cu-agregar"
                      onClick={() => onOpenGelatoBuilder('kilo', 3, size.id)}
                      aria-label={`Elegir ${size.name}`}
                    >
                      <IconPlus />
                    </button>
                  </div>
                </article>
              )
            })
          : gelatoFormats.map((format) => (
              <article key={format.id} className={`cu-fila ${format.enabled ? '' : 'sin-stock'}`}>
                <button
                  type="button"
                  className="cu-fila-texto"
                  disabled={!format.enabled}
                  onClick={() => format.enabled && onOpenGelatoBuilder(format.id, 2)}
                >
                  <h3>{format.title}</h3>
                  {format.description ? <p>{format.description}</p> : null}
                </button>
                <div className="cu-fila-lado">
                  {format.enabled ? (
                    <button
                      type="button"
                      className="cu-agregar"
                      onClick={() => onOpenGelatoBuilder(format.id, 2)}
                      aria-label={`Elegir ${format.title}`}
                    >
                      <IconPlus />
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
      </section>

      {configHeladeria.promos.length ? (
        <section className="cu-seccion">
          <h2>Promos</h2>
          <div className="cu-promos">
            {configHeladeria.promos.map((promo) => {
              const cartel = (
                <img src={promo.imagen} alt={promo.alt} width={promo.ancho} height={promo.alto} />
              )
              return promoSePuedePedir(promo) ? (
                <button key={promo.imagen} type="button" className="cu-promo" onClick={() => onAbrirPromo(promo)}>
                  {cartel}
                </button>
              ) : (
                <span key={promo.imagen} className="cu-promo">{cartel}</span>
              )
            })}
          </div>
        </section>
      ) : null}
    </>
  )
}

/**
 * Flecha para volver al principio de la carta. Aparece al bajar un buen rato y se
 * prende por local (theme.botonSubir): en una carta de cientos de productos, como la
 * de un kiosco, volver a las categorias a mano es una paliza.
 */
function BotonSubir() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const alScrollear = () => setVisible(window.scrollY > 700)
    alScrollear()
    window.addEventListener('scroll', alScrollear, { passive: true })
    return () => window.removeEventListener('scroll', alScrollear)
  }, [])

  const subir = () => {
    const sinAnimacion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: sinAnimacion ? 'auto' : 'smooth' })
  }

  return (
    <button
      type="button"
      className={`boton-subir${visible ? ' visible' : ''}`}
      onClick={subir}
      aria-label="Volver arriba"
      tabIndex={visible ? 0 : -1}
    >
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  )
}

function CaptaCabecera({ nombre, logo, portada, proporcionPortada, ficha, conVolver = true, volverHref = '/pedi', abierto, estadoTexto, envioTexto, orderCount, onOpenSocial, onOpenCart, urlCompartir }) {
  const [compartirEstado, setCompartirEstado] = useState('')
  async function copiarEnlace() {
    try {
      await navigator.clipboard.writeText(urlCompartir)
      setCompartirEstado('copiado')
    } catch {
      setCompartirEstado('manual')
    }
  }
  const inicial = String(nombre || '?').trim().charAt(0).toUpperCase()
  const datos = [ficha?.categoriaNombre, ficha?.tiempo, envioTexto].filter(Boolean)
  const estiloPortada = portada ? {
    backgroundImage: `url("${portada}")`,
    ...(proporcionPortada ? { height: 'auto', aspectRatio: proporcionPortada } : {}),
  } : undefined

  return (
    <header className="cu-cabecera" data-menu-hero>
      <div className={portada ? 'cu-portada' : 'cu-portada cu-portada-sin-foto'} style={estiloPortada}>
        <div className="cu-portada-velo" />
        <div className="cu-barra">
          {/* El boton de volver lleva a la vitrina: solo tiene sentido si se vino de ella. */}
          {conVolver ? (
            <a className="cu-boton-redondo" href={volverHref} aria-label="Volver a Capta Delivery">
              <svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20">
                <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
          ) : <span aria-hidden="true" />}
          <div className="cu-barra-derecha">
            {urlCompartir ? (
              <button type="button" className="cu-boton-redondo" onClick={copiarEnlace} aria-label="Copiar enlace del menú" title="Copiar enlace del menú">
                <span className="material-symbols-outlined" aria-hidden="true">content_copy</span>
              </button>
            ) : null}
            {onOpenSocial ? (
              <button type="button" className="cu-boton-redondo" aria-label="Redes del negocio" onClick={onOpenSocial}>
                <IconMenu />
              </button>
            ) : null}
            <button type="button" className="cu-boton-redondo" aria-label="Ver pedido" onClick={onOpenCart}>
              <IconCart />
              {orderCount > 0 ? <span className="cu-badge">{orderCount}</span> : null}
            </button>
          </div>
        </div>
      </div>

      {compartirEstado ? (
        <div className="cu-compartir-aviso" role="status">
          {compartirEstado === 'copiado' ? 'Enlace copiado' : (
            <label>Copiá el enlace del menú<input readOnly value={urlCompartir} onFocus={e => e.currentTarget.select()} /></label>
          )}
        </div>
      ) : null}
      <div className="cu-ficha">
        <div className="cu-logo" aria-hidden={logo ? undefined : 'true'}>
          {logo ? <img src={logo} alt={nombre} /> : <span>{inicial}</span>}
        </div>
        <div className="cu-ficha-texto">
          <h1>{nombre}</h1>
          {datos.length ? <p>{datos.join(' · ')}</p> : null}
          <span className={`cu-estado ${abierto ? 'abierto' : 'cerrado'}`}>
            <i aria-hidden="true" />
            {estadoTexto}
          </span>
        </div>
      </div>
    </header>
  )
}

// `marcarSinFoto`: en un carrusel donde otros productos tienen foto, el que no tiene lleva un recuadro
// neutro en su lugar, asi todas las tarjetas quedan parejas.
function CaptaFila({ item, onOpenDish, onAddItem, renderProductMedia, marcarSinFoto = false }) {
  const sinStock = item.availableForOrder === false
  const conRecuadro = Boolean(item.hasCustomImage || marcarSinFoto)
  return (
    <article className={`cu-fila ${sinStock ? 'sin-stock' : ''} ${conRecuadro ? '' : 'sin-foto'}`}>
      <button type="button" className="cu-fila-texto" onClick={() => onOpenDish(item)}>
        <h3>{conCortes(item.name)}</h3>
        {item.description ? <p>{item.description}</p> : null}
        <strong>{item.price}</strong>
        {item.destacado ? <em className="cu-etiqueta">Más pedido</em> : null}
        {sinStock ? <em className="cu-etiqueta gris">{item.promoAgotada ? 'AGOTADO' : item.fueraDeHorario ? `Se pide ${item.fueraDeHorario}` : 'Sin stock'}</em> : null}
        {!sinStock && item.maxPromoPorPedido ? <em className="cu-etiqueta gris">Máximo {item.maxPromoPorPedido} por pedido</em> : null}
      </button>
      <div className="cu-fila-lado">
        {item.hasCustomImage ? (
          <button type="button" className="cu-foto" onClick={() => onOpenDish(item)} aria-label={`Ver ${item.name}`}>
            {renderProductMedia(item)}
          </button>
        ) : marcarSinFoto ? (
          <span className="cu-foto cu-foto-vacia" aria-hidden="true" onClick={() => onOpenDish(item)}>
            <svg viewBox="0 0 24 24" width="34" height="34">
              <path d="M6 8h12l1 12H5L6 8Z" />
              <path d="M9 10V7a3 3 0 0 1 6 0v3" />
            </svg>
          </span>
        ) : null}
        {sinStock ? null : (
          <button
            type="button"
            className={`cu-agregar ${conRecuadro ? 'sobre-foto' : ''}`}
            onClick={() => onAddItem(item)}
            aria-label={`Agregar ${item.name}`}
          >
            <IconPlus />
          </button>
        )}
      </div>
    </article>
  )
}

// Un catalogo muy grande (un almacen con miles de productos) no se dibuja entero de una vez: el celular
// se traba. Pasado este total, cada categoria muestra los primeros y un boton para ver el resto.
const CATALOGO_GRANDE = 300
const FILAS_POR_CATEGORIA = 40
const FILAS_EN_BUSQUEDA = 80
const PRODUCTOS_POR_CARRUSEL = 10

function disponiblesPrimero(items) {
  return [...items].sort((a, b) => Number(a.availableForOrder === false) - Number(b.availableForOrder === false))
}

// En un supermercado (prop `fotosPrimero`), dentro de cada categoria van primero los que
// tienen foto. Lo que no hay en stock sigue yendo al final, tenga foto o no.
function conFotoPrimero(items) {
  return disponiblesPrimero([...items].sort((a, b) => Number(Boolean(b.hasCustomImage)) - Number(Boolean(a.hasCustomImage))))
}

function CaptaCarta({
  categories,
  carruseles = false,
  fotosPrimero = false,
  bloqueSuperior = null,
  searchValue,
  searchQuery,
  isSearchActive,
  onSearchQueryChange,
  resultados,
  onOpenDish,
  onAddItem,
  renderProductMedia,
}) {
  const secciones = categories.filter((c) => c?.items?.length)
  const [activa, setActiva] = useState(secciones[0]?.id ?? '')
  const [buscando, setBuscando] = useState(false)
  const [abiertas, setAbiertas] = useState({})
  const [categoriaAbierta, setCategoriaAbierta] = useState('')
  const [limiteCategoria, setLimiteCategoria] = useState(FILAS_POR_CATEGORIA)
  const categoriaCompleta = carruseles && secciones.find(c => c.id === categoriaAbierta)
  const fila = { onOpenDish, onAddItem, renderProductMedia }
  const ordenar = fotosPrimero ? conFotoPrimero : disponiblesPrimero
  const esGrande = secciones.reduce((total, c) => total + c.items.length, 0) > CATALOGO_GRANDE

  const irA = (id) => {
    if (carruseles) {
      setCategoriaAbierta(id)
      setLimiteCategoria(FILAS_POR_CATEGORIA)
      window.requestAnimationFrame(() => {
        const titulo = document.getElementById(id ? `cu-titulo-${id}` : 'cu-nav-catalogo')
        titulo?.focus({ preventScroll: true })
        const destino = id ? titulo : document.getElementById('cu-inicio-catalogo')
        destino?.scrollIntoView({ block: 'start' })
      })
      return
    }
    setActiva(id)
    const el = document.getElementById(`cu-cat-${id}`)
    if (el) {
      const arriba = el.getBoundingClientRect().top + window.scrollY - 118
      window.scrollTo({ top: arriba, behavior: 'smooth' })
    }
  }

  return (
    <div className={`cu-carta${carruseles ? ' cu-catalogo-carruseles' : ''}`} id={carruseles ? 'cu-inicio-catalogo' : undefined}>
      {isSearchActive ? null : bloqueSuperior}
      {!secciones.length && !isSearchActive ? null : (
      <div className="cu-nav" id={carruseles ? 'cu-nav-catalogo' : undefined} tabIndex={carruseles ? -1 : undefined} data-menu-categories>
        {buscando || searchValue ? (
          <form className="cu-busqueda" role="search" onSubmit={(e) => e.preventDefault()}>
            <IconSearch />
            <input
              type="search"
              autoFocus
              value={searchValue}
              onChange={(e) => onSearchQueryChange?.(e.target.value)}
              placeholder="Buscar en el menú"
              aria-label="Buscar productos"
            />
            <button
              type="button"
              onClick={() => {
                setBuscando(false)
                onSearchQueryChange?.('')
              }}
              aria-label="Cerrar búsqueda"
            >
              ×
            </button>
          </form>
        ) : (
          <div className="cu-chips">
            <button type="button" className="cu-buscar" onClick={() => setBuscando(true)} aria-label="Buscar">
              <IconSearch />
            </button>
            {carruseles ? (
              <button type="button" className={`cu-chip ${!categoriaCompleta ? 'activo' : ''}`} aria-pressed={!categoriaCompleta} onClick={() => irA('')}>
                Todas
              </button>
            ) : null}
            {secciones.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`cu-chip ${(carruseles ? categoriaCompleta?.id : activa) === c.id ? 'activo' : ''}`}
                aria-pressed={carruseles ? categoriaCompleta?.id === c.id : undefined}
                onClick={() => irA(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
        )}
      </div>
      )}

      {isSearchActive ? (
        resultados.length ? (
          <section className="cu-seccion">
            <h2>Resultados</h2>
            {disponiblesPrimero(resultados).slice(0, esGrande ? FILAS_EN_BUSQUEDA : undefined).map((item) => <CaptaFila key={item.id} item={item} {...fila} />)}
            {esGrande && resultados.length > FILAS_EN_BUSQUEDA ? (
              <p className="cu-vacio">Mostramos {FILAS_EN_BUSQUEDA} de {resultados.length}. Escribí más para afinar la búsqueda.</p>
            ) : null}
          </section>
        ) : (
          <p className="cu-vacio">No encontramos nada con “{searchQuery}”.</p>
        )
      ) : categoriaCompleta ? (
        <section className="cu-seccion">
          <div className="cu-catalogo-encabezado">
            <h2 id={`cu-titulo-${categoriaCompleta.id}`} tabIndex={-1}>{categoriaCompleta.label}</h2>
            <button type="button" onClick={() => irA('')}>Volver a categorías</button>
          </div>
          {ordenar(categoriaCompleta.items).slice(0, limiteCategoria).map(item => (
            <CaptaFila key={item.id} item={item} {...fila} />
          ))}
          {categoriaCompleta.items.length > limiteCategoria ? (
            <button type="button" className="cu-ver-mas" onClick={() => setLimiteCategoria(limite => limite + FILAS_POR_CATEGORIA)}>
              Mostrar más productos
            </button>
          ) : null}
        </section>
      ) : carruseles ? (
        secciones.map(c => {
          const visibles = ordenar(c.items).slice(0, PRODUCTOS_POR_CARRUSEL)
          const algunaFoto = visibles.some(item => item.hasCustomImage)
          return (
          <section key={c.id} className="cu-seccion" aria-labelledby={`cu-titulo-${c.id}`}>
            <div className="cu-catalogo-encabezado">
              <h2 id={`cu-titulo-${c.id}`}>{c.label}</h2>
              <button type="button" aria-label={`Ver todo en ${c.label}`} onClick={() => irA(c.id)}>Ver todo</button>
            </div>
            <div className="cu-carrusel-productos" role="group" aria-label={`Productos de ${c.label}`} tabIndex={c.items.length > 1 ? 0 : undefined}>
              {visibles.map(item => (
                <CaptaFila key={item.id} item={item} {...fila} marcarSinFoto={algunaFoto} />
              ))}
            </div>
          </section>
          )
        })
      ) : (
        secciones.map((c) => (
          <section key={c.id} id={`cu-cat-${c.id}`} className="cu-seccion">
            <h2>{c.label}</h2>
            {disponiblesPrimero(c.items).slice(0, esGrande && !abiertas[c.id] ? FILAS_POR_CATEGORIA : undefined).map((item) => (
              <CaptaFila key={item.id} item={item} {...fila} />
            ))}
            {esGrande && !abiertas[c.id] && c.items.length > FILAS_POR_CATEGORIA ? (
              <button type="button" className="cu-ver-mas" onClick={() => setAbiertas((previo) => ({ ...previo, [c.id]: true }))}>
                Ver los {c.items.length - FILAS_POR_CATEGORIA} productos restantes
              </button>
            ) : null}
          </section>
        ))
      )}
    </div>
  )
}

export default function MenuApp({ demo = null, onDemoConfirmar } = {}) {
  // Pixel de Meta: solo se prende en capta.ar (pixelMeta.js decide por el dominio).
  useEffect(() => { if (!demo) iniciarPixelMeta() }, [demo])
  const [accountId] = useState(() => demo?.local.slug || getInitialAccountId())
  const [qrLandingView, setQrLandingView] = useState('landing')
  const [menu, setMenu] = useState(() => demo ? {
    accountId,
    accountName: demo.local.nombre,
    city: demo.local.ciudad,
    categories: demo.categorias,
    cartBeverageItems: demo.categorias.find(({ id }) => id === 'bebidas')?.items,
    deliveryFee: demo.envio,
    presentation: {
      ...defaultPresentation,
      branding: { wordmark: demo.local.nombre, logo: demo.local.logo },
      hero: { ...defaultPresentation.hero, image: demo.local.portada },
    },
  } : null)
  const [selectedCategory, setSelectedCategory] = useState(() => demo ? getInitialCategoryId(menu) : '')
  const [selectedDish, setSelectedDish] = useState(null)
  const [status, setStatus] = useState(demo ? 'ready' : 'loading')
  const [errorMessage, setErrorMessage] = useState('')
  const [cart, setCart] = useState([])
  const [rewardRedemptions, setRewardRedemptions] = useState([])
  const [detailQuantity, setDetailQuantity] = useState(1)
  const [selectedOptions, setSelectedOptions] = useState({})
  const [isCartOpen, setIsCartOpen] = useState(false)
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false)
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [checkoutStatus, setCheckoutStatus] = useState('idle')
  const [checkoutMessage, setCheckoutMessage] = useState('')
  const [deliveryQuote, setDeliveryQuote] = useState(null)
  const [deliveryQuoteStatus, setDeliveryQuoteStatus] = useState('idle')
  const [lastOrder, setLastOrder] = useState(null)
  // "Pedir para más tarde": el horario que eligio el cliente con el local
  // cerrado (shared/pedidoProgramado.js). Vacio = todavia no eligio.
  const [programadoPara, setProgramadoPara] = useState('')
  // "Volver a pedir" desde la vitrina (?repetir=1): se arma el carrito una sola
  // vez, cuando el menu ya cargo, y se avisa que se saco.
  const [quiereRepetir] = useState(() => {
    if (demo) return false
    try {
      return new URLSearchParams(window.location.search).get('repetir') === '1'
    } catch {
      return false
    }
  })
  const repetidoRef = useRef(false)
  // Un producto elegido en la busqueda de la vitrina (?producto=<id>): se abre
  // solo apenas carga el menu.
  const [productoPedido] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('producto') || ''
    } catch {
      return ''
    }
  })
  const productoAbiertoRef = useRef(false)
  const [avisoRepetir, setAvisoRepetir] = useState(null)
  // El pedido que quedo esperando que el cliente pase la tarjeta, sin salir
  // del menu. Solo se arma si el local tiene la cuenta vinculada.
  const [pagoConTarjeta, setPagoConTarjeta] = useState(null)
  const [showConfirmation, setShowConfirmation] = useState(false)
  // Pedido con Mercado Pago que TODAVIA NO SE PAGO: no se le dice "confirmado"
  // a alguien que no pago. { orderId, orderNumber, link, verificando }
  const [esperandoPago, setEsperandoPago] = useState(null)
  const [desdeCapta] = useState(() => Boolean(demo) || vinoDeLaVitrina())
  const checkoutConSeguimiento = !demo && (
    desdeCapta || ['capta.ar', 'dolce.capta.ar', 'rollyva.capta.ar', 'mrpasteleria.capta.ar', 'papparella.capta.ar'].includes(window.location.hostname)
  )

  // VOLVIO DE MERCADO PAGO. La direccion de vuelta trae ?pedido=<id> (y
  // payment_id). Se pregunta si ese pedido ya esta pago: si esta, la
  // confirmacion completa (guardada antes de irse); si no, "falta el pago" con
  // la opcion de pagar o revisar. Consultar tambien lo hace entrar al local si
  // el pago ya se acredito, sin esperar el aviso de Mercado Pago.
  useEffect(() => {
    if (demo || typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const pedido = params.get('pedido')
    if (!pedido || !/^[0-9a-f-]{36}$/i.test(pedido)) return
    const pagoId = params.get('payment_id') || params.get('collection_id') || ''
    // Se limpia la direccion: recargar la pagina no tiene que volver a preguntar.
    window.history.replaceState(null, '', window.location.pathname)

    let guardado = null
    try {
      guardado = JSON.parse(window.sessionStorage.getItem('capta:pedido-en-pago') || 'null')
    } catch {
      guardado = null
    }
    const delMismoPedido = guardado && guardado.id === pedido ? guardado : null

    void (async () => {
      try {
        const qs = new URLSearchParams({ pedido })
        if (pagoId) qs.set('payment_id', pagoId)
        const respuesta = await fetch(`/api/accounts/${encodeURIComponent(accountId)}/pago?${qs.toString()}`)
        const data = await respuesta.json().catch(() => null)
        if (respuesta.ok && data?.pagado) {
          try {
            window.sessionStorage.removeItem('capta:pedido-en-pago')
          } catch {
            // nada que limpiar
          }
          if (checkoutConSeguimiento) {
            abrirSeguimientoDelPedido({ id: pedido, trackingToken: delMismoPedido?.trackingToken })
            return
          }
          // El total sale de lo guardado antes de irse a pagar; si el
          // navegador lo perdio (otra pestaña, otro celular, datos
          // borrados), del que devuelve el servidor. Poner 0 hacia que la
          // confirmacion dijera "Total $0" despues de haber pagado.
          setLastOrder(
            delMismoPedido || {
              id: pedido,
              orderNumber: data.orderNumber ?? null,
              total: Number(data.total) || 0,
            },
          )
          setShowConfirmation(true)
        } else {
          setEsperandoPago({
            orderId: pedido,
            orderNumber: data?.orderNumber ?? delMismoPedido?.orderNumber ?? null,
            link: delMismoPedido?.paymentLink || null,
          })
        }
      } catch {
        setEsperandoPago({ orderId: pedido, orderNumber: delMismoPedido?.orderNumber ?? null, link: delMismoPedido?.paymentLink || null })
      }
    })()
  }, [accountId, checkoutConSeguimiento, demo])
  // El dato de transferencia que se acaba de copiar, para decir "Copiado".
  const [datoCopiado, setDatoCopiado] = useState('')
  const copiarDatoDeTransferencia = (valor) => {
    const texto = String(valor || '')
    if (!texto) return
    // Sin portapapeles (http, navegador viejo) el dato igual se puede
    // seleccionar a mano: no se muestra un error por algo que no es un error.
    try {
      navigator.clipboard?.writeText(texto)
      setDatoCopiado(texto)
      window.setTimeout(() => setDatoCopiado(''), 2000)
    } catch {
      /* se copia a mano */
    }
  }

  const [isLoyaltyOpen, setIsLoyaltyOpen] = useState(false)
  const [isCommunityOpen, setIsCommunityOpen] = useState(false)
  const [isSocialMenuOpen, setIsSocialMenuOpen] = useState(false)
  // Lo que el cliente cargo la ultima vez que pidio, desde SU telefono.
  const [datosGuardados, setDatosGuardados] = useState(() => demo ? null : leerDatos(almacenDelNavegador()))
  const [favoritos, setFavoritos] = useState(() => leerFavoritos(almacenDelNavegador(), accountId))
  const [loyaltyPhone, setLoyaltyPhone] = useState(() => datosGuardados?.phone ?? '')
  const [loyaltyStatus, setLoyaltyStatus] = useState('idle')
  const [loyaltyMessage, setLoyaltyMessage] = useState('')
  const [loyaltyData, setLoyaltyData] = useState(null)
  const [communityForm, setCommunityForm] = useState({
    name: '',
    birthDate: '',
    phone: '',
  })
  const [communityStatus, setCommunityStatus] = useState('idle')
  const [communityMessage, setCommunityMessage] = useState('')
  const [cartFeedback, setCartFeedback] = useState(null)
  const [pairingFeedbackId, setPairingFeedbackId] = useState('')
  const [orderingNotice, setOrderingNotice] = useState('')
  const [currentTime, setCurrentTime] = useState(() => Date.now())
  const [installPromptEvent, setInstallPromptEvent] = useState(null)
  const [installPromptOpen, setInstallPromptOpen] = useState(false)
  const [installStepsOpen, setInstallStepsOpen] = useState(false)
  const [installPlatform, setInstallPlatform] = useState(() => getPwaInstallPlatform())
  const [isPwaInstalled, setIsPwaInstalled] = useState(() => isStandalonePwa())
  const cartFeedbackIdRef = useRef(0)
  const [gelatoBuilderOpen, setGelatoBuilderOpen] = useState(false)
  // Formato de heladeria esperando que elijan los sabores.
  const [saborPicker, setSaborPicker] = useState(null)
  // Si el formato se eligio DESDE el carrito, al terminar se vuelve ahi: el
  // cliente estaba cerrando el pedido, no arrancando de nuevo.
  const [volverAlCarrito, setVolverAlCarrito] = useState(false)
  const [gelatoStep, setGelatoStep] = useState(1)
  // Por que paso se entro al armador: hasta ahi se puede volver, mas atras se
  // cierra. Entrando en el 3 (con el tamaño ya elegido afuera), retroceder
  // mostraba pantallas que este local no usa.
  const [gelatoPasoDeEntrada, setGelatoPasoDeEntrada] = useState(1)
  const [gelatoFormat, setGelatoFormat] = useState('kilo')
  const [gelatoSizeId, setGelatoSizeId] = useState('')
  const [gelatoFlavorFilter, setGelatoFlavorFilter] = useState('Todos')
  const [gelatoSelectedFlavors, setGelatoSelectedFlavors] = useState([])
  // Los extras que va eligiendo en el paso de adicionales: { idDelProducto: cantidad }.
  const [gelatoAdicionales, setGelatoAdicionales] = useState({})
  // Promo que se esta armando: de que promo se trata, que pote va y que gustos
  // se eligieron en los anteriores.
  const [promoEnCurso, setPromoEnCurso] = useState(null)
  const [mesaId, setMesaId] = useState(() => {
    if (demo) return null
    if (typeof window !== 'undefined') {
      const search = new URLSearchParams(window.location.search)
      return search.get('mesa') || search.get('mesa_id') || null
    }
    return null
  })
  // EXPERIENCIA QR EN MESA: que se muestra lo elige el local en el panel
  // (shared/mesaQr.js). El llamado al mozo vive aca arriba porque lo comparten
  // la pantalla de inicio de la mesa y el boton que flota sobre el menu.
  const experienciaDeMesa = Boolean(menu?.table_experience_enabled && mesaId)
  const opcionesDeMesa = useMemo(() => menu?.mesaQr || opcionesMesaQr(null, menu || {}), [menu])
  const llamadaDeMesa = useLlamadoDeMesa({
    accountId,
    mesaId,
    activo: experienciaDeMesa,
  })

  // --- Boton "atras" del navegador: cerrar la vista abierta en vez de salir ---
  // Los overlays (detalle de producto, carrito, checkout, buscador, etc.) se
  // abren por estado, no por ruta; sin esto, "atras" abandona la pagina. Con el
  // History API mantenemos una entrada "guardia" mientras haya un overlay abierto
  // y, al presionar atras, cerramos el overlay superior en vez de salir del menu.
  const anyOverlayOpen = Boolean(
    selectedDish ||
      gelatoBuilderOpen ||
      saborPicker ||
      isCheckoutOpen ||
      isCartOpen ||
      isSearchOpen ||
      isSocialMenuOpen ||
      isCommunityOpen ||
      isLoyaltyOpen,
  )

  const closeTopOverlay = useCallback(() => {
    if (selectedDish) return setSelectedDish(null)
    if (saborPicker) return cerrarSelectorDeSabores()
    if (gelatoBuilderOpen) return cerrarArmador()
    if (isCheckoutOpen) {
      // El checkout se abre desde el carrito: al volver, reabrir el carrito.
      setIsCheckoutOpen(false)
      setIsCartOpen(true)
      return
    }
    if (isCartOpen) return setIsCartOpen(false)
    if (isSearchOpen) return setIsSearchOpen(false)
    if (isSocialMenuOpen) return setIsSocialMenuOpen(false)
    if (isCommunityOpen) return setIsCommunityOpen(false)
    if (isLoyaltyOpen) return setIsLoyaltyOpen(false)
  }, [
    selectedDish,
    saborPicker,
    gelatoBuilderOpen,
    isCheckoutOpen,
    isCartOpen,
    isSearchOpen,
    isSocialMenuOpen,
    isCommunityOpen,
    isLoyaltyOpen,
  ])

  const overlayGuardRef = useRef(false)
  const skipPopRef = useRef(false)
  const [guardNonce, setGuardNonce] = useState(0)

  // Reconcilia la entrada "guardia" del historial con el estado de los overlays:
  // debe existir una guardia siempre que haya al menos un overlay abierto. El
  // nonce fuerza esta reconciliacion despues de cada "atras" (por si al cerrar el
  // overlay superior todavia queda otro abierto, p. ej. checkout -> carrito).
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (anyOverlayOpen && !overlayGuardRef.current) {
      overlayGuardRef.current = true
      window.history.pushState({ __menuOverlayGuard: true }, '')
    } else if (!anyOverlayOpen && overlayGuardRef.current) {
      // Se cerro por la UI (boton X, backdrop, etc.): consumimos la guardia.
      overlayGuardRef.current = false
      if (window.history.state && window.history.state.__menuOverlayGuard) {
        skipPopRef.current = true
        window.history.back()
      }
    }
  }, [anyOverlayOpen, guardNonce])

  // Al presionar "atras" con un overlay abierto, cerrar el superior en vez de
  // abandonar la pagina. El navegador ya consumio nuestra guardia al hacer pop.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const handlePopState = () => {
      if (skipPopRef.current) {
        skipPopRef.current = false
        return
      }
      if (!overlayGuardRef.current) return
      overlayGuardRef.current = false
      closeTopOverlay()
      // Reconciliar: si todavia queda un overlay abierto, se re-arma la guardia.
      setGuardNonce((value) => value + 1)
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [closeTopOverlay])

  const [orderFormGuardado, setOrderForm] = useState(() => {
    if (demo) {
      return {
        name: 'Cliente de ejemplo',
        phone: '1100000000',
        address: 'Calle de ejemplo 123',
        neighborhood: 'Centro',
        city: demo.local.ciudad,
        deliveryType: 'delivery',
        paymentMethod: 'cash',
        notes: '',
      }
    }
    let deliveryType = 'delivery'
    let esMesa = false
    if (typeof window !== 'undefined') {
      const search = new URLSearchParams(window.location.search)
      if (search.has('mesa') || search.has('mesa_id')) {
        deliveryType = 'local'
        esMesa = true
      }
    }
    const base = {
      name: '',
      phone: '',
      address: '',
      neighborhood: '',
      city: '',
      deliveryType,
      paymentMethod: 'cash',
      notes: '',
    }
    // Si ya pidio antes desde este telefono, el formulario arranca completo.
    return prellenarFormulario(base, datosGuardados, { esMesa })
  })
  const [entreCalles, setEntreCalles] = useState('')
  // La puerta que el cliente marco en el mapa ("Detectar mi ubicacion"). Manda
  // sobre la direccion escrita para calcular el envio y viaja en el pedido.
  const [ubicacionElegida, setUbicacionElegida] = useState(null)
  /** El mapa abierto, y si tiene que arrancar detectando la ubicacion. */
  const [mapaUbicacion, setMapaUbicacion] = useState(null)
  const cerrarMapaUbicacion = useCallback(() => setMapaUbicacion(null), [])

  useEffect(() => {
    if (demo) return
    setDocumentFavicon(getAccountFaviconHref(accountId))
    setDocumentAppleTouchIcon(getAccountAppleTouchIconHref(accountId))
    setDocumentTitle(getAccountDocumentTitle(accountId))
    setDocumentManifest(`/api/accounts/${encodeURIComponent(accountId)}/manifest.webmanifest`)
    registerMenuServiceWorker()
  }, [accountId, demo, desdeCapta])

  useEffect(() => {
    if (demo) return undefined
    const dismissKey = `install-app-dismissed-${slugify(accountId)}`

    function handleBeforeInstallPrompt(event) {
      event.preventDefault()
      setInstallPromptEvent(event)
      setInstallPlatform(getPwaInstallPlatform())

      if (!isStandalonePwa() && !getSessionFlag(dismissKey)) {
        window.setTimeout(() => setInstallPromptOpen(true), 700)
      }
    }

    function handleAppInstalled() {
      setIsPwaInstalled(true)
      setInstallPromptOpen(false)
      setInstallStepsOpen(false)
      setInstallPromptEvent(null)
      setSessionFlag(dismissKey)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [accountId, demo])

  useEffect(() => {
    if (demo) return undefined
    let cancelled = false

    async function loadMenu() {
      setStatus('loading')
      setErrorMessage('')

      try {
        const qsMenu = new URLSearchParams()
        if (cuentaMenuCompartido(window.location.hostname, window.location.pathname)) qsMenu.set('accion', 'carta-capta')
        if (desdeCapta) qsMenu.set('vitrina', '1')
        const consultaCarta = qsMenu.size ? `?${qsMenu}` : ''
        const response = await fetch(`/api/accounts/${accountId}/menu${consultaCarta}`, { cache: 'no-store' })
        const payload = await response.json()

        // Una direccion que no es de ningun local (capta.ar/asd): la pagina de "no encontramos".
        if (response.status === 404 && payload?.error === 'MENU_NOT_FOUND') {
          if (!cancelled) setStatus('no-encontrado')
          return
        }

        if (!response.ok) {
          throw new Error(payload.message ?? 'No se pudo cargar el menu.')
        }

        if (cancelled) {
          return
        }

        // Local con delivery propio que sale en capta.ar: desde la app, envio de Capta.
        setMenu(menuParaLaApp(payload, desdeCapta && !demo))
        setSelectedCategory(getInitialCategoryId(payload))
        setStatus('ready')
      } catch (error) {
        if (cancelled) {
          return
        }

        setStatus('error')
        setErrorMessage(
          error instanceof Error ? error.message : 'No se pudo cargar el menu.',
        )
      }
    }

    loadMenu()

    return () => {
      cancelled = true
    }
  }, [accountId, demo])

  // El stock cambia mientras el cliente mira el menu (otro pedido se lleva la ultima unidad): el menu se
  // carga una sola vez, asi que un producto que se agoto seguia viendose disponible hasta recargar. Si el
  // local controla el stock (modo estricto), se vuelve a pedir el menu cada minuto y al volver a la pestana.
  const controlaStock = Boolean(
    menu?.tieneCuposLanzamiento || menu?.categories?.some((categoria) => categoria?.items?.some((item) => item?.stock?.strict === true)),
  )
  useEffect(() => {
    if (status !== 'ready' || !controlaStock) return undefined
    let cancelado = false
    const refrescar = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const qsMenu = new URLSearchParams()
        if (cuentaMenuCompartido(window.location.hostname, window.location.pathname)) qsMenu.set('accion', 'carta-capta')
        if (desdeCapta) qsMenu.set('vitrina', '1')
        const consultaCarta = qsMenu.size ? `?${qsMenu}` : ''
        const respuesta = await fetch(`/api/accounts/${accountId}/menu${consultaCarta}`, { cache: 'no-store' })
        if (!respuesta.ok) return
        const datos = await respuesta.json()
        if (!cancelado && datos?.categories) setMenu(menuParaLaApp(datos, desdeCapta && !demo))
      } catch {
        // sin conexion: se sigue con lo que ya estaba
      }
    }
    const cada = window.setInterval(() => void refrescar(), 60000)
    const alVolver = () => {
      if (document.visibilityState === 'visible') void refrescar()
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      cancelado = true
      window.clearInterval(cada)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [accountId, status, controlaStock, desdeCapta, demo])

  // Animacion de agregado: anota los toques y, cada vez que se agrega algo,
  // lanza la bolita al carrito (src/animacionCarrito.js). Igual en todos los menus.
  useEffect(() => seguirToques(), [])
  const idAnimacionCarrito = cartFeedback?.id
  useEffect(() => {
    if (idAnimacionCarrito) volarAlCarrito()
  }, [idAnimacionCarrito])

  useEffect(() => {
    if (!cartFeedback) {
      return undefined
    }

    // Mas tiempo que antes: el aviso espera a que la bolita llegue al carrito.
    const timeout = window.setTimeout(() => {
      setCartFeedback(null)
    }, 2300)

    return () => window.clearTimeout(timeout)
  }, [cartFeedback])

  useEffect(() => {
    const interval = window.setInterval(() => {
      setCurrentTime(Date.now())
    }, 60000)

    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    if (!orderingNotice) {
      return undefined
    }

    const timeout = window.setTimeout(() => {
      setOrderingNotice('')
    }, 2800)

    return () => window.clearTimeout(timeout)
  }, [orderingNotice])

  // Desde la vitrina de Capta Delivery el menu se ve con la plantilla unificada
  // (CaptaCabecera / CaptaCarta). Entrando directo al link no pasa nada de esto,
  // salvo que el local lo pida (theme.plantillaCapta): ahi se ve asi siempre.
  const presentacionDelLocal = menu?.presentation ?? defaultPresentation
  const plantillaDelLocal = presentacionDelLocal.template ?? presentacionDelLocal.layout ?? 'editorial'
  const usaPlantillaCapta = Boolean(
    (desdeCapta || presentacionDelLocal.theme?.plantillaCapta === true)
    && menu
    && !PLANTILLAS_CON_FLUJO_PROPIO.includes(plantillaDelLocal)
    && !isHostLikeAccount(accountId, plantillaDelLocal),
  )
  const presentation = usaPlantillaCapta ? presentacionDeCapta(presentacionDelLocal) : presentacionDelLocal
  const vistaCapta = usaPlantillaCapta
  const carruselesCatalogo = Boolean(
    presentacionDelLocal.theme?.modoKiosco || ['kiosco', 'super'].includes(menu?.categoriaCatalogo),
  )
  const checkoutCapta = desdeCapta || vistaCapta || window.location.hostname === 'capta.ar'
  useEffect(() => {
    document.body.classList.toggle('cu-activo', usaPlantillaCapta)
    return () => document.body.classList.remove('cu-activo')
  }, [usaPlantillaCapta])
  // La ficha del local en la vitrina (portada, logo, rubro y tiempo): la misma
  // que ve el cliente en la tarjeta, asi la cabecera es la misma foto.
  const [fichaCapta, setFichaCapta] = useState(null)
  useEffect(() => {
    if (demo || !usaPlantillaCapta) return undefined
    let vivo = true
    fetch('/api/delivery/locales')
      .then((r) => (r.ok ? r.json() : null))
      .then((datos) => {
        const local = (datos?.locales || []).find((l) => String(l.slug) === String(accountId))
        if (vivo && local) setFichaCapta(local)
      })
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [usaPlantillaCapta, accountId, demo])
  // Las palabras de la pantalla segun el tipo de negocio. Sin rubro cargado da
  // restaurante, que es lo que decia antes para todos.
  const textosRubro = textosDelMenu(menu?.rubro)
  const templateId = presentation.template ?? presentation.layout ?? 'editorial'
  // El barrio se pide salvo que el local diga que no. Antes era una lista de
  // cuentas escrita a mano: cada local nuevo que no lo queria habia que
  // agregarlo al codigo. Los dos de la lista se mantienen como estaban.
  const hideNeighborhoodField = presentation.theme?.pedirBarrio === false
    || ['lo-de-totto', 'sabor-a-pampa'].includes(slugify(accountId))
  // El cartel con la ciudad del local es informativo. El que reparte en una sola
  // ciudad no gana nada mostrandolo y ocupa lugar en el checkout, asi que puede
  // sacarlo. La ciudad se sigue mandando con el pedido igual.
  const ocultarCiudadDelLocal = presentation.theme?.mostrarCiudad === false

  // Las formas de pago que el local puede cobrar de verdad. Antes las tres
  // estaban escritas fijas en el desplegable, asi que un local sin transferencia
  // igual la ofrecia y el cliente se quedaba sin saber adonde pagar.
  const datosDeTransferencia = menu?.pagos?.transferencia ?? null

  // PROMOS SOLO EN EFECTIVO. Lo dice la descripcion del producto ("Solo
  // efectivo"), que es lo que ya carga el local. Antes solo iba escrito en la
  // nota y el cliente podia elegir Mercado Pago igual: en Troka se pago una
  // promo de efectivo con MP. Con una de estas en el carrito, el pago queda en
  // efectivo. Se lee de menu.categories y no de allItems, que se arma mas abajo.
  const idsSoloEfectivo = useMemo(() => {
    const ids = new Set()
    for (const categoria of menu?.categories ?? []) {
      for (const producto of categoria?.items ?? []) {
        if (esSoloEfectivo(producto?.description) || esSoloEfectivo(producto?.name)) ids.add(producto.id)
      }
    }
    return ids
  }, [menu?.categories])
  const nombresSoloEfectivo = useMemo(
    () => [
      ...new Set(
        cart
          .filter((linea) => idsSoloEfectivo.has(linea.productId) || idsSoloEfectivo.has(linea.id) || esSoloEfectivo(linea.notes))
          .map((linea) => linea.name)
          .filter(Boolean),
      ),
    ],
    [cart, idsSoloEfectivo],
  )
  const soloEfectivo = nombresSoloEfectivo.length > 0

  // Hay locales que no ofrecen retiro en el menu (solo delivery).
  const permiteRetiro = menu?.entrega?.retiro !== false
  // El formulario se precarga con lo de la vez anterior: si eligio retiro y el
  // local ya no lo ofrece, vale delivery.
  const orderForm = useMemo(
    () => (!permiteRetiro && orderFormGuardado.deliveryType === 'retiro'
      ? { ...orderFormGuardado, deliveryType: 'delivery' }
      : orderFormGuardado),
    [permiteRetiro, orderFormGuardado],
  )

  const formasDePago = useMemo(() => {
    const formas = [{ valor: 'cash', texto: 'Efectivo' }]
    if (soloEfectivo) return formas
    if (datosDeTransferencia) formas.push({ valor: 'transferencia', texto: 'Transferencia' })
    if (menu?.pagos?.mercadoPago) formas.push({ valor: 'mercado_pago', texto: 'Mercado Pago' })
    // Dos puertas al mismo cobro: "Mercado Pago" lleva a la app o al checkout, y
    // "Tarjeta" se cobra aca mismo. La tarjeta solo si el local vinculo su
    // cuenta, que es la que trae la public key para tokenizarla.
    if (menu?.pagos?.tarjeta) formas.push({ valor: 'tarjeta', texto: 'Tarjeta de crédito o débito' })
    return formas
  }, [datosDeTransferencia, menu?.pagos?.mercadoPago, menu?.pagos?.tarjeta, soloEfectivo])

  // El formulario se precarga con lo que eligio la vez anterior. Si esa forma de
  // pago ya no esta disponible, vale efectivo: se resuelve al dibujar y no con
  // un efecto, asi no hay un render de mas con el valor viejo puesto.
  const pagoElegido = formasDePago.some((forma) => forma.valor === orderForm.paymentMethod)
    ? orderForm.paymentMethod
    : 'cash'
  const isTableOrder = mesaId != null || templateId === 'kika' || templateId === 'almendra'
  // Entrando por la app (capta.ar), que todavia no se lanzo: se mira, no se pide.
  const appSinPedidos = useAppSinPedidos(
    !demo && mesaId == null && (desdeCapta || esDominioDeLaApp(window.location.hostname)),
    accountId,
  )
  const pwaPromptEnabled = presentation.theme?.pwaInstallPromptEnabled === true
  const rawCategories = menu?.categories ?? emptyCategories
  const categories = useMemo(
    () => {
      if (templateId === 'kika') return normalizeKikaCategories(rawCategories)
      if (templateId === 'almendra') return normalizeAlmendraCategories(rawCategories)
      // El orden ya viene resuelto del backend (menuCategories del
      // dashboard, o category.asc por defecto). Antes se pisaba con un
      // heuristico fijo (milanesa/carne/hamburguesa/... primero) que no
      // dejaba ordenar la carta a mano para una cuenta distinta.
      return rawCategories
    },
    [rawCategories, templateId],
  )

  useEffect(() => {
    if (demo) return
    setDocumentTitle(getAccountDocumentTitle(accountId, presentation, textosRubro.catalogo))
    setDocumentThemeColor(presentation.theme?.primary)
  }, [accountId, demo, presentation, textosRubro])

  useEffect(() => {
    if (!pwaPromptEnabled || status !== 'ready' || isPwaInstalled || isStandalonePwa()) {
      return undefined
    }

    const dismissKey = `install-app-dismissed-${slugify(accountId)}`

    if (getSessionFlag(dismissKey)) {
      return undefined
    }

    const platform = getPwaInstallPlatform()

    const timeout = window.setTimeout(() => {
      setInstallPlatform(platform)
      setInstallPromptOpen(true)
    }, installPromptEvent ? 700 : 1300)

    return () => window.clearTimeout(timeout)
  }, [accountId, installPromptEvent, isPwaInstalled, pwaPromptEnabled, status])

  const allItems = categories.flatMap((category) =>
    category.items.map((item) => ({
      ...item,
      categoryLabel: category.label,
    })),
  )
  // Productos de "Adicionales" y "Bebidas" para mostrar en el carrito (llegan
  // aparte del payload porque la categoria puede estar oculta de la barra).
  const adicionalesItems = useMemo(() => {
    const raw = Array.isArray(menu?.cartAddonItems) ? menu.cartAddonItems : []
    return raw.map((item) => ({ ...item, categoryLabel: item.categoryLabel || 'Adicionales' }))
  }, [menu])
  // Los extras de un helado (categoria "Extras del helado"): paso propio del armador.
  const adicionalesHelado = useMemo(
    () => (Array.isArray(menu?.adicionalesDeHelado) ? menu.adicionalesDeHelado : []),
    [menu],
  )
  const idsAdicionalesHelado = useMemo(
    () => new Set(adicionalesHelado.map((item) => item.id)),
    [adicionalesHelado],
  )
  const bebidasItems = useMemo(() => {
    const raw = Array.isArray(menu?.cartBeverageItems) ? menu.cartBeverageItems : []
    return raw.map((item) => ({ ...item, categoryLabel: item.categoryLabel || 'Bebidas' }))
  }, [menu])
  // Sin categoria elegida todavia, kika/sabor-pampa/burger arrancan
  // mostrando la carta completa (una seccion por categoria) en vez de
  // encerrar al cliente en la primera categoria del orden.
  const showsFullMenuByDefault =
    templateId === 'kika' || templateId === 'sabor-pampa' || templateId === 'burger'
    // La panaderia entra mostrando destacados y todas las secciones: con una
    // categoria ya elegida, el cliente aterrizaba viendo solo los panes.
    || templateId === 'panaderia'
    // El menu unificado de Capta muestra todas las secciones una abajo de otra.
    || templateId === 'capta'
    // Y cualquier local que lo pida: una carta larga no entra en una sola
    // categoria. Sin esto, aunque no haya categoria elegida se cae igual en la
    // primera de la lista.
    || presentation.theme?.abrirCartaCompleta === true
  const currentCategory =
    categories.find((category) => category.id === selectedCategory) ??
    (showsFullMenuByDefault ? null : categories[0] ?? null)
  const categoryItems = currentCategory?.items ?? (showsFullMenuByDefault ? allItems : [])
  const heroDish = categoryItems[0] ?? allItems[0] ?? null
  const deferredSearchQuery = useDeferredValue(searchQuery)
  const normalizedSearchQuery = normalizeSearchText(deferredSearchQuery)
  const isSearchActive = normalizedSearchQuery.length > 0
  const searchResults = useMemo(
    () => searchMenuItems(allItems, deferredSearchQuery),
    [allItems, deferredSearchQuery],
  )
  const visibleCategoryItems = isSearchActive ? searchResults : categoryItems
  // Los sabores de una heladeria, para el selector que se abre al elegir un
  // formato. Vienen marcados desde la API con la misma regla que usan el panel
  // y el agente, asi que no hace falta configurar nada por local.
  const saboresParaElegir = useMemo(
    () => allItems.filter((item) => item?.soloEleccion && item?.availableForOrder !== false),
    [allItems],
  )
  // Solo los tipos que este local TIENE cargados. Los tres son fijos en el
  // codigo (kilo / conos y copas / promos), asi que una heladeria que solo
  // vende por peso mostraba dos tarjetas que llevaban a pantallas vacias.
  const gelatoFormats = getGelatoFormats().filter((formato) => {
    if (formato.id === 'conos' && configuracionDeHeladeria(presentation.theme).carta) return false
    if (formato.id === 'conos') return categories.some((c) => /cono|copa/i.test(c.label || ''))
    if (formato.id === 'promos') return categories.some((c) => /promo|combo/i.test(c.label || ''))
    return true
  })
  // Los gustos se buscan por la MARCA que les puso el servidor (soloEleccion),
  // no por como se llama la categoria: buscando "sabores" en el nombre, las
  // heladerias que la cargaron en singular —que es el nombre que propone el
  // dashboard— se quedaban sin ningun gusto.
  //
  // Los envases si van por nombre primero, porque un local puede tener otra
  // categoria con precio (conos, promos) y hay que quedarse con la de potes.
  const gelatoSizeOptions = [
    ...(categories.find((category) => slugify(category.label).includes('formato-tamano'))
      ?? categories.find((category) => category.items?.some((item) => item.pideEleccion)))?.items ?? [],
  ].sort((a, b) => a.unitPrice - b.unitPrice)
  const selectedGelatoSize =
    gelatoSizeOptions.find((item) => item.id === gelatoSizeId) ?? gelatoSizeOptions[0] ?? null
  const configHeladeria = useMemo(
    () => configuracionDeHeladeria(presentation.theme),
    [presentation.theme],
  )
  // Armando una promo mandan sus reglas: cuantos gustos entran en cada pote y,
  // si la promo los limita, cuales.
  // Una promo en cuartos esta ANCLADA al cuarto: cada pote lleva los gustos que
  // entran en un cuarto (los que el local configuro para ese tamano), salvo que
  // la promo fije su propio tope.
  const tamanoCuarto = gelatoSizeOptions.find((item) => /(^|[^\d])1\s*\/\s*4|(^|[^a-z])cuarto([^a-z]|$)/i.test(String(item.name || '')))
  const esPromoDeCuartos = Boolean(promoEnCurso && /cuarto/i.test(String(promoEnCurso.producto?.name || '')))
  const gelatoFlavorLimit = promoEnCurso
    ? promoEnCurso.promo.topePorPote
      || topeDeSabores(esPromoDeCuartos && tamanoCuarto ? tamanoCuarto : selectedGelatoSize, configHeladeria)
    : topeDeSabores(selectedGelatoSize, configHeladeria)
  const { sabores: todosLosSabores, chips: chipsDeTodos } = useMemo(
    () => saboresAgrupados(categories.find((category) => category.soloEleccion)?.items, configHeladeria),
    [categories, configHeladeria],
  )
  const saboresDeLaPromo = promoEnCurso?.promo.sabores ?? []
  // Con la promo limitada no se dibujan los chips: son cinco gustos, filtrar
  // cinco cosas es mas ruido que ayuda.
  const gelatoFlavorOptions = saboresDeLaPromo.length
    ? todosLosSabores.filter((sabor) => saboresDeLaPromo.includes(sabor.id))
    : todosLosSabores
  const gelatoFlavorCategories = saboresDeLaPromo.length ? [] : chipsDeTodos
  // Si el local borro el grupo que estaba filtrando, se vuelve a "Todos": el
  // filtro viejo dejaria la pantalla vacia sin ningun chip marcado.
  const filtroDeSaboresVigente = gelatoFlavorCategories.includes(gelatoFlavorFilter)
    ? gelatoFlavorFilter
    : 'Todos'
  const filteredGelatoFlavors =
    filtroDeSaboresVigente === 'Todos'
      ? gelatoFlavorOptions
      : gelatoFlavorOptions.filter((item) => item.flavorCategory === filtroDeSaboresVigente)
  // Los productos de las promos NO se ofrecen sueltos. Se piden tocando su
  // cartel, que es lo unico que sabe de cuantos potes es y como preguntar los
  // gustos: agregado desde una lista entraria al carrito vacio, un kilo de
  // catorce mil sin ningun sabor elegido.
  const idsDePromos = useMemo(
    () => new Set(configHeladeria.promos.map((promo) => promo.productoId).filter(Boolean)),
    [configHeladeria],
  )
  const recommendations = allItems
    .filter((item) => item.id !== selectedDish?.id && !idsDePromos.has(item.id))
    .slice(0, 4)
  const currencySymbol = menu?.currencySymbol ?? '$'

  const cartCount = useMemo(() => cart.reduce((total, line) => total + line.quantity, 0), [cart])

  const cartSubtotal = useMemo(
    () => cart.reduce((total, line) => total + line.unitPrice * line.quantity, 0),
    [cart],
  )

  const cartItems = cart
  const redemptionCount = useMemo(
    () => rewardRedemptions.reduce((total, line) => total + line.quantity, 0),
    [rewardRedemptions],
  )
  const redemptionPointsTotal = useMemo(
    () => rewardRedemptions.reduce((total, line) => total + line.pointsCost * line.quantity, 0),
    [rewardRedemptions],
  )
  const redemptionDiscountTotal = useMemo(
    () => calculateRedemptionDiscountTotal(rewardRedemptions, cartSubtotal),
    [rewardRedemptions, cartSubtotal],
  )
  const cartTotal = Math.max(0, cartSubtotal - redemptionDiscountTotal)
  const configuredDeliveryFee = Math.max(
    0,
    Number(
      menu?.deliveryFee ??
        menu?.delivery_fee ??
        menu?.restaurant?.deliveryFee ??
        menu?.restaurant?.delivery_fee ??
        0,
    ) || 0,
  )
  const hasDiscountRedemptions = rewardRedemptions.some((line) => line.rewardType === 'discount')
  const orderCount = cartCount + redemptionCount
  const hasOrderItems = orderCount > 0
  // La barra "Ver mi pedido" no tiene nada que mostrar con el carrito vacio.
  // En panaderia ademas hacia dano: queda fija abajo, encima de la barra de
  // navegacion, asi que la navegacion parecia aparecer recien al agregar el
  // primer producto. Siempre habia estado ahi, tapada.
  const barraDePedidoPideItems = templateId === 'pizzeria' || templateId === 'panaderia'
    || templateId === 'gelato'
  const mostrarBarraDePedido = (!vistaCapta && !barraDePedidoPideItems) || hasOrderItems
  const deliveryZonesEnabled = Boolean(
    menu?.deliveryZonesEnabled &&
      Array.isArray(menu?.deliveryZones) &&
      menu.deliveryZones.some((zone) => zone?.active !== false && Array.isArray(zone?.polygon) && zone.polygon.length >= 3),
  )
  // Envio gratis desde un monto de comida (lo paga el local): debajo se cobra la zona.
  const envioGratisDesde = Number(menu?.envioGratisDesde) || 0
  const llegoAlEnvioGratis = envioGratisDesde > 0 && cartSubtotal >= envioGratisDesde
  const selectedDeliveryFee =
    hasOrderItems && !isTableOrder && orderForm.deliveryType === 'delivery' && !llegoAlEnvioGratis
      ? deliveryZonesEnabled
        ? Number(deliveryQuote?.fee || 0)
        : configuredDeliveryFee
      : 0
  const deliveryZoneBlocksCheckout =
    hasOrderItems &&
    !isTableOrder &&
    orderForm.deliveryType === 'delivery' &&
    deliveryZonesEnabled &&
    deliveryQuote?.allowed !== true
  const deliveryCity = String(menu?.city || '').trim()
  const deliveryProvince = String(menu?.province || '').trim()
  const paymentSurchargeConfig = menu?.businessHours?._settings?.paymentSurcharge
  const paymentSurchargePercent =
    hasOrderItems &&
    !isTableOrder &&
    paymentSurchargeConfig &&
    Array.isArray(paymentSurchargeConfig.methods) &&
    paymentSurchargeConfig.methods.includes(orderForm.paymentMethod)
      ? Number(paymentSurchargeConfig.percent || 0)
      : 0
  const paymentSurchargeAmount =
    paymentSurchargePercent > 0
      ? Math.round(((cartTotal + selectedDeliveryFee) * paymentSurchargePercent) / 100)
      : 0
  // ---------------------------------------- puntos de Capta Delivery
  //
  // Solo existen si el cliente entro desde la app (menu.net.ar/pedi): son de
  // Capta, no del local, y el descuento lo pone Capta.
  const [puntosTraidos, setPuntosTraidos] = useState(null)
  const [usarPuntosCapta, setUsarPuntosCapta] = useState(false)
  // La cuenta de Capta (entrar con el codigo por WhatsApp). Usar puntos exige
  // que el celular del pedido sea el verificado: lo controla el servidor.
  const [sesionCapta, setSesionCapta] = useState(() => demo ? null : leerSesion())
  // Sube cuando gana algo en la ruleta: hay que volver a pedir sus cupones.
  const [vueltaRuleta, setVueltaRuleta] = useState(0)
  const desdeLaVitrina = desdeCapta && !demo
  useTrafico(isCheckoutOpen ? 'checkout' : isCartOpen ? 'carrito' : selectedDish || gelatoBuilderOpen ? 'producto' : isLoyaltyOpen ? 'puntos' : isCommunityOpen ? 'registro' : 'negocio', accountId, desdeLaVitrina)

  // Embudo de conversion (src/embudo.js): visita, carrito y checkout, una vez por sesion. El pedido
  // lo anota el servidor con la atribucion que viaja en el payload.
  useEffect(() => {
    if (demo || status !== 'ready') return
    registrarPaso(accountId, 'visita', { desdeVitrina: desdeLaVitrina, mesa: isTableOrder })
  }, [demo, status, accountId, desdeLaVitrina, isTableOrder])
  useEffect(() => {
    if (demo || cart.length === 0) return
    registrarPaso(accountId, 'carrito', { desdeVitrina: desdeLaVitrina, mesa: isTableOrder })
  }, [demo, cart.length, accountId, desdeLaVitrina, isTableOrder])
  useEffect(() => {
    if (demo || !isCheckoutOpen) return
    registrarPaso(accountId, 'checkout', { desdeVitrina: desdeLaVitrina, mesa: isTableOrder })
  }, [demo, isCheckoutOpen, accountId, desdeLaVitrina, isTableOrder])
  const celularDelPedido = celularValido(orderForm.phone) ? normalizarCelular(orderForm.phone) : ''
  const tokenSesionCapta = sesionCapta?.token || null
  useEffect(() => {
    if (!desdeLaVitrina || !tokenSesionCapta) return undefined
    let vivo = true
    const consultar = async () => {
      try {
        const actual = await refrescarSesionGuardada(tokenSesionCapta)
        if (vivo && actual) setSesionCapta((anterior) => anterior?.token === tokenSesionCapta ? actual : anterior)
      } catch (e) {
        if (vivo && e.status === 401 && leerSesion()?.token === tokenSesionCapta) { borrarSesion(); setSesionCapta(null) }
      }
    }
    void consultar()
    const alVolver = () => { if (!document.hidden) void consultar() }
    document.addEventListener('visibilitychange', alVolver)
    return () => { vivo = false; document.removeEventListener('visibilitychange', alVolver) }
  }, [desdeLaVitrina, tokenSesionCapta])

  useEffect(() => {
    if (!desdeLaVitrina || !celularDelPedido) return undefined

    let vivo = true
    fetch(`/api/delivery/puntos?telefono=${encodeURIComponent(celularDelPedido)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((datos) => {
        if (vivo && (datos?.config?.activo || datos?.regalos?.length)) setPuntosTraidos(datos)
      })
      .catch(() => {
        // Los puntos son un extra: si no se pueden leer, el pedido sigue igual.
      })

    return () => {
      vivo = false
    }
  }, [desdeLaVitrina, celularDelPedido])

  // Lo que vino es de UN celular: si el cliente lo corrige, lo anterior deja de
  // valer sin tener que limpiarlo a mano.
  const puntosCapta = puntosTraidos && puntosTraidos.telefono === celularDelPedido ? puntosTraidos : null

  // ---------------------------------------- cupones de Capta Delivery
  //
  // Los crea el admin y los paga Capta. Solo valen si el cliente entro desde la
  // app. El descuento lo calcula el SERVIDOR (/api/delivery/cupones/validar) y
  // se vuelve a validar al crear el pedido.
  const [cuponTexto, setCuponTexto] = useState('')
  // El codigo de descuento de una campaña del LOCAL (shared/codigoDescuento.js) llega en el link del
  // mensaje (?codigo=ABCD2345): se guarda mientras dure la visita y entra solo como "cupon pedido".
  // Usa el mismo campo y el mismo camino que el cupon de Capta; el servidor sabe cual es cual.
  const [codigoDelLink] = useState(() => {
    if (typeof window === 'undefined') return ''
    try {
      const delLink = normalizarCodigoLocal(new URLSearchParams(window.location.search).get('codigo'))
      if (delLink) {
        window.sessionStorage.setItem('capta:codigo-descuento', delLink)
        return delLink
      }
      return normalizarCodigoLocal(window.sessionStorage.getItem('capta:codigo-descuento'))
    } catch {
      return ''
    }
  })
  const [cuponSolicitado, setCuponSolicitado] = useState(
    () => (desdeLaVitrina ? leerBeneficioElegido() : '') || codigoDelLink,
  )
  const [resultadoCupon, setResultadoCupon] = useState(null)
  const [intentoCupon, setIntentoCupon] = useState(0)
  const [cuponesAlAlcance, setCuponesAlAlcance] = useState([])
  const tienePromoLanzamiento = desdeLaVitrina && cart.some((line) => line.ofertaCapta?.lanzamiento === true)
  useEffect(() => {
    if (!tienePromoLanzamiento) return
    setRewardRedemptions((actuales) => actuales.length ? [] : actuales)
    setUsarPuntosCapta(false)
  }, [tienePromoLanzamiento])
  const contextoCupon = useMemo(() => ({
    codigo: cuponSolicitado,
    slug: accountId,
    comida: cartTotal,
    envio: selectedDeliveryFee,
    items: cart.map((line) => ({ productId: line.productId || null, unitPrice: line.unitPrice, quantity: line.quantity })),
    telefono: celularDelPedido,
    sesionCapta: sesionCapta?.token,
    // Los cupones de Capta valen solo desde la app; los codigos del local, en su menu siempre.
    desdeVitrina: desdeLaVitrina,
  }), [cuponSolicitado, accountId, cartTotal, selectedDeliveryFee, cart, celularDelPedido, sesionCapta?.token, desdeLaVitrina])

  const envioPendiente = !isTableOrder && orderForm.deliveryType === 'delivery' && deliveryZonesEnabled && deliveryQuote?.allowed !== true
  // Desde la app hace falta el celular y el envio resuelto (los cupones de Capta dependen de eso). En
  // el menu del local solo hay codigos del local: si a uno le falta algo (la direccion, para el de envio
  // gratis), el servidor contesta que falta y se vuelve a mirar cuando cambia el pedido.
  const revisarCupon = Boolean(
    !tienePromoLanzamiento && cuponSolicitado && hasOrderItems && !isTableOrder && (!desdeLaVitrina || (celularDelPedido && !envioPendiente)),
  )
  const resultadoActual = revisarCupon && resultadoCupon?.contexto === contextoCupon && resultadoCupon.intento === intentoCupon
    ? resultadoCupon
    : null
  const cuponAplicado = !tienePromoLanzamiento && resultadoActual?.datos?.ok ? resultadoActual.datos : null
  const cuponProbando = revisarCupon && !resultadoActual
  const beneficioPendiente = Boolean(!tienePromoLanzamiento && cuponSolicitado && hasOrderItems && !resultadoActual)
  const elegirCupon = (codigo) => {
    if (desdeLaVitrina && codigo) {
      setUsarPuntosCapta(false)
      setRewardRedemptions([])
    }
    setCuponSolicitado(codigo)
    setCuponTexto('')
    setIntentoCupon((previo) => previo + 1)
    if (leerBeneficioElegido() === cuponSolicitado && codigo !== cuponSolicitado) guardarBeneficioElegido('')
    // El codigo que vino en el link se olvida al quitarlo, cambiarlo o usarlo: no vuelve solo.
    if (codigo !== codigoDelLink) {
      try {
        window.sessionStorage.removeItem('capta:codigo-descuento')
      } catch {
        // sin almacenamiento no hay nada que borrar
      }
    }
  }

  useEffect(() => {
    if (!revisarCupon || !isCheckoutOpen) return undefined
    const controller = new AbortController()
    const espera = window.setTimeout(async () => {
      try {
        const respuesta = await fetch('/api/delivery/cupones', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(contextoCupon),
          signal: controller.signal,
        })
        const datos = await respuesta.json()
        if (!controller.signal.aborted) setResultadoCupon({ contexto: contextoCupon, intento: intentoCupon, datos })
      } catch {
        if (!controller.signal.aborted) {
          setResultadoCupon({
            contexto: contextoCupon,
            intento: intentoCupon,
            datos: { motivo: 'No pudimos revisar el cupón. Probá de nuevo.' },
          })
        }
      }
    }, 300)
    return () => {
      controller.abort()
      window.clearTimeout(espera)
    }
  }, [contextoCupon, intentoCupon, isCheckoutOpen, revisarCupon])

  // Los cupones al alcance: los de la cuenta (si entro) y las ofertas a la vista.
  useEffect(() => {
    if (!desdeLaVitrina) return undefined
    let vivo = true
    fetch('/api/delivery/cupones', {
      headers: sesionCapta?.token ? { Authorization: `Bearer ${sesionCapta.token}` } : {},
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((datos) => {
        if (!vivo || !datos) return
        const propios = (datos.billetera || []).map((c) => ({ ...c, propio: true }))
        const resto = (datos.ofertas || []).filter((o) => !propios.some((p) => p.codigo === o.codigo))
        setCuponesAlAlcance([...propios, ...resto])
      })
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [desdeLaVitrina, sesionCapta?.token, vueltaRuleta])

  // La barra de abajo de la app (Inicio, Pedidos, Guardados, Perfil) tambien se
  // ve dentro de un menu cuando el cliente entro desde la vitrina, en TODAS sus
  // pantallas: la lista, la ficha del producto, el carrito, el checkout y el
  // armado del pote. Menos en las plantillas que ya traen su propia barra abajo.
  const mostrarBarraCapta =
    desdeLaVitrina &&
    status === 'ready' &&
    !isTableOrder &&
    // En la app de las tiendas la barra va en TODAS las pantallas (pedido del dueño, 1/12).
    (!vistaCapta || enLaApp() || (!selectedDish && !isCartOpen && !isCheckoutOpen && !gelatoBuilderOpen)) &&
    !['burger', 'blue-burger', 'host', 'kika', 'almendra', 'florian'].includes(templateId)
  useEffect(() => {
    document.body.classList.toggle('cb-activo', mostrarBarraCapta)
    return () => document.body.classList.remove('cb-activo')
  }, [mostrarBarraCapta])

  const descuentoCupon = cuponAplicado?.pesos ?? 0
  const cuponEnEnvio = cuponAplicado?.tipo === 'envio_gratis' || cuponAplicado?.enEnvio ? descuentoCupon : 0
  const cuponEnComida = descuentoCupon - cuponEnEnvio

  // Cuanto puede usar en ESTE pedido: lo miran las dos puntas con la misma
  // cuenta (shared/puntosCapta.js) para que no le ofrezcamos algo que el
  // servidor despues le rechaza. Los puntos se calculan sobre lo que queda
  // despues del cupon.
  const canjeCapta = useMemo(() => {
    if (!puntosCapta || !hasOrderItems) return { pesos: 0, puntos: 0, motivo: '' }
    return canjeConRegalos(
      {
        puntos: puntosCapta.puntos,
        regalos: puntosCapta.regalos || [],
        local: [menu?.accountId, accountId].filter(Boolean),
        items: cart.map((line) => ({ productId: line.productId || null, unitPrice: line.unitPrice, quantity: line.quantity })),
        comida: Math.max(0, cartTotal - cuponEnComida),
        envio: Math.max(0, selectedDeliveryFee - cuponEnEnvio),
        promosLanzamiento: tienePromoLanzamiento,
      },
      puntosCapta.config,
    )
  }, [puntosCapta, hasOrderItems, cart, menu?.accountId, accountId, cartTotal, selectedDeliveryFee, cuponEnComida, cuponEnEnvio, tienePromoLanzamiento])
  // Los puntos que tiene para ESTE local: el saldo comun mas los regalos que valen aca.
  const regalosDeEsteLocal = (puntosCapta?.regalos || []).filter(
    (r) => !r.locales?.length || r.locales.includes(menu?.accountId) || r.locales.includes(accountId),
  )
  const puntosDeRegaloAca = regalosDeEsteLocal.reduce((total, r) => total + (r.restantes || 0), 0)
  const puntosParaMostrar = (puntosCapta?.puntos || 0) + puntosDeRegaloAca

  const celularVerificado = Boolean(celularDelPedido && sesionCapta?.cliente?.telefono === celularDelPedido && cuentaPuedeUsarBeneficios(sesionCapta.cliente))
  const descuentoCapta = !tienePromoLanzamiento && !cuponSolicitado && !rewardRedemptions.length && usarPuntosCapta && celularVerificado ? canjeCapta.pesos : 0
  const orderTotal = Math.max(
    0,
    cartTotal + selectedDeliveryFee + paymentSurchargeAmount - descuentoCapta - descuentoCupon,
  )
  const orderTotalLabel = vistaCapta && envioPendiente && hasOrderItems
    ? 'Envío por calcular'
    : orderTotal > 0 || (vistaCapta && hasOrderItems)
    ? formatPrice(orderTotal, currencySymbol)
    : redemptionCount > 0
      ? 'Canje'
      : 'Sin productos'
  const resumenCapta = (
    <dl className="cu-importes" aria-label="Importes del pedido" aria-live="polite">
      <div><dt>Subtotal</dt><dd>{formatPrice(cartSubtotal, currencySymbol)}</dd></div>
      {isTableOrder ? null : (
        <div>
          <dt>{orderForm.deliveryType === 'delivery' ? 'Envío' : 'Retiro en el local'}</dt>
          <dd>{envioPendiente ? 'Por calcular' : selectedDeliveryFee > 0 ? formatPrice(selectedDeliveryFee, currencySymbol) : menu?.envioGratis || llegoAlEnvioGratis ? 'Gratis' : 'Sin costo'}</dd>
        </div>
      )}
      {paymentSurchargeAmount > 0 ? (
        <div><dt>Recargo por {getPaymentSurchargeLabel(orderForm.paymentMethod)}</dt><dd>{formatPrice(paymentSurchargeAmount, currencySymbol)}</dd></div>
      ) : null}
      {redemptionDiscountTotal + descuentoCupon + descuentoCapta > 0 ? (
        <div className="cu-importes-descuento"><dt>Descuento</dt><dd>−{formatPrice(redemptionDiscountTotal + descuentoCupon + descuentoCapta, currencySymbol)}</dd></div>
      ) : null}
      <div className="cu-importes-total">
        <dt>{envioPendiente || beneficioPendiente ? 'Total parcial' : 'Total a pagar'}</dt>
        <dd>{formatPrice(orderTotal, currencySymbol)}</dd>
      </div>
    </dl>
  )

  const loyaltySettings = menu?.loyalty?.settings ?? null
  const premioCenaBabson = !desdeLaVitrina && String(accountId || menu?.accountId || '').toLowerCase() === 'babson' && loyaltySettings?.enabled
    ? menu?.loyalty?.rewards?.find((premio) => premio.isActive !== false && String(premio.title || '').trim().toLowerCase() === 'cena para 2 personas')
    : null
  const pointsName = loyaltyData?.settings?.pointsName ?? loyaltySettings?.pointsName ?? 'puntos'
  const loyaltyEarnPreview = useMemo(
    () => calculateLoyaltyEarnPreview(cartTotal, loyaltySettings),
    [cartTotal, loyaltySettings],
  )
  const loyaltyEarnPreviewText =
    loyaltySettings?.enabled && hasOrderItems
      ? getLoyaltyEarnPreviewText(
          loyaltyEarnPreview,
          pointsName,
          cartTotal,
          loyaltySettings,
          currencySymbol,
        )
      : ''
  // Un sabor no se puede "sumar" al carrito: ofrecerlo como recomendacion es
  // invitar a algo que despues no se deja hacer. Las promos tampoco: se piden
  // tocando su cartel, que es lo unico que sabe de cuantos potes son.
  const productosParaSugerir = useMemo(() => {
    const idsBebidas = new Set(bebidasItems.map((item) => item.id))
    return allItems.filter((item) =>
      !item.soloEleccion &&
      !idsDePromos.has(item.id) &&
      !idsAdicionalesHelado.has(item.id) &&
      !idsBebidas.has(item.id) &&
      !slugify(item.categoryLabel ?? '').includes('bebida')
    )
  }, [allItems, idsDePromos, idsAdicionalesHelado, bebidasItems])
  const cartExtraSections = [
    adicionalesItems.length
      ? { key: 'adicionales', title: 'Adicionales', items: adicionalesItems }
      : null,
    bebidasItems.length
      ? { key: 'bebidas', title: 'Bebidas', items: bebidasItems }
      : null,
  ].filter(Boolean)
  const sugerenciasDelCarrito = [
    ...(cartExtraSections.length ? [] : buildCartPairingSuggestions(cartItems, productosParaSugerir)),
    ...buildCartRecommendations(cartItems, productosParaSugerir),
  ]
  const cartRecommendations = [...new Map(sugerenciasDelCarrito.map((item) => [item.id, item])).values()]
  // Pausa manual del local (por ejemplo, un temporal): el servidor la manda en menu.ordering y gana
  // sobre los horarios. Sin esto el menu se veia abierto y recien al enviar el pedido avisaba.
  const orderingStatus = appSinPedidos
    ? { configured: true, isOpen: false, paused: true, titulo: tituloAppCerrada(Date.now(), accountId), message: mensajeAppCerrada(Date.now(), accountId), nextOpenText: '', scheduleText: '' }
    : !demo && mesaId == null && menu?.businessHours?._settings?.deliveryCapta === true && pausaGeneral(currentTime)
    ? { configured: true, isOpen: false, paused: true, titulo: pausaGeneral(currentTime).titulo, message: pausaGeneral(currentTime).mensaje, nextOpenText: '', scheduleText: '' }
    : menu?.ordering?.paused === true
    ? { configured: true, isOpen: false, paused: true, message: menu.ordering.message || '', nextOpenText: '', scheduleText: '' }
    : menu?.businessHours
    ? getBusinessOpenStatus(menu.businessHours, new Date(currentTime))
    : menu?.ordering ?? {
        configured: false,
        isOpen: true,
        message: '',
        nextOpenText: '',
        scheduleText: '',
      }
  // Cerrado, pero el local toma pedidos programados: se puede armar el pedido
  // y dejarlo para una hora en que este abierto. El servidor vuelve a validar.
  const programadosDelLocal = menu?.programados ?? null
  const cerradoAhora = Boolean(orderingStatus.configured && !orderingStatus.isOpen)
  const turnosProgramables = useMemo(() => {
    // Pausado no es "cerrado por horario": tampoco se puede dejar programado.
    if (!cerradoAhora || orderingStatus.paused || !programadosDelLocal || !menu?.businessHours || isTableOrder) return []
    return turnosParaProgramar(menu.businessHours, new Date(currentTime), { anticipo: programadosDelLocal.anticipo })
  }, [cerradoAhora, orderingStatus.paused, programadosDelLocal, menu?.businessHours, isTableOrder, currentTime])
  const puedeProgramar = turnosProgramables.length > 0
  // Si el horario elegido se paso (la pagina quedo abierta), hay que elegir otro.
  const turnoElegido = turnosProgramables.some((t) => t.iso === programadoPara) ? programadoPara : ''
  const orderingBlocked = Boolean(cerradoAhora && !puedeProgramar)

  // El producto que eligio en la busqueda de la vitrina: se abre su ficha.
  useEffect(() => {
    if (!productoPedido || productoAbiertoRef.current || status !== 'ready' || !allItems.length) return undefined
    const espera = window.setTimeout(() => {
      if (productoAbiertoRef.current) return
      productoAbiertoRef.current = true
      try {
        const url = new URL(window.location.href)
        url.searchParams.delete('producto')
        window.history.replaceState(null, '', url.toString())
      } catch {
        // la direccion queda como estaba
      }
      const item = allItems.find((i) => String(i.id) === String(productoPedido) || String(i.productId) === String(productoPedido))
      if (item) handleOpenDish(item)
    }, 0)
    return () => window.clearTimeout(espera)
    // handleOpenDish se arma en cada render; lo que importa es que el menu cargo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productoPedido, status, allItems])

  // Volver a pedir: el carrito sale del ultimo pedido guardado en este
  // telefono, con los precios y el stock de HOY (shared/volverAPedir.js).
  useEffect(() => {
    if (!quiereRepetir || repetidoRef.current || status !== 'ready' || !allItems.length) return undefined
    // Se arma apenas termina de dibujarse el menu (no en medio del dibujado).
    const espera = window.setTimeout(() => {
      if (repetidoRef.current) return
      repetidoRef.current = true
      try {
        const url = new URL(window.location.href)
        url.searchParams.delete('repetir')
        window.history.replaceState(null, '', url.toString())
      } catch {
        // la direccion queda como estaba: no importa
      }
      const guardado = ultimoPedidoDe(almacenDelNavegador(), accountId)
      if (!guardado) return
      const { lineas, faltan } = rearmarCarrito(guardado, allItems, (item) => item.unitPrice ?? toNumericPrice(item.price))
      if (lineas.length) {
        setCart(
          lineas.map(({ item, cantidad, unitPrice, notes }) => ({
            lineId: `${item.id}::${notes || 'default'}`,
            id: item.id,
            productId: item.productId || (item.isDailyMenu ? null : item.id),
            name: item.name,
            price: formatPrice(unitPrice, currencySymbol),
            unitPrice,
            quantity: cantidad,
            maxQuantity: typeof item.maxQuantity === 'number' ? item.maxQuantity : null,
            availableForOrder: item.availableForOrder,
            notes,
            image: item.image,
            categoryLabel: item.categoryLabel ?? '',
          })),
        )
        setIsCartOpen(true)
      }
      setAvisoRepetir({ cargados: lineas.length, faltan })
    }, 0)
    return () => window.clearTimeout(espera)
  }, [quiereRepetir, status, allItems, accountId, currencySymbol])
  const orderingClosedMessage = getOrderingClosedMessage(orderingStatus)

  const requestDeliveryQuote = useCallback(async (form) => {
    const address = String(form.address || '').trim()

    if (!deliveryZonesEnabled || form.deliveryType !== 'delivery') {
      return null
    }

    // Con el punto marcado en el mapa no hace falta la direccion para cotizar.
    if (address.length < 4 && !(form.coordinates?.lat && form.coordinates?.lng)) {
      return {
        enabled: true,
        allowed: false,
        fee: 0,
        message: 'Ingresá calle y altura para calcular el envío.',
      }
    }

    const params = new URLSearchParams({
      address,
      neighborhood: String(form.neighborhood || '').trim(),
      city: String(form.city || menu?.city || '').trim(),
    })
    if (deliveryProvince) params.set('province', deliveryProvince)
    // Desde capta.ar el envio de un local con delivery propio lo cotiza Capta (shared/captaSoloApp.js).
    if (desdeLaVitrina && (menu?.captaSoloApp === true || menu?.envioClienteEnLaApp === true)) params.set('vitrina', '1')
    if (form.coordinates?.lat && form.coordinates?.lng) {
      params.set('lat', String(form.coordinates.lat))
      params.set('lng', String(form.coordinates.lng))
      params.set('confirmed', 'true')
      if (form.coordinates.label) params.set('label', String(form.coordinates.label))
      // Una opcion de la lista que no es la puerta exacta trae su duda: el
      // envio se cobra igual que como se mostro.
      if (Number(form.coordinates.radio) > 0) params.set('radio', String(form.coordinates.radio))
    }
    const response = await fetch(
      `/api/accounts/${encodeURIComponent(accountId)}/delivery-zone?${params.toString()}`,
      { cache: 'no-store' },
    )
    const payload = await response.json().catch(() => null)

    if (!response.ok) {
      throw new Error(payload?.message || 'No pudimos calcular el envío para esa dirección.')
    }

    return payload
  }, [accountId, deliveryProvince, deliveryZonesEnabled, menu?.city, desdeLaVitrina, menu?.captaSoloApp])

  useEffect(() => {
    let cancelled = false
    const address = orderForm.address.trim()
    const deliveryType = orderForm.deliveryType
    const quoteForm = {
      address: orderForm.address,
      neighborhood: orderForm.neighborhood,
      city: deliveryCity,
      deliveryType,
      // Si la direccion es la misma que confirmo la ultima vez, ya sabemos en
      // que punto del mapa cae: el envio sale con el precio puesto, sin
      // pedirle otra vez que la elija de la lista.
      // El punto marcado en el mapa manda: es la puerta, no una interpretacion
      // de lo escrito.
      coordinates: ubicacionElegida || coordenadasGuardadas(
        datosGuardados,
        { address: orderForm.address, neighborhood: orderForm.neighborhood },
        deliveryCity,
      ),
    }

    const timeout = window.setTimeout(async () => {
      if (!deliveryZonesEnabled || deliveryType !== 'delivery') {
        if (!cancelled) {
          setDeliveryQuote(null)
          setDeliveryQuoteStatus('idle')
        }
        return
      }

      if (address.length < 4 && !quoteForm.coordinates) {
        if (!cancelled) {
          setDeliveryQuote({
            enabled: true,
            allowed: false,
            fee: 0,
            message: 'Ingresá calle y altura para calcular el envío.',
          })
          setDeliveryQuoteStatus('idle')
        }
        return
      }

      try {
        if (!cancelled) setDeliveryQuoteStatus('checking')
        const quote = await requestDeliveryQuote(quoteForm)

        if (!cancelled) {
          setDeliveryQuote(quote)
          setDeliveryQuoteStatus(quote?.allowed ? 'ready' : 'error')
        }
      } catch (error) {
        if (!cancelled) {
          setDeliveryQuote({
            enabled: true,
            allowed: false,
            fee: 0,
            message: error instanceof Error ? error.message : 'No pudimos calcular el envío.',
          })
          setDeliveryQuoteStatus('error')
        }
      }
    }, 650)

    return () => {
      cancelled = true
      window.clearTimeout(timeout)
    }
  }, [
    accountId,
    datosGuardados,
    deliveryZonesEnabled,
    // Mover o quitar el pin cambia el punto: el envio se vuelve a calcular.
    ubicacionElegida,
    orderForm.address,
    orderForm.deliveryType,
    orderForm.neighborhood,
    deliveryCity,
    requestDeliveryQuote,
  ])

  function showOrderingClosedNotice() {
    setOrderingNotice(
      orderingStatus.titulo ? { titulo: orderingStatus.titulo, texto: orderingClosedMessage } : orderingClosedMessage,
    )
  }

  function handleCloseInstallPrompt() {
    setInstallPromptOpen(false)
    setInstallStepsOpen(false)
    setSessionFlag(`install-app-dismissed-${slugify(accountId)}`)
  }

  async function handleInstallApp() {
    if (!installPromptEvent) {
      setInstallStepsOpen(true)
      return
    }

    const promptEvent = installPromptEvent
    setInstallPromptEvent(null)

    try {
      await promptEvent.prompt()
      const choice = await promptEvent.userChoice

      if (choice?.outcome === 'accepted') {
        setIsPwaInstalled(true)
        handleCloseInstallPrompt()
        return
      }
    } catch {
      // Keep the fallback visible if the native prompt is not available anymore.
    }

    setInstallStepsOpen(true)
  }

  function handleAddItem(item, quantity = 1, configuration = null) {
    if (orderingBlocked) {
      showOrderingClosedNotice()
      return false
    }

    // Un sabor no se vende solo: el precio lo pone el formato. Antes se podia
    // agregar y el carrito quedaba en "1 producto / Sin productos".
    if (item?.soloEleccion) {
      const formato = allItems.find((otro) => otro?.pideEleccion)?.name
      setOrderingNotice({
        titulo: 'Elegi primero el formato',
        texto: formato
          ? `${item.name} se elige despues, cuando pedis un formato (por ejemplo ${formato}).`
          : `${item.name} se elige despues, cuando pedis un formato.`,
      })
      return false
    }

    // Cinturon: si un producto de promo llega hasta aca desde cualquier lista,
    // se abre su armador en vez de entrar suelto al carrito.
    if (!configuration && idsDePromos.has(item?.id)) {
      const promo = configHeladeria.promos.find((entrada) => entrada.productoId === item.id)
      if (promo) {
        if (isCartOpen) {
          setIsCartOpen(false)
          setVolverAlCarrito(true)
        }
        abrirPromo(promo)
        return false
      }
    }

    // Formato de heladeria: los sabores se preguntan ACA, que es cuando el
    // cliente lo diria en el mostrador ("un cuarto" -> "de que?").
    if (!configuration && item?.pideEleccion && saboresParaElegir.length) {
      // Los dos se abren como pantalla completa y se dibujan ANTES que el
      // carrito, asi que abiertos desde ahi quedaban tapados y parecia que el
      // boton no hacia nada. Se cierra el carrito y se vuelve al terminar.
      if (isCartOpen) {
        setIsCartOpen(false)
        setVolverAlCarrito(true)
      }

      // En gelato manda el armador de siempre: tiene el tope de sabores por
      // tamaño. Con el selector generico se podian elegir doce gustos para un
      // cuarto kilo.
      if (templateId === 'gelato') handleOpenGelatoBuilder('kilo', 3, item.id)
      else setSaborPicker({ item, elegidos: [] })
      return false
    }

    if (!configuration) {
      const optionGroups = getSelectableOptionGroups(
        getTemplateProductOptionGroups(templateId, item, allItems),
      )
      const hasRequiredOptions = optionGroups.some(
        (group) => group.required || Number(group.minSelect || 0) > 0,
      )

      if (hasRequiredOptions) {
        handleOpenDish(item)
        return false
      }
    }

    const maxQuantity = typeof item.maxQuantity === 'number' ? item.maxQuantity : null
    if (item.promoAgotada) { setOrderingNotice('AGOTADO. Se terminó el cupo disponible de esta promoción.'); return false }
    const currentQuantity = cart.reduce(
      (total, line) => total + (line.id === item.id ? Number(line.quantity || 0) : 0),
      0,
    )

    // El menu del dia fuera de su horario no esta "sin stock": se pide mas tarde.
    if (item.fueraDeHorario) {
      setOrderingNotice(`${item.name} es del menú del día: se pide ${item.fueraDeHorario}.`)
      return false
    }

    if (item.availableForOrder === false || (maxQuantity !== null && currentQuantity + quantity > maxQuantity)) {
      setOrderingNotice(
        item.maxPromoPorPedido && maxQuantity === item.maxPromoPorPedido
          ? `Esta promoción permite hasta ${item.maxPromoPorPedido} unidades por pedido.`
          : maxQuantity === 0
          ? `${item.name} esta sin stock.`
          : `Solo quedan ${maxQuantity} unidades disponibles de ${item.name}.`,
      )
      return false
    }

    const unitPrice = configuration?.unitPrice ?? item.unitPrice ?? toNumericPrice(item.price)
    const notes = configuration?.summary ?? ''
    const lineId = `${item.id}::${notes || 'default'}`

    cartFeedbackIdRef.current += 1

    setCartFeedback({
      id: `${lineId}-${cartFeedbackIdRef.current}`,
      name: item.name,
      quantity,
    })

    setCart((current) => {
      const existingIndex = current.findIndex((line) => line.lineId === lineId)

      if (existingIndex >= 0) {
        return current.map((line, index) =>
          index === existingIndex
            ? {
                ...line,
                quantity: line.quantity + quantity,
              }
            : line,
        )
      }

      return [
        ...current,
        {
          lineId,
          id: item.id,
          productId: item.productId || (item.isDailyMenu ? null : item.id),
          name: item.name,
          ofertaCapta: item.ofertaCapta || null,
          seleccionesCapta: configuration?.seleccionesCapta || {},
          price: formatPrice(unitPrice, currencySymbol),
          unitPrice,
          quantity,
          maxQuantity,
          availableForOrder: item.availableForOrder,
          notes,
          image: item.image,
          categoryLabel: item.categoryLabel ?? currentCategory?.label ?? '',
        },
      ]
    })

    return true
  }

  function handleAddPairing(product) {
    const wasAdded = handleAddItem(product)

    if (!wasAdded) {
      return
    }

    setPairingFeedbackId(product.id)
    window.setTimeout(() => {
      setPairingFeedbackId((current) => (current === product.id ? '' : current))
    }, 900)
  }

  function handleSetItemQuantity(lineId, quantity) {
    setCart((current) => {
      const elegida = current.find((p) => p.lineId === lineId)
      if (elegida && typeof elegida.maxQuantity === 'number') {
        const otras = current.filter((p) => p.lineId !== lineId && p.id === elegida.id).reduce((n, p) => n + Number(p.quantity || 0), 0)
        quantity = Math.min(quantity, Math.max(0, elegida.maxQuantity - otras))
      }
      if (quantity <= 0) {
        return current.filter((line) => line.lineId !== lineId)
      }

      return current.map((line) =>
        line.lineId === lineId
          ? {
              ...line,
              quantity:
                typeof line.maxQuantity === 'number'
                  ? Math.min(quantity, line.maxQuantity)
                  : quantity,
            }
          : line,
      )
    })
  }

  function handleOpenDish(item) {
    const nextDish = { ...item, categoryLabel: item.categoryLabel ?? currentCategory?.label }
    const groups = getTemplateProductOptionGroups(templateId, nextDish, allItems)
    setSelectedDish(nextDish)
    setDetailQuantity(1)
    setSelectedOptions(buildInitialSelections(getSelectableOptionGroups(groups)))
  }

  function handleSelectDetailOption(group, optionValue, cambio = 1) {
    const limit = getGroupSelectionLimit(group)

    setSelectedOptions((current) => {
      if (group.kind === 'cantidades') {
        return { ...current, [group.id]: cambiarCantidad(current[group.id], optionValue, cambio, group.cantidadObjetivo) }
      }
      if (isGroupMultiple(group)) {
        const currentValues = Array.isArray(current[group.id]) ? current[group.id] : []

        if (currentValues.includes(optionValue)) {
          return {
            ...current,
            [group.id]: currentValues.filter((entry) => entry !== optionValue),
          }
        }

        if (limit && currentValues.length >= limit) {
          return current
        }

        const nextValues = [...currentValues, optionValue]

        return {
          ...current,
          [group.id]: nextValues,
        }
      }

      return {
        ...current,
        ...Object.fromEntries(
          getSelectableOptionGroups(getTemplateProductOptionGroups(templateId, selectedDish, allItems))
            .filter((g) => g.kind === 'cantidades' && g.cantidadPorSeleccion?.grupo === group.id)
            .map((g) => [g.id, []]),
        ),
        [group.id]: current[group.id] === optionValue && !group.required ? '' : optionValue,
      }
    })
  }

  // Con una pantalla encima (carrito, checkout, ficha, armador...) la pagina de
  // atras NO se mueve: sin esto, a veces el gesto de scroll se iba al fondo (el
  // inicio del menu) y la pantalla de arriba no respondia.
  const hayPantallaEncima = Boolean(
    isCartOpen || isCheckoutOpen || selectedDish || gelatoBuilderOpen || saborPicker || isCommunityOpen || isLoyaltyOpen,
  )
  useEffect(() => {
    const raiz = document.documentElement
    raiz.classList.toggle('menu-pantalla-encima', hayPantallaEncima)
    return () => raiz.classList.remove('menu-pantalla-encima')
  }, [hayPantallaEncima])

  // Al pasar de un paso del armador al siguiente se vuelve al principio: la
  // pantalla conservaba el scroll del paso anterior (el de los gustos es muy
  // largo) y el siguiente arrancaba por el final.
  useEffect(() => {
    if (!gelatoBuilderOpen) return
    const alPrincipio = () => {
      let nodo = document.querySelector('.gelato-builder')
      while (nodo) {
        if (nodo.scrollTop > 0) nodo.scrollTop = 0
        nodo = nodo.parentElement
      }
      window.scrollTo(0, 0)
    }
    alPrincipio()
    // Despues del dibujado: el paso nuevo puede cambiar el alto del contenido.
    const cuadro = window.requestAnimationFrame(alPrincipio)
    return () => window.cancelAnimationFrame(cuadro)
  }, [gelatoStep, gelatoBuilderOpen])

  function handleOpenGelatoBuilder(formatId = 'kilo', initialStep = 1, sizeId = '') {
    if (orderingBlocked) {
      showOrderingClosedNotice()
      return
    }

    setGelatoAdicionales({})
    setGelatoFormat(formatId)
    setGelatoStep(initialStep)
    setGelatoPasoDeEntrada(initialStep)
    // Si ya eligio el tamaño en la pantalla anterior, se entra con ese.
    setGelatoSizeId(sizeId || gelatoSizeOptions[0]?.id || '')
    setGelatoFlavorFilter('Todos')
    setGelatoSelectedFlavors([])
    setGelatoBuilderOpen(true)
  }

  function handleToggleGelatoFlavor(flavorId) {
    setGelatoSelectedFlavors((current) => {
      if (current.includes(flavorId)) {
        return current.filter((entry) => entry !== flavorId)
      }

      if (current.length >= gelatoFlavorLimit) {
        return current
      }

      return [...current, flavorId]
    })
  }

  // Abre una promo: se preguntan los gustos POTE POR POTE. Un 4x3 en cuartos
  // son cuatro potes distintos, y la cocina necesita saber que lleva cada uno;
  // preguntando todo junto le llegarian ocho gustos sueltos sin saber como
  // repartirlos.
  function abrirPromo(promo) {
    if (orderingBlocked) {
      showOrderingClosedNotice()
      return
    }

    const producto = allItems.find((item) => item.id === promo.productoId)
    if (!producto) return

    setPromoEnCurso({ promo, producto, pote: 1, elegidosPorPote: [] })
    setGelatoFormat('kilo')
    setGelatoStep(3)
    setGelatoPasoDeEntrada(3)
    setGelatoFlavorFilter('Todos')
    setGelatoSelectedFlavors([])
    setGelatoBuilderOpen(true)
  }

  function handleAddGelatoOrder() {
    if (orderingBlocked) {
      showOrderingClosedNotice()
      return
    }

    if (!gelatoSelectedFlavors.length) {
      return
    }

    const selectedFlavorNames = gelatoFlavorOptions
      .filter((item) => gelatoSelectedFlavors.includes(item.id))
      .map((item) => item.name)

    // PROMO: cada vuelta cierra un pote. Recien con el ultimo se agrega UNA
    // linea al carrito, con el precio de la promo y el detalle de cada pote.
    if (promoEnCurso) {
      const elegidosPorPote = [...promoEnCurso.elegidosPorPote, selectedFlavorNames]
      if (elegidosPorPote.length < promoEnCurso.promo.potes) {
        setPromoEnCurso({ ...promoEnCurso, pote: promoEnCurso.pote + 1, elegidosPorPote })
        setGelatoSelectedFlavors([])
        setGelatoFlavorFilter('Todos')
        return
      }

      const detalle = elegidosPorPote.map((sabores, i) => `Pote ${i + 1}: ${sabores.join(', ')}`).join(' | ')
      handleAddItem({ ...promoEnCurso.producto, categoryLabel: 'Promos' }, 1, {
        // "SOLO EFECTIVO" viaja en la nota a proposito: el menu cobra con
        // tarjeta y la promo no, asi que quien atiende tiene que verlo en la
        // comanda y no enterarse cuando el cliente llega a pagar.
        summary: esSoloEfectivo(promoEnCurso.producto?.description) || esSoloEfectivo(promoEnCurso.producto?.name)
          ? `${detalle} | SOLO EFECTIVO`
          : detalle,
      })

      setPromoEnCurso(null)
      cerrarArmador()
      setGelatoStep(1)
      setGelatoSelectedFlavors([])
      return
    }

    if (!selectedGelatoSize) {
      return
    }

    // La salsa va ARRIBA del helado: no es un producto aparte, viaja en la nota
    // del mismo pedido ("... | Salsa: Chocolate").
    const salsaElegida = adicionalesHelado.find(
      (extra) => esSalsaDeHelado(extra) && Number(gelatoAdicionales[extra.id] || 0) > 0,
    )
    const resumenDelHelado =
      `Formato: ${gelatoFormat} | Sabores: ${selectedFlavorNames.join(', ')}` +
      (salsaElegida ? ` | Salsa: ${nombreCortoDeSalsa(salsaElegida.name)}` : '')

    handleAddItem(
      {
        ...selectedGelatoSize,
        categoryLabel: 'Helados',
      },
      1,
      {
        summary: resumenDelHelado,
      },
    )

    // Los extras elegidos entran como lineas aparte, justo despues del helado:
    // cada uno es un producto del panel (con su precio, su stock y su comanda).
    for (const extra of adicionalesHelado) {
      if (esSalsaDeHelado(extra)) continue
      const cantidad = Number(gelatoAdicionales[extra.id] || 0)
      // pideEleccion en falso: el catalogo marca todo lo que tiene precio como "pide
      // sabores" y abriria el armador en vez de sumar el extra.
      if (cantidad > 0) handleAddItem({ ...extra, pideEleccion: false, soloEleccion: false, categoryLabel: 'Adicionales' }, cantidad)
    }

    cerrarArmador()
    setGelatoStep(1)
    setGelatoSelectedFlavors([])
  }

  // Cierra el armador y, si se habia entrado desde el carrito, vuelve ahi.
  // Un solo lugar: se cierra desde el boton de volver, desde el fondo, desde
  // el "atras" del navegador y al agregar, y en los cuatro tiene que hacer lo
  // mismo.
  // Mismo criterio para el selector generico de las demas plantillas.
  function cerrarSelectorDeSabores() {
    setSaborPicker(null)
    if (volverAlCarrito) {
      setVolverAlCarrito(false)
      setIsCartOpen(true)
    }
  }

  function cerrarArmador() {
    setGelatoBuilderOpen(false)
    setGelatoAdicionales({})
    // Salir a mitad de una promo no deja medio pedido armado: se descarta.
    setPromoEnCurso(null)
    if (volverAlCarrito) {
      setVolverAlCarrito(false)
      setIsCartOpen(true)
    }
  }

  function esFavorito(item) {
    const id = item?.id
    return Boolean(id) && favoritos.includes(String(id))
  }

  function alternarFavorito(item) {
    const id = item?.id
    if (!id) return
    setFavoritos((actuales) => {
      const clave = String(id)
      const siguiente = actuales.includes(clave)
        ? actuales.filter((x) => x !== clave)
        : [...actuales, clave]
      guardarFavoritos(almacenDelNavegador(), accountId, siguiente)
      return siguiente
    })
  }

  function renderProductMedia(item) {
    if (!hasProductMedia(item)) {
      return null
    }

    const useForcedHostVideoPreview = shouldForceVideoPreviewForBurgerHost(
      accountId,
      templateId,
      categories,
    )

    if (shouldRenderPreviewVideo(item, presentation) || (item.video && useForcedHostVideoPreview)) {
      return (
        <video
          className="dish-thumb"
          src={getVideoFrameSrc(item.video)}
          preload="auto"
          autoPlay={shouldAutoplayVideoPreview(presentation) || useForcedHostVideoPreview}
          muted={presentation.preview?.mutedVideos ?? true}
          loop={shouldAutoplayVideoPreview(presentation) || useForcedHostVideoPreview}
          playsInline
        />
      )
    }

    return <img src={item.image} alt={item.name} className={`dish-thumb ${getImageAnimationClass(item)}`} />
  }

  function renderMiniCardMedia(item) {
    // Sin fotos de producto tampoco las miniaturas del carrito: si no, el menu
    // queda sin fotos salvo justo ahi.
    if (configHeladeria.sinFotos) return null

    if (item.video) {
      const useForcedHostVideoPreview = shouldForceVideoPreviewForBurgerHost(
        accountId,
        templateId,
        categories,
      )

      return (
        <video
          src={getVideoFrameSrc(item.video)}
          preload="auto"
          autoPlay={shouldAutoplayVideoPreview(presentation) || useForcedHostVideoPreview}
          muted={presentation.preview?.mutedVideos ?? true}
          loop={shouldAutoplayVideoPreview(presentation) || useForcedHostVideoPreview}
          playsInline
        />
      )
    }

    if (item.hasCustomImage) {
      return <img src={item.image} alt={item.name} className={getImageAnimationClass(item)} />
    }

    return null
  }

  function renderRewardMedia(reward) {
    if (reward.videoUrl) {
      return (
        <video
          src={getVideoFrameSrc(reward.videoUrl)}
          preload="auto"
          autoPlay
          muted
          loop
          playsInline
        />
      )
    }

    if (reward.imageUrl) {
      return <img src={reward.imageUrl} alt="" />
    }

    return (
      <span className="loyalty-reward-placeholder">
        <IconAward />
      </span>
    )
  }

  function renderLoyaltyCustomerProfile() {
    const profile = loyaltyData?.profile

    if (!profile) {
      return null
    }

    const summary = profile.summary ?? {}
    const orders = Array.isArray(profile.orders) ? profile.orders : []
    const transactions = Array.isArray(profile.transactions) ? profile.transactions : []
    const redemptions = Array.isArray(profile.redemptions) ? profile.redemptions : []
    const favoriteProduct = getFavoriteProductFromOrders(orders)

    return (
      <section className="loyalty-profile-panel">
        <div className="loyalty-profile-head">
          <div>
            <span>Perfil del cliente</span>
            <h3>{loyaltyData.customer?.name || 'Cliente Kika'}</h3>
          </div>
          <small>{loyaltyData.customer?.phone ? `+${loyaltyData.customer.phone}` : 'Sin celular asociado'}</small>
        </div>

        <div className="loyalty-profile-stats">
          <div>
            <span>Pedidos</span>
            <strong>{summary.totalOrders ?? orders.length}</strong>
          </div>
          <div>
            <span>Favorito</span>
            <strong className="loyalty-favorite-product">
              {favoriteProduct?.name ?? 'Sin pedidos'}
            </strong>
            {favoriteProduct ? <small>{favoriteProduct.quantity} unidades</small> : null}
          </div>
          <div>
            <span>Ganados</span>
            <strong>{summary.totalPointsEarned ?? 0}</strong>
          </div>
          <div>
            <span>Canjeados</span>
            <strong>{summary.totalPointsRedeemed ?? 0}</strong>
          </div>
        </div>

        <div className="loyalty-history-section">
          <div className="section-heading compact">
            <h2>Pedidos recientes</h2>
          </div>
          {orders.length ? (
            <div className="loyalty-history-list">
              {orders.map((order) => {
                const itemPreview = (order.items ?? [])
                  .slice(0, 2)
                  .map((item) => `${item.quantity}x ${item.name}`)
                  .join(' · ')

                return (
                  <article key={order.id} className="loyalty-history-card">
                    <div>
                      <strong>Pedido #{order.orderNumber ?? '-'}</strong>
                      <span>{itemPreview || 'Pedido cargado'}</span>
                    </div>
                    <div>
                      <em>{formatShortDate(order.createdAt)}</em>
                      <strong>{formatPrice(order.total ?? 0, currencySymbol)}</strong>
                    </div>
                  </article>
                )
              })}
            </div>
          ) : (
            <p className="loyalty-empty">Todavía no hay pedidos asociados a este perfil.</p>
          )}
        </div>

        {redemptions.length ? (
          <div className="loyalty-history-section">
            <div className="section-heading compact">
              <h2>Historial de canjes</h2>
            </div>
            <div className="loyalty-history-list">
              {redemptions.map((transaction) => (
                <article key={transaction.id} className="loyalty-history-card redemption">
                  <div>
                    <strong>{transaction.description || 'Canje realizado'}</strong>
                    <span>Saldo luego del canje: {transaction.balanceAfter} {pointsName}</span>
                  </div>
                  <div>
                    <em>{formatShortDate(transaction.createdAt)}</em>
                    <strong>{transaction.pointsDelta} {pointsName}</strong>
                  </div>
                </article>
              ))}
            </div>
          </div>
        ) : null}

        <div className="loyalty-history-section">
          <div className="section-heading compact">
            <h2>Movimientos de puntos</h2>
          </div>
          {transactions.length ? (
            <div className="loyalty-history-list">
              {transactions.map((transaction) => (
                <article key={transaction.id} className={`loyalty-history-card ${transaction.kind}`}>
                  <div>
                    <strong>{getLoyaltyTransactionLabel(transaction)}</strong>
                    <span>{transaction.description || `Saldo: ${transaction.balanceAfter} ${pointsName}`}</span>
                  </div>
                  <div>
                    <em>{formatShortDate(transaction.createdAt)}</em>
                    <strong>
                      {transaction.pointsDelta > 0 ? '+' : ''}{transaction.pointsDelta} {pointsName}
                    </strong>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="loyalty-empty">Todavía no hay movimientos de puntos.</p>
          )}
        </div>
      </section>
    )
  }

  function updateOrderForm(field, value) {
    setOrderForm((current) => ({
      ...current,
      ...(checkoutCapta && field === 'address' && value !== current.address ? { neighborhood: '' } : {}),
      [field]: value,
    }))

    if (field === 'phone') {
      setLoyaltyPhone(value)
    }

    if (field === 'address' || field === 'neighborhood' || field === 'deliveryType') {
      setDeliveryQuote(null)
      setDeliveryQuoteStatus('idle')
    }
  }

  function handleOlvidarDatos() {
    olvidarDatos(almacenDelNavegador())
    setDatosGuardados(null)
    setLoyaltyPhone('')
    setEntreCalles('')
    // Vaciar el formulario es la unica forma de que se vea que se borraron.
    setOrderForm((current) => ({
      ...current,
      name: '',
      phone: '',
      address: '',
      neighborhood: '',
    }))
  }

  async function handleConfirmarUbicacion(punto) {
    setMapaUbicacion(null)
    const ubicacion = {
      lat: punto.lat,
      lng: punto.lng,
      label: punto.label || punto.direccion || '',
      precision: punto.precision ?? null,
      fuente: punto.fuente === 'gps' ? 'gps' : 'mapa',
    }
    setUbicacionElegida(ubicacion)

    // Si todavia no escribio la direccion, se completa con la del mapa. La
    // puede corregir: piso, depto, "casa del fondo".
    const direccion = orderForm.address.trim() || String(punto.direccion || '').trim()
    if (direccion !== orderForm.address) {
      setOrderForm((current) => ({ ...current, address: direccion }))
    }

    if (!deliveryZonesEnabled) return
    setDeliveryQuoteStatus('checking')
    try {
      const quote = await requestDeliveryQuote({
        ...orderForm,
        address: direccion,
        city: deliveryCity,
        coordinates: ubicacion,
      })
      setDeliveryQuote(quote)
      setDeliveryQuoteStatus(quote?.allowed ? 'ready' : 'error')
    } catch (error) {
      setDeliveryQuote({
        enabled: true,
        allowed: false,
        fee: 0,
        message: error instanceof Error ? error.message : 'No pudimos calcular el envío.',
      })
      setDeliveryQuoteStatus('error')
    }
  }

  function handleQuitarUbicacion() {
    setUbicacionElegida(null)
    setDeliveryQuote(null)
    setDeliveryQuoteStatus('idle')
  }

  async function handleSelectDeliveryCandidate(candidate) {
    if (!candidate?.coordinates) return

    setDeliveryQuoteStatus('checking')
    try {
      const quote = await requestDeliveryQuote({
        ...orderForm,
        city: deliveryCity,
        coordinates: candidate.coordinates,
      })
      setDeliveryQuote(quote)
      setDeliveryQuoteStatus(quote?.allowed ? 'ready' : 'error')
    } catch (error) {
      setDeliveryQuote({
        enabled: true,
        allowed: false,
        fee: 0,
        message: error instanceof Error ? error.message : 'No pudimos calcular el envío.',
      })
      setDeliveryQuoteStatus('error')
    }
  }

  function handleAddRewardRedemption(reward) {
    if (tienePromoLanzamiento) {
      setLoyaltyMessage(MENSAJE_LANZAMIENTO_NO_ACUMULABLE)
      return
    }
    if (orderingBlocked) {
      setLoyaltyMessage(orderingClosedMessage)
      showOrderingClosedNotice()
      return
    }

    const availablePoints = loyaltyData?.balance ?? 0
    const pointsCost = Number(reward.pointsCost ?? 0)

    if (!reward.redeemable || (desdeLaVitrina ? pointsCost : redemptionPointsTotal + pointsCost) > availablePoints) {
      setLoyaltyMessage('Todavia no alcanzan los puntos para sumar este canje.')
      return
    }

    cartFeedbackIdRef.current += 1
    setCartFeedback({
      id: `reward-${reward.id}-${cartFeedbackIdRef.current}`,
      name: `Canje: ${reward.title}`,
      quantity: 1,
    })
    setLoyaltyMessage('Canje agregado al pedido.')

    if (desdeLaVitrina) {
      elegirCupon('')
      setUsarPuntosCapta(false)
    }

    setRewardRedemptions((current) => {
      if (desdeLaVitrina) current = []
      const existing = current.find((line) => line.rewardId === reward.id)
      const isDiscount = reward.rewardType === 'discount'

      if (existing) {
        if (isDiscount) {
          return current
        }

        return current.map((line) =>
          line.rewardId === reward.id
            ? {
                ...line,
                quantity: line.quantity + 1,
              }
            : line,
        )
      }

      return [
        ...current,
        {
          rewardId: reward.id,
          title: reward.title,
          rewardType: reward.rewardType,
          pointsCost,
          quantity: 1,
          imageUrl: reward.imageUrl,
          videoUrl: reward.videoUrl,
          discountType: reward.discountType,
          discountValue: reward.discountValue,
          discountMaxAmount: reward.discountMaxAmount,
        },
      ]
    })
  }

  function handleSetRewardQuantity(rewardId, quantity) {
    if (desdeLaVitrina && quantity > 1) {
      setLoyaltyMessage(MENSAJE_BENEFICIOS_NO_ACUMULABLES)
      return
    }
    const availablePoints = loyaltyData?.balance ?? 0

    setRewardRedemptions((current) => {
      if (quantity <= 0) {
        return current.filter((line) => line.rewardId !== rewardId)
      }

      const lineToUpdate = current.find((line) => line.rewardId === rewardId)

      if (!lineToUpdate) {
        return current
      }

      if (lineToUpdate.rewardType === 'discount' && quantity > 1) {
        return current
      }

      const otherPoints = current
        .filter((line) => line.rewardId !== rewardId)
        .reduce((total, line) => total + line.pointsCost * line.quantity, 0)

      if (otherPoints + lineToUpdate.pointsCost * quantity > availablePoints) {
        return current
      }

      return current.map((line) =>
        line.rewardId === rewardId
          ? {
              ...line,
              quantity,
            }
          : line,
      )
    })
  }

  function scrollToMenuTarget(selector, block = 'start') {
    window.requestAnimationFrame(() => {
      document.querySelector(selector)?.scrollIntoView({
        behavior: 'smooth',
        block,
      })
    })
  }

  function handleNavigateHome() {
    scrollToMenuTarget('[data-menu-hero]')
  }

  function handleNavigateMenu() {
    scrollToMenuTarget('[data-menu-categories]')
  }

  function handleNavigatePromos() {
    const promosCategory = findPromosCategory(categories)

    if (promosCategory?.id) {
      handleSelectCategory(promosCategory.id)
      scrollToMenuTarget('[data-menu-categories]', 'start')
      return
    }

    if (templateId === 'almendra') {
      scrollToMenuTarget('[data-menu-categories]', 'start')
      return
    }

    scrollToMenuTarget('[data-burger-promos]', 'center')
  }

  function handleSelectCategory(categoryId) {
    const safeCategoryId = String(categoryId ?? '')

    if (!safeCategoryId) {
      return
    }

    setSelectedCategory(safeCategoryId)

    if (templateId === 'kika' || templateId === 'almendra' || templateId === 'florian' || templateId === 'sabor-pampa') {
      setSearchQuery('')
      setIsSearchOpen(false)
    }
  }

  function handleOpenLoyalty() {
    setLoyaltyPhone((current) => current || orderForm.phone)
    setLoyaltyMessage('')
    setIsLoyaltyOpen(true)
  }

  function handleOpenCommunity() {
    setIsCommunityOpen(true)
    setCommunityMessage('')
    setCommunityStatus('idle')
    setCommunityForm((current) => ({
      ...current,
      phone: current.phone || orderForm.phone || loyaltyPhone,
    }))
  }

  function updateCommunityForm(field, value) {
    setCommunityForm((current) => ({
      ...current,
      [field]: field === 'phone' ? value.replace(/[^\d+\s()-]/g, '') : value,
    }))
  }

  async function handleJoinCommunity(event) {
    event.preventDefault()

    const name = communityForm.name.trim()
    const phone = communityForm.phone.trim()
    const birthDate = communityForm.birthDate.trim()
    const phoneDigits = phone.replace(/\D/g, '')

    if (!name || !birthDate || phoneDigits.length < 8) {
      setCommunityStatus('error')
      setCommunityMessage('Completa nombre, fecha de nacimiento y celular valido.')
      return
    }

    setCommunityStatus('loading')
    setCommunityMessage('')

    try {
      const response = await fetch(`/api/accounts/${accountId}/loyalty`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name,
          birthDate,
          phone,
        }),
      })
      const payload = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(payload?.message ?? 'No pudimos sumarte a la comunidad.')
      }

      setLoyaltyData(payload)
      setLoyaltyPhone(phone)
      setCommunityStatus('success')
      setCommunityMessage(`Listo ${name}, ya sos parte de la comunidad Kika.`)
    } catch (error) {
      setCommunityStatus('error')
      setCommunityMessage(error instanceof Error ? error.message : 'No pudimos sumarte a la comunidad.')
    }
  }

  async function handleCheckLoyalty(event) {
    event.preventDefault()

    const phone = loyaltyPhone.trim()

    if (!phone) {
      setLoyaltyStatus('error')
      setLoyaltyMessage('Ingresá tu número de celular para consultar tus puntos.')
      return
    }

    setLoyaltyStatus('loading')
    setLoyaltyMessage('')

    try {
      const response = await fetch(
        `/api/accounts/${accountId}/loyalty?phone=${encodeURIComponent(phone)}`,
        { cache: 'no-store' },
      )
      const payload = await response.json()

      if (!response.ok) {
        throw new Error(payload.message ?? 'No se pudieron consultar los puntos.')
      }

      setLoyaltyData(payload)
      setLoyaltyStatus('ready')
    } catch (error) {
      setLoyaltyData(null)
      setLoyaltyStatus('error')
      setLoyaltyMessage(
        error instanceof Error ? error.message : 'No se pudieron consultar los puntos.',
      )
    }
  }

  async function handleSubmitOrder(event) {
    event.preventDefault()
    if (demo) {
      if (hasOrderItems) {
        onDemoConfirmar({
          lineas: cartItems.map(({ name, quantity, unitPrice, notes }) => ({ name, quantity, unitPrice, notes })),
          envio: selectedDeliveryFee,
          total: orderTotal,
          retiro: orderForm.deliveryType === 'retiro',
          entreCalles: orderForm.deliveryType === 'delivery' ? entreCalles.trim() : '',
          fecha: Date.now(),
        })
      }
      return
    }
    if (cuponProbando) return

    if (orderingBlocked) {
      setCheckoutStatus('error')
      setCheckoutMessage(orderingClosedMessage)
      return
    }

    if (puedeProgramar && !turnoElegido) {
      setCheckoutStatus('error')
      setCheckoutMessage('El local está cerrado: elegí para cuándo querés el pedido.')
      return
    }

    if (!hasOrderItems) {
      setCheckoutMessage('Agrega productos o canjes antes de enviar el pedido.')
      return
    }

    if (cartCount === 0 && hasDiscountRedemptions) {
      setCheckoutStatus('error')
      setCheckoutMessage('Agrega productos al pedido para poder usar el descuento.')
      return
    }

    if (!isTableOrder && orderForm.deliveryType === 'delivery' && !orderForm.address.trim()) {
      setCheckoutStatus('error')
      setCheckoutMessage('Si elegís delivery, tenés que poner la dirección.')
      return
    }

    let confirmedDeliveryQuote = deliveryQuote

    if (!isTableOrder && orderForm.deliveryType === 'delivery' && deliveryZonesEnabled) {
      setCheckoutStatus('submitting')
      setCheckoutMessage('Calculando area de entrega...')

      if (deliveryQuote?.allowed === true && deliveryQuote?.coordinates) {
        confirmedDeliveryQuote = deliveryQuote
      } else {
        try {
          confirmedDeliveryQuote = await requestDeliveryQuote({
            ...orderForm,
            city: deliveryCity,
            coordinates: ubicacionElegida,
          })
          setDeliveryQuote(confirmedDeliveryQuote)
          setDeliveryQuoteStatus(confirmedDeliveryQuote?.allowed ? 'ready' : 'error')
        } catch (error) {
          setCheckoutStatus('error')
          setCheckoutMessage(error instanceof Error ? error.message : 'No pudimos calcular el envío.')
          return
        }
      }

      if (confirmedDeliveryQuote?.allowed !== true) {
        setCheckoutStatus('error')
        setCheckoutMessage(
          confirmedDeliveryQuote?.needsConfirmation
            ? 'Confirmá una dirección de la lista para calcular el envío.'
            : confirmedDeliveryQuote?.message || 'La dirección está fuera del área de entrega.',
        )
        return
      }
    }

    const rawPhone = (orderForm.phone || loyaltyPhone).trim()

    // Obligatorio en todos los menus, y completo: con la caracteristica. Antes
    // alcanzaban 8 numeros cualesquiera y quedaban pedidos a los que no se
    // podia llamar (shared/celular.js; el servidor aplica la misma regla).
    // En la MESA es opcional: el cliente esta en el local. Si lo deja, completo.
    if (!celularDelPedidoValido(rawPhone, isTableOrder)) {
      setCheckoutStatus('error')
      setCheckoutMessage(isTableOrder ? MENSAJE_CELULAR_DE_MESA : MENSAJE_CELULAR_INVALIDO)
      return
    }

    setCheckoutStatus('submitting')
    setCheckoutMessage('')

    const effectiveDeliveryType = isTableOrder ? 'mesa' : orderForm.deliveryType
    const referencia = checkoutCapta && effectiveDeliveryType === 'delivery' ? entreCalles.trim() : ''
    // "Tarjeta" es el mismo cobro de Mercado Pago, cobrado aca en vez de en la
    // app: para el pedido, el recargo y el reparto es "mercado_pago". Lo unico
    // que cambia es la pantalla que ve el cliente despues de enviarlo.
    const quiereTarjeta = !isTableOrder && pagoElegido === 'tarjeta'
    const effectivePaymentMethod = isTableOrder ? 'mesa' : quiereTarjeta ? 'mercado_pago' : pagoElegido
    const shouldRedirectToMercadoPago = effectivePaymentMethod === 'mercado_pago'
    const abrirSeguimiento = checkoutConSeguimiento && !isTableOrder
    // La pestaña se abre ANTES del fetch a proposito: abrirla despues, fuera
    // del clic, la bloquea el navegador. Pero si el local no tiene WhatsApp
    // cargado no hay adonde mandar al cliente, y lo unico que pasaba era que se
    // abria una pestaña en blanco y se cerraba sola cuando volvia el pedido.
    const puedeAbrirWhatsapp = menu?.tieneWhatsappDelLocal === true
    const whatsappWindow =
      // En la app no hay pestañas: una en blanco reemplazaria la pagina.
      abrirSeguimiento || isTableOrder || shouldRedirectToMercadoPago || !puedeAbrirWhatsapp || enLaApp()
        ? null
        : window.open('', '_blank')

    const payload = {
      customer: {
        name: orderForm.name.trim(),
        phone: rawPhone,
        address: isTableOrder ? '' : orderForm.address.trim(),
        neighborhood: isTableOrder ? '' : orderForm.neighborhood.trim(),
        city: isTableOrder ? '' : deliveryCity,
      },
      deliveryType: effectiveDeliveryType,
      paymentMethod: effectivePaymentMethod,
      // Despues de pagar en Mercado Pago el cliente vuelve a ESTA pagina (el
      // servidor le agrega el pedido). Antes volvia al panel del local.
      returnUrl: shouldRedirectToMercadoPago ? `${window.location.origin}${window.location.pathname}` : undefined,
      notes: isTableOrder ? '' : [
        referencia ? `Entre calles: ${referencia}` : '',
        orderForm.notes.trim(),
      ].filter(Boolean).join('\n'),
      deliveryQuote: confirmedDeliveryQuote,
      // La puerta marcada en el mapa, aunque el local no use zonas de envio:
      // el pedido la guarda y el repartidor va directo.
      ubicacion: !isTableOrder && effectiveDeliveryType === 'delivery' ? ubicacionElegida : null,
      mesa_id: mesaId,
      items: cartItems.map((item) => ({
        productId: item.productId || null,
        name: item.name,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        notes: item.notes || '',
        ofertaCapta: item.ofertaCapta || null,
        seleccionesCapta: item.seleccionesCapta || {},
      })),
      redemptions: rewardRedemptions.map((item) => ({
        rewardId: item.rewardId,
        quantity: item.quantity,
      })),
      // Vino desde la app de Capta Delivery: de esto dependen los puntos.
      desdeVitrina: desdeLaVitrina,
      // De que visita (y canal) sale este pedido: embudo de conversion.
      atribucion: demo ? undefined : atribucionDelPedido(accountId, { desdeVitrina: desdeLaVitrina, mesa: isTableOrder }),
      abrirSeguimiento,
      // Pedido para mas tarde (local cerrado). El servidor lo valida.
      programadoPara: puedeProgramar ? turnoElegido : undefined,
      // Lo que quiere usar de sus puntos, en pesos. El servidor lo vuelve a
      // validar contra su saldo real.
      puntosCapta: descuentoCapta,
      // El cupon de Capta (el servidor lo vuelve a validar y calcula el descuento).
      cuponCapta: cuponAplicado && cuponAplicado.tipo !== 'codigo_local' ? cuponAplicado.codigo : undefined,
      // El codigo de descuento de una campaña del local (uno por cliente, un solo uso).
      codigoDescuento: cuponAplicado?.tipo === 'codigo_local' ? cuponAplicado.codigo : undefined,
      // La sesion verificada: sin ella el servidor no deja usar los puntos ni
      // los cupones que piden cuenta.
      sesionCapta: descuentoCapta > 0 || cuponAplicado ? sesionCapta?.token : undefined,
    }

    try {
      validarBeneficiosDelPedido(payload)
      const response = await fetch(`/api/accounts/${accountId}/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      })
      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.message ?? 'No se pudo enviar el pedido.')
      }

      if (abrirSeguimiento) {
        guardarSeguimientoPedido(result.trackingToken, {
          id: result.id, numero: result.orderNumber, local: menu?.accountName || '', slug: accountId,
          total: result.total, fecha: new Date().toISOString(), terminado: false,
          estado: result.status === 'pendiente_pago' ? 'Esperando el pago' : result.status === 'por_aceptar' ? 'Por confirmar' : 'Pedido recibido',
          seguimiento: `https://seguimiento.capta.ar/seguimiento/${result.trackingToken}`,
        })
      }
      // En la app de las tiendas: los avisos de este pedido llegan a este celular.
      avisarDelPedido(result.id, result.trackingToken)

      if (shouldRedirectToMercadoPago && !result.paymentLink && (!abrirSeguimiento || result.status === 'pendiente_pago')) {
        throw new Error(
          result.paymentWarning ||
            'El pedido se cargo, pero no pudimos abrir Mercado Pago. El local va a coordinar el pago.',
        )
      }

      // Que se llevo y como: el pedido que devuelve el servidor no lo trae, y
      // en una heladeria es justo lo que el cliente quiere revisar —los gustos
      // que eligio pote por pote—. Se copia ANTES de vaciar el carrito.
      const pedidoParaConfirmar = {
        ...result,
        lineas: cart.map((line) => ({
          nombre: line.name,
          cantidad: line.quantity,
          // "Formato: kilo" es como se llama el armador adentro del codigo y
          // va en la comanda; al cliente no le dice nada, y menos en un cuarto
          // kilo. Se muestra lo que eligio, no como lo llamamos nosotros.
          detalle: String(line.notes || '').replace(/^Formato:[^|]*\|\s*/i, ''),
        })),
        entrega: isTableOrder ? 'mesa' : orderForm.deliveryType,
        // Como eligio pagar. La confirmacion lo necesita para mostrarle los
        // datos de la transferencia: al cerrar el carrito ya no los tiene.
        pago: effectivePaymentMethod,
        programado: result.programado || null,
      }
      setLastOrder(pedidoParaConfirmar)
      // Pixel de Meta (solo corre en capta.ar): el pedido es la conversion que mas importa.
      if (!demo && !isTableOrder) {
        eventoMeta('Purchase', { value: Number(result?.total) || 0, currency: 'ARS', content_name: accountId }, `pedido-${result?.id || result?.orderNumber || ''}`)
      }
      setProgramadoPara('')
      // Para "Volver a pedir" desde la vitrina de Capta: queda en este telefono.
      if (!isTableOrder) {
        guardarUltimoPedido(almacenDelNavegador(), {
          slug: accountId,
          nombre: menu?.accountName || '',
          lineas: cart.map((line) => {
            const item = allItems.find((i) => String(i.id) === String(line.id))
            return {
              id: line.id,
              nombre: line.name,
              cantidad: line.quantity,
              unitPrice: line.unitPrice,
              base: item ? (item.unitPrice ?? toNumericPrice(item.price)) : line.unitPrice,
              notes: line.notes || '',
            }
          }),
        })
      }
      // Con Mercado Pago el cliente se va del menu a pagar, y al volver la pagina
      // arranca de cero. Se guarda para mostrarle la confirmacion completa
      // (total, gustos, puntos) cuando el pago se acredita.
      if (shouldRedirectToMercadoPago) {
        if (abrirSeguimiento && result.paymentLink) guardarSeguimientoDePago(result.id, result.trackingToken)
        try {
          window.sessionStorage.setItem('capta:pedido-en-pago', JSON.stringify(pedidoParaConfirmar))
        } catch {
          // sin almacenamiento: al volver se confirma igual, con menos detalle
        }
      }

      // El pedido salio: recien ahora los datos valen la pena guardarse.
      setDatosGuardados(
        guardarDatos(
          almacenDelNavegador(),
          { ...orderForm, phone: rawPhone },
          {
            esMesa: isTableOrder,
            ciudad: deliveryCity,
            coordenadas: ubicacionElegida || confirmedDeliveryQuote?.coordinates,
          },
        ),
      )

      setCheckoutStatus('success')
      setCheckoutMessage(`Pedido enviado. Numero #${result.orderNumber}`)
      if (cuponAplicado) elegirCupon('')
      setEntreCalles('')
      setCart([])
      setRewardRedemptions([])
      // Tarjeta: se cobra en el menu. Si no vino la public key (el local perdio
      // la cuenta vinculada), va al link de Mercado Pago como siempre.
      const vaAPagarConTarjeta = Boolean(quiereTarjeta && result.paymentPublicKey)
      // Con Mercado Pago el pedido todavia NO esta confirmado: espera el pago.
      // Si no se pudo generar el link, el servidor ya lo dejo entrar como siempre.
      const quedaEsperandoPago = shouldRedirectToMercadoPago && result.status === 'pendiente_pago'
      if (vaAPagarConTarjeta) {
        // El link de Mercado Pago sigue vivo por si la tarjeta no entra: nunca
        // se deja al cliente sin forma de pagar.
        setPagoConTarjeta({
          publicKey: result.paymentPublicKey,
          orderId: result.id || null,
          orderNumber: result.orderNumber ?? null,
          total: Number(result.total) || orderTotal,
          email: result.customer?.email || '',
          link: result.paymentLink || '',
        })
      } else if (shouldRedirectToMercadoPago && result.paymentLink) {
        // Queda a la vista un boton para pagar ANTES de intentar ir solo. En
        // Android la redireccion automatica (llega despues del fetch, sin el
        // toque del cliente) muchas veces no abre la app de Mercado Pago: la
        // pagina se quedaba en el menu con el carrito vacio y el pedido
        // esperando un pago que el cliente no tenia como hacer. Un toque en el
        // boton si abre la app.
        setEsperandoPago({
          orderId: result.id || null,
          orderNumber: result.orderNumber ?? null,
          link: result.paymentLink,
          recienHecho: true,
        })
        // Al cerrar el checkout, la guardia del historial hace "atras" y eso CANCELA una navegacion en curso:
        // nos vamos de la pagina, asi que la guardia ya no tiene que consumirse.
        overlayGuardRef.current = false
        window.location.assign(result.paymentLink)
      } else if (!abrirSeguimiento && !isTableOrder) {
        openWhatsappOrderChat(result.customerWhatsapp?.url, whatsappWindow)
      }
      setLoyaltyData((current) =>
        current
          ? {
              ...current,
              balance: result.loyalty?.balance ?? current.balance,
              rewards: current.rewards?.map((reward) => ({
                ...reward,
                redeemable:
                  current.settings?.allowRedemption &&
                  (result.loyalty?.balance ?? current.balance) >= reward.pointsCost,
              })),
            }
          : current,
      )
      setIsCheckoutOpen(false)
      setSelectedDish(null)
      // Con la tarjeta esperando, la confirmacion todavia no: decirle "listo"
      // a alguien que no pago es mentirle, y ademas quedaba montada DETRAS del
      // formulario, lista para aparecer si lo cerraba.
      // Con Mercado Pago (tarjeta o link) la confirmacion recien va con el pago
      // aprobado.
      if (!vaAPagarConTarjeta && !quedaEsperandoPago) {
        if (abrirSeguimiento) {
          // Sin esto, el "atras" de la guardia del historial (al cerrar el checkout) cancelaba la ida al
          // seguimiento: el cliente quedaba en el menu con el carrito vacio y sin saber si se hizo el pedido.
          overlayGuardRef.current = false
          abrirSeguimientoDelPedido(result)
        } else setShowConfirmation(true)
      }
    } catch (error) {
      if (whatsappWindow && !whatsappWindow.closed) {
        whatsappWindow.close()
      }

      setCheckoutStatus('error')
      setCheckoutMessage(error instanceof Error ? error.message : 'No se pudo enviar el pedido.')
    }
  }

  const detailOptionGroups = selectedDish
    ? getTemplateProductOptionGroups(templateId, selectedDish, allItems)
    : []
  const detailIncludedGroups = getIncludedOptionGroups(detailOptionGroups)
  const detailSelectableGroups = gruposConCantidades(getSelectableOptionGroups(detailOptionGroups), selectedOptions)
  const detailExtraTotal = selectedDish
    ? calculateSelectionsExtraTotal(detailSelectableGroups, selectedOptions)
    : 0
  const detailSelectionsValid = selectedDish
    ? areSelectionsValid(detailSelectableGroups, selectedOptions)
    : true
  // Lo que dice el boton cuando no se puede agregar: el menu del dia fuera de
  // su horario no esta agotado, se pide mas tarde (shared/horarioMenuDelDia.js).
  const detailBlockedLabel = selectedDish?.promoAgotada ? 'AGOTADO' : selectedDish?.fueraDeHorario ? `Se pide ${selectedDish.fueraDeHorario}` : 'Sin stock'
  const detailStockBlocked = Boolean(
    selectedDish &&
      (selectedDish.availableForOrder === false ||
        (typeof selectedDish.maxQuantity === 'number' && detailQuantity > selectedDish.maxQuantity)),
  )
  const isHostDetail = templateId === 'host' && Boolean(selectedDish)
  const isKikaDetail = templateId === 'kika' && Boolean(selectedDish)
  // El planificador semanal gana sobre el template: si el producto tiene un
  // grupo de opciones por dia, elegir la semana es la experiencia principal.
  const detailWeeklyPlanDays = selectedDish ? getWeeklyPlanDays(detailSelectableGroups) : []
  const isWeeklyPlanDetail = detailWeeklyPlanDays.length >= 2
  const weeklyPlanMissingDays = detailWeeklyPlanDays.filter(
    (entry) => entry.group.required && !getDaySelectedValues(entry.group, selectedOptions).length,
  )
  // Si el pack no tiene ningun dia obligatorio, igual hay que elegir al menos
  // una vianda: sin esto se podia mandar a la cocina un pack vacio de $0.
  const weeklyPlanIsEmpty =
    isWeeklyPlanDetail &&
    detailWeeklyPlanDays.every(
      (entry) => !getDaySelectedValues(entry.group, selectedOptions).length,
    )
  const showSaborPampaDetailBulkActions =
    templateId === 'sabor-pampa' && shouldShowSaborPampaBulkActions(selectedDish)
  const detailHasHeroMedia = hasProductMedia(selectedDish)
  const socialLinks = getMenuSocialLinks(presentation)
  // La confirmacion de la plantilla pizzeria venia con "LA BUONA" y los cremas
  // de la pizzeria para la que se dibujo. El local que tiene marca propia no
  // puede cerrar su compra con la marca de otro: si la tiene, manda la suya.
  // El logo va en version clara porque el bloque de arriba se pinta con el
  // color del local.
  const marcaConfirmacionNombre = presentation.branding?.esPropio
    ? String(presentation.branding?.wordmark || '').trim()
    : ''
  const marcaConfirmacionLogo =
    presentation.branding?.logoBanda || presentation.branding?.logo || ''
  const marcaConfirmacionPropia = Boolean(marcaConfirmacionNombre || marcaConfirmacionLogo)

  const appClassName = [
    'menu-app',
    `account-${slugify(accountId)}`,
    `template-${templateId}`,
    vistaCapta && templateId !== 'capta' ? 'template-capta' : '',
    `layout-${presentation.layout}`,
    `cards-${presentation.cards?.style ?? 'editorial-list'}`,
    `theme-${presentation.theme.id}`,
    // Sin fotos de producto las tarjetas cambian de forma: la del envase deja
    // de reservar la columna de la foto y la del gusto deja de ser alta.
    configHeladeria.sinFotos ? 'sin-fotos' : '',
    configHeladeria.sinFotosTamanos && !configHeladeria.sinFotos ? 'sin-fotos-tamanos' : '',
    // Algunas plantillas se dibujaron oscuras y tienen los negros y el acento
    // escritos en el CSS, fuera del alcance de los colores del local. Este
    // flag prende la version clara de esa plantilla.
    presentation.theme?.temaClaro ? 'tema-claro' : '',
    // Kiosco / almacen: se entra a comprar, no a mirar. Sin cabecera grande, las
    // categorias solo con su nombre y a la vista, y nada de "destacados".
    presentation.theme?.modoKiosco ? 'menu-modo-kiosco' : '',
    // Tarjetas de producto de la plantilla de hamburgueserias sobre otra plantilla.
    presentation.theme?.tarjetasBurger ? 'menu-tarjetas-burger' : '',
    // La cabecera es un video y no una imagen. Cambia como se apoya el panel
    // de contenido encima: una foto puede traer su union dibujada, un video no.
    presentation.hero?.video ? 'hero-video' : '',
    // Las cabeceras dibujadas terminan en una forma que apoya contra la barra
    // de categorias. Una foto no: necesita aire abajo para no quedar pegada.
    // "Propia" es la que subio el local (una URL). El preset es un archivo del
    // proyecto ('/pizzeria/header.png') y NO cuenta: con solo mirar si hay
    // imagen, La Esquina entraba en esta rama y se le despegaba la barra.
    presentation.hero?.image && !String(presentation.hero.image).startsWith('/')
      ? 'con-portada'
      : '',
  ]
    .filter(Boolean)
    .join(' ')

  function renderIncludedProductsBlock() {
    if (!detailIncludedGroups.length) {
      return null
    }

    return detailIncludedGroups.map((group) => (
      <div key={group.id} className="option-group included-option-group">
        <h3>{group.title || 'Incluye'}</h3>
        <p>Incluido en esta promo</p>
        <div className="option-grid">
          {group.options.map((rawOption) => {
            const option = normalizeOptionEntry(rawOption)
            const optionMedia = renderDetailOptionMedia(option, presentation)

            return (
              <div
                key={option.value}
                className={`option-card selected ${optionMedia ? 'has-media' : ''}`}
              >
                {optionMedia ? optionMedia : null}
                <span className="option-label">{option.label}</span>
                <small className="option-price">
                  {option.quantity > 1 ? `${option.quantity} unidades` : 'Incluido'}
                </small>
              </div>
            )
          })}
        </div>
      </div>
    ))
  }

  if (status === 'loading') {
    return <MenuLoadingScreen accountId={accountId} />
  }

  // El color del local para la pantalla de la mesa (el del tema del menu).
  const coloresDeLaMesa = coloresDeMesa(presentation?.theme?.primary)
  // Pedido hecho desde el QR de una mesa (Kika y Almendra tienen su propia confirmacion).
  const pedidoEnLaMesa = isTableOrder && templateId !== 'kika' && templateId !== 'almendra'
  const mesaDelPedido = llamadaDeMesa.mesaNombre || nombreDeMesa(mesaId)
  const aLaMesa = mesaDelPedido ? (/^mesa(\s|\d|$)/i.test(mesaDelPedido) ? `la ${mesaDelPedido}` : mesaDelPedido) : 'tu mesa'

  if (experienciaDeMesa) {
    if (qrLandingView === 'landing') {
      return (
        <QRLanding
          accountId={accountId}
          mesaId={mesaId}
          restaurantName={menu.accountName}
          logoUrl={presentation?.branding?.logo}
          welcomeText={menu.table_welcome_text}
          qrBackgroundUrl={menu.qr_background_url}
          reviewGoogleUrl={menu.review_google_url}
          opciones={opcionesDeMesa}
          colores={coloresDeLaMesa}
          llamada={llamadaDeMesa}
          onVerMenu={() => setQrLandingView('menu')}
          onPagarCuenta={() => setQrLandingView('bill')}
          onDejarCalificacion={() => setQrLandingView('feedback')}
        />
      )
    }

    // Lo que el local oculto no se abre, aunque quede una pantalla a medio camino.
    if (qrLandingView === 'bill' && opcionesDeMesa.pagar) {
      return (
        <QRBill
          accountId={accountId}
          mesaId={mesaId}
          restaurantName={menu.accountName}
          logoUrl={presentation?.branding?.logo}
          primaryColor={presentation?.branding?.primaryColor}
          conPropina={opcionesDeMesa.propina}
          onBack={() => setQrLandingView('landing')}
          onFeedback={() => setQrLandingView(opcionesDeMesa.resena ? 'feedback' : 'landing')}
        />
      )
    }

    if (qrLandingView === 'feedback' && opcionesDeMesa.resena) {
      return (
        <QRFeedback
          accountId={accountId}
          mesaId={mesaId}
          restaurantName={menu.accountName}
          primaryColor={presentation?.branding?.primaryColor}
          onClose={() => setQrLandingView('landing')}
        />
      )
    }
  }

  if (status === 'no-encontrado') return <PaginaNoEncontrada />

  return (
    <>
      {/* En la mesa: el mozo a un toque mientras se mira la carta, y la vuelta al inicio de la mesa. */}
      {experienciaDeMesa && !anyOverlayOpen ? (
        <MozoFlotante
          accountId={accountId}
          mesaId={mesaId}
          opciones={opcionesDeMesa}
          mesa={llamadaDeMesa.mesaNombre || nombreDeMesa(mesaId) || 'Tu mesa'}
          colores={coloresDeLaMesa}
          llamada={llamadaDeMesa}
          onIrAlInicio={() => setQrLandingView('landing')}
        />
      ) : null}
      <div className="app-shell">
        <div className={`phone-surface ${appClassName}${vistaCapta && hasOrderItems ? ' cu-con-carrito' : ''}`} style={getPresentationStyles(presentation, accountId)}>
          {vistaCapta ? (
            <CaptaCabecera
              nombre={fichaCapta?.nombre || menu?.accountName || presentacionDelLocal.branding?.wordmark || ''}
              logo={fichaCapta?.logo || presentacionDelLocal.branding?.logo || presentacionDelLocal.branding?.logoBanda || ''}
              portada={
                (presentacionDelLocal.hero?.aspectRatio ? presentacionDelLocal.hero.image : '')
                || fichaCapta?.portada
                || (presentacionDelLocal.hero?.image && !/\/dishes\/|\/todo-empanadas\/compartir\.png/i.test(presentacionDelLocal.hero.image)
                  ? presentacionDelLocal.hero.image
                  : '')
              }
              proporcionPortada={presentacionDelLocal.hero?.aspectRatio}
              ficha={demo?.local || fichaCapta}
              conVolver={desdeCapta}
              volverHref={demo ? '/demo' : '/pedi'}
              abierto={!orderingBlocked && !cerradoAhora}
              estadoTexto={
                orderingBlocked || cerradoAhora
                  ? (orderingStatus.titulo || orderingStatus.nextOpenText || 'Cerrado ahora')
                  : (orderingStatus.scheduleText ? `Abierto · ${orderingStatus.scheduleText}` : 'Abierto')
              }
              // Sin "Envío desde $X" (pedido del usuario 13/12): el envío se ve al poner la dirección.
              envioTexto={menu?.envioGratis ? 'Envío gratis' : Number(menu?.envioGratisDesde) > 0 ? `Envío gratis desde ${formatPrice(Number(menu.envioGratisDesde), currencySymbol)}` : ''}
              orderCount={orderCount}
              urlCompartir={!demo && fichaCapta ? enlaceMenuCapta(accountId) : ''}
              onOpenSocial={demo ? undefined : () => setIsSocialMenuOpen(true)}
              onOpenCart={() => setIsCartOpen(true)}
            />
          ) : (
          <header className={`hero hero-${templateId}`} data-menu-hero>
            <div className="hero-topbar">
              <button
                type="button"
                className="icon-button"
                aria-label="Abrir redes del negocio"
                onClick={() => setIsSocialMenuOpen(true)}
              >
                <IconMenu />
              </button>

              {presentation.theme?.modoKiosco ? (
                <strong className="kiosco-nombre">{presentation.branding?.wordmark ?? menu?.accountName}</strong>
              ) : null}

              {!isHostLikeAccount(accountId, templateId) && templateId !== 'kika' && templateId !== 'florian' ? (
                <button
                  type="button"
                  className="cart-button"
                  aria-label="Ver pedido"
                  onClick={() => setIsCartOpen(true)}
                >
                  <IconCart />
                  {orderCount > 0 || templateId === 'almendra' || templateId === 'gelato' ? (
                    <span className="cart-badge">{orderCount}</span>
                  ) : null}
                </button>
              ) : (
                <span className="hero-topbar-spacer" aria-hidden="true" />
              )}
            </div>

            {/* Estos templates dibujan su propia marca dentro de la portada,
                asi que el lockup generico sobraria. Con la portada oculta no
                hay tal marca: vuelve el lockup, porque si no el menu abre sin
                decir de quien es. */}
            {(!TEMPLATES_CON_MARCA_EN_PORTADA.includes(templateId) ||
            presentation.theme?.ocultarPortada) && !presentation.theme?.modoKiosco ? (
              // El logo del local manda sobre el nombre escrito: si lo subio,
              // esa es su marca dibujada, y la hojita generica no la
              // representa. Sin logo queda el lockup de siempre.
              presentation.branding?.logo ? (
                <div className="brand hero-brand hero-brand-logo">
                  <img
                    src={presentation.branding.logo}
                    alt={presentation.branding?.wordmark ?? menu?.accountName ?? 'Logo del local'}
                  />
                </div>
              ) : (
                <div className="brand hero-brand">
                  <span className="brand-mark">
                    <IconLeafMark />
                  </span>
                  <span className="brand-name">{presentation.branding?.wordmark ?? menu?.accountName}</span>
                  <span className="brand-subtitle">
                    {presentation.branding?.subtitle ?? 'DIGITAL MENU'}
                  </span>
                </div>
              )
            ) : null}

            {/* Un local que no tiene fotos ni quiere titular no gana nada con
                la portada: son dos pantallas de scroll antes del primer
                producto. Con ocultarPortada el menu abre en la carta. */}
            {presentation.theme?.ocultarPortada ? null : (
              <TemplateHero
                templateId={templateId}
                presentation={presentation}
                textos={textosRubro}
                heroDish={heroDish}
                onPrimaryAction={handleNavigateMenu}
                onCommunityAction={handleOpenCommunity}
              />
            )}
          </header>
          )}

          <main className="content-panel">
            {status === 'ready' && premioCenaBabson ? <BabsonPremioBanner premio={premioCenaBabson} onVerPuntos={handleOpenLoyalty} /> : null}
            {status === 'error' ? (
              <section className="state-panel">
                <p>{errorMessage}</p>
                <span>Revisa la cuenta o intenta nuevamente.</span>
              </section>
            ) : null}

            {/* Aviso del local con el menu abierto (menu.aviso): no bloquea nada, solo avisa. */}
            {status === 'ready' && menu?.aviso && !orderingBlocked ? (
              <section className="closed-order-banner closed-order-banner-aviso" role="status" aria-live="polite">
                <div>
                  <strong>Aviso</strong>
                  <p>{menu.aviso}</p>
                </div>
              </section>
            ) : null}

            {status === 'ready' && (orderingBlocked || puedeProgramar) && (!vistaCapta || orderingStatus.paused) ? (
              <section className="closed-order-banner" role="status" aria-live="polite">
                {orderingStatus.paused ? (
                  <div>
                    <strong>{orderingStatus.titulo || 'Pedidos pausados'}</strong>
                    <p>{orderingStatus.message}</p>
                  </div>
                ) : (
                  <strong>{orderingStatus.nextOpenText || 'Cerrado ahora'}</strong>
                )}
              </section>
            ) : null}

            {status === 'ready' ? (
              <>
                {/* La plantilla de pizzeria no tiene barra inferior: sin este boton el
                    cliente no tenia por donde entrar a sus puntos. */}
                {templateId === 'pizzeria' && loyaltySettings?.enabled && !premioCenaBabson ? (
                  <button type="button" className="pizzeria-puntos-boton" onClick={handleOpenLoyalty}>
                    <span className="pizzeria-puntos-icono"><IconAward /></span>
                    <span className="pizzeria-puntos-texto">
                      <strong>Mis {pointsName}</strong>
                      <small>Canjeá premios con tus compras</small>
                    </span>
                    <span className="pizzeria-puntos-flecha" aria-hidden="true">›</span>
                  </button>
                ) : null}
                {templateId === 'pizzeria' ||
                templateId === 'burger' ||
                templateId === 'host' ||
                templateId === 'kika' ||
                templateId === 'almendra' ||
                templateId === 'florian' ||
                templateId === 'sabor-pampa' ? (
                  <div data-menu-categories>
                    <TemplateCategorySelector
                      accountId={accountId}
                      templateId={templateId}
                      categories={categories}
                      currentCategory={currentCategory}
                      onSelectCategory={handleSelectCategory}
                      searchQuery={searchQuery}
                      onSearchQueryChange={setSearchQuery}
                      isSearchOpen={isSearchOpen}
                      onOpenSearch={() => setIsSearchOpen(true)}
                      onCloseSearch={() => setIsSearchOpen(false)}
                      modoKiosco={Boolean(presentation.theme?.modoKiosco)}
                    />
                  </div>
                ) : null}

                {templateId !== 'gelato' &&
                templateId !== 'pizzeria' &&
                templateId !== 'burger' &&
                templateId !== 'blue-burger' &&
                templateId !== 'host' &&
                templateId !== 'kika' &&
                templateId !== 'almendra' &&
                templateId !== 'florian' &&
                templateId !== 'sabor-pampa' &&
                !vistaCapta ? (
                  <section className="section-block" data-section="categories">
                    <div className="section-heading">
                      <h2>Categorias</h2>
                      <button type="button">Ver todas</button>
                    </div>

                    <TemplateCategorySelector
                      templateId={templateId}
                      categories={categories}
                      currentCategory={currentCategory}
                      onSelectCategory={handleSelectCategory}
                    />
                  </section>
                ) : null}

                {presentation.theme?.avisoMenu ? (
                  <p className="menu-aviso" role="note">
                    {presentation.theme.avisoMenu}
                  </p>
                ) : null}

                {vistaCapta || carruselesCatalogo ? (
                  <CaptaCarta
                    carruseles={carruselesCatalogo}
                    fotosPrimero={menu?.categoriaCatalogo === 'super'}
                    categories={
                      templateId === 'gelato'
                        ? (configHeladeria.carta
                            ? categories.filter(
                                (c) =>
                                  c?.items?.length &&
                                  !c.soloEleccion &&
                                  !slugify(c.label).includes('formato-tamano') &&
                                  !c.items.some((i) => i.pideEleccion),
                              )
                            : [])
                        : categories
                    }
                    bloqueSuperior={
                      templateId === 'gelato' ? (
                        <CaptaHeladeria
                          gelatoFormats={gelatoFormats}
                          gelatoSizeOptions={gelatoSizeOptions}
                          configHeladeria={configHeladeria}
                          onOpenGelatoBuilder={handleOpenGelatoBuilder}
                          onAbrirPromo={abrirPromo}
                        />
                      ) : null
                    }
                    searchValue={searchQuery}
                    searchQuery={deferredSearchQuery}
                    isSearchActive={isSearchActive}
                    onSearchQueryChange={setSearchQuery}
                    resultados={visibleCategoryItems}
                    onOpenDish={handleOpenDish}
                    onAddItem={handleAddItem}
                    renderProductMedia={renderProductMedia}
                  />
                ) : (
                <TemplateMenuCollection
                  accountId={accountId}
                  templateId={templateId}
                  categories={categories}
                  currentCategory={currentCategory}
                  categoryItems={visibleCategoryItems}
                  presentation={presentation}
                  renderProductMedia={renderProductMedia}
                  onOpenDish={handleOpenDish}
                  onAddItem={handleAddItem}
                  onSelectCategory={handleSelectCategory}
                  onOpenCart={() => setIsCartOpen(true)}
                  onOpenLoyalty={handleOpenLoyalty}
                  onOpenCommunity={handleOpenCommunity}
                  onOpenSocialMenu={() => setIsSocialMenuOpen(true)}
                  onNavigateHome={handleNavigateHome}
                  onNavigatePromos={handleNavigatePromos}
                  gelatoFormats={gelatoFormats}
                  gelatoSizeOptions={gelatoSizeOptions}
                configHeladeria={configHeladeria}
                onAbrirPromo={abrirPromo}
                  onOpenGelatoBuilder={handleOpenGelatoBuilder}
                  searchQuery={deferredSearchQuery}
                  isSearchActive={isSearchActive}
                  searchValue={searchQuery}
                  onSearchQueryChange={setSearchQuery}
                  isSearchOpen={isSearchOpen}
                  onOpenSearch={() => setIsSearchOpen(true)}
                  onCloseSearch={() => {
                    setIsSearchOpen(false)
                    setSearchQuery('')
                  }}
                  loyaltySettings={loyaltySettings}
                  pointsName={pointsName}
                  orderCount={orderCount}
                  currencySymbol={currencySymbol}
                  esFavorito={esFavorito}
                  alternarFavorito={alternarFavorito}
                />
                )}
              </>
            ) : null}
          </main>

          {vistaCapta ? (
            <aside className="cu-carrito-escritorio" aria-label="Carrito">
              <h2>Tu carrito</h2>
              {hasOrderItems ? (
                <>
                  <ul>
                    {cart.map((line) => (
                      <li key={line.id}>
                        <span>{line.quantity} × {line.name}</span>
                        <strong>{formatPrice(line.unitPrice * line.quantity, currencySymbol)}</strong>
                      </li>
                    ))}
                    {rewardRedemptions.map((line) => (
                      <li key={line.rewardId}>
                        <span>{line.quantity} × {line.name}</span><strong>Canje</strong>
                      </li>
                    ))}
                  </ul>
                  <div className="cu-carrito-subtotal"><span>Subtotal</span><strong>{formatPrice(cartTotal, currencySymbol)}</strong></div>
                  <button type="button" onClick={() => setIsCartOpen(true)}>Ver carrito</button>
                </>
              ) : <p>Agregá algo del menú para empezar tu pedido.</p>}
            </aside>
          ) : null}

          {templateId !== 'burger' &&
          templateId !== 'blue-burger' &&
          templateId !== 'host' &&
          templateId !== 'kika' &&
          templateId !== 'almendra' &&
          templateId !== 'florian' &&
          mostrarBarraDePedido &&
          // La barra "Ver mi pedido" no va encima de la ficha del producto, del
          // carrito, del checkout ni del armado del pote: tapaba sus botones.
          !selectedDish &&
          !isCartOpen &&
          !isCheckoutOpen &&
          !gelatoBuilderOpen ? (
            <footer className="order-bar">
              <button type="button" className="order-bar-button" onClick={() => setIsCartOpen(true)}>
                <div className="order-bar-copy">
                  <span className="order-icon-wrap">
                    <IconCart />
                    {orderCount > 0 ? <span className="order-badge">{orderCount}</span> : null}
                  </span>
                  <span>{vistaCapta ? 'Ver carrito' : 'Ver mi pedido'}</span>
                </div>
                <div className="order-bar-price">
                  {vistaCapta ? formatPrice(cartTotal, currencySymbol) : orderTotalLabel}
                  <span className="order-arrow">{'>'}</span>
                </div>
              </button>
            </footer>
          ) : null}

          {presentacionDelLocal.theme?.botonSubir === true &&
          !selectedDish &&
          !isCartOpen &&
          !isCheckoutOpen &&
          !gelatoBuilderOpen ? (
            <BotonSubir />
          ) : null}

          <SocialMenuDrawer
            open={isSocialMenuOpen}
            links={socialLinks}
            accountName={presentation.branding?.wordmark ?? menu?.accountName}
            onClose={() => setIsSocialMenuOpen(false)}
          />
        </div>
      </div>

      {/* Al mismo nivel que las pantallas que se abren encima (ficha, carrito,
          checkout): la barra queda por encima de todas. */}
      {mostrarBarraCapta ? <BarraCapta /> : null}

      {cartFeedback ? (
        <div
          key={cartFeedback.id}
          className={`cart-added-toast ${
            templateId === 'burger' || templateId === 'host'
              ? 'cart-added-toast-burger'
              : templateId === 'kika'
                ? 'cart-added-toast-kika'
                : ''
          } ${
            mostrarBarraDePedido &&
            !selectedDish &&
            !['burger', 'blue-burger', 'host', 'kika', 'almendra', 'florian'].includes(templateId)
              ? 'cart-added-toast-sobre-barra'
              : ''
          }`}
          role="status"
          aria-live="polite"
        >
          <span className="cart-added-icon">
            <IconCart />
          </span>
          <div>
            <strong>Agregado al pedido</strong>
            <p>
              {cartFeedback.quantity > 1 ? `${cartFeedback.quantity} x ` : ''}
              {cartFeedback.name}
            </p>
          </div>
        </div>
      ) : null}

      {orderingNotice ? (
        <div
          className={`ordering-closed-toast ${templateId === 'burger' || templateId === 'host' ? 'ordering-closed-toast-dark' : ''}`}
          role="status"
          aria-live="polite"
        >
          {/* El aviso puede traer su propio titulo: no todo lo que se le dice
              al cliente por aca es que el local esta cerrado. */}
          <strong>{orderingNotice?.titulo || 'Pedidos pausados'}</strong>
          <p>{orderingNotice?.texto || orderingNotice}</p>
        </div>
      ) : null}

      {/* La ruleta de bienvenida, si abrio su cuenta de Capta mientras pedia. */}
      {desdeLaVitrina && cuentaPuedeUsarBeneficios(sesionCapta?.cliente) ? <RuletaCapta token={sesionCapta?.token} onGano={() => setVueltaRuleta((v) => v + 1)} /> : null}

      <InstallAppPrompt
        open={pwaPromptEnabled && installPromptOpen}
        accountName={menu?.accountName ?? presentation.branding?.wordmark ?? accountId}
        loyaltyEnabled={Boolean(loyaltySettings?.enabled)}
        platform={installPlatform}
        canInstall={Boolean(installPromptEvent)}
        showSteps={installStepsOpen}
        style={getPresentationStyles(presentation, accountId)}
        onInstall={handleInstallApp}
        onClose={handleCloseInstallPrompt}
      />

      {/* Los sabores del formato que se esta pidiendo. Sirve para cualquier
          template: la heladeria se detecta por como esta cargado el menu. */}
      {saborPicker ? (
        <div className="detail-screen" role="presentation" onClick={() => cerrarSelectorDeSabores()}>
          <div
            className={`detail-phone ${appClassName}`}
            style={getPresentationStyles(presentation, accountId)}
            onClick={(event) => event.stopPropagation()}
          >
            <section className="checkout-sheet sabor-picker">
              <div className="checkout-head">
                <div>
                  <h2>{conCortes(saborPicker.item.name)}</h2>
                  <p>
                    {saborPicker.elegidos.length
                      ? saborPicker.elegidos.join(' · ')
                      : 'Que sabores le pongo?'}
                  </p>
                </div>
                <button type="button" className="checkout-close" onClick={() => cerrarSelectorDeSabores()}>
                  ✕
                </button>
              </div>

              <div className="sabor-picker-lista">
                {saboresParaElegir.map((sabor) => {
                  const elegido = saborPicker.elegidos.includes(sabor.name)
                  return (
                    <button
                      key={sabor.id}
                      type="button"
                      className={`sabor-opcion ${elegido ? 'elegido' : ''}`}
                      onClick={() =>
                        setSaborPicker((actual) => ({
                          ...actual,
                          elegidos: elegido
                            ? actual.elegidos.filter((n) => n !== sabor.name)
                            : [...actual.elegidos, sabor.name],
                        }))
                      }
                    >
                      <span>{sabor.name}</span>
                      {elegido ? <strong aria-hidden="true">✓</strong> : null}
                    </button>
                  )
                })}
              </div>

              <button
                type="button"
                className="sabor-picker-confirmar"
                disabled={!saborPicker.elegidos.length}
                onClick={() => {
                  const { item, elegidos } = saborPicker
                  cerrarSelectorDeSabores()
                  // Los sabores viajan en la nota del item: asi llegan a la
                  // comanda y ademas la base los reconoce por nombre para
                  // descontar el stock de cada gusto.
                  handleAddItem(item, 1, { summary: `Sabores: ${elegidos.join(', ')}` })
                }}
              >
                {saborPicker.elegidos.length
                  ? `Agregar ${saborPicker.item.name}`
                  : 'Elegi al menos un sabor'}
              </button>
            </section>
          </div>
        </div>
      ) : null}

      {templateId === 'gelato' && gelatoBuilderOpen ? (
        <div className="detail-screen" role="presentation" onClick={() => cerrarArmador()}>
          <div
            className={`detail-phone ${appClassName}`}
            style={getPresentationStyles(presentation, accountId)}
            onClick={(event) => event.stopPropagation()}
          >
            <section className="gelato-builder">
              <div className="gelato-builder-top">
                <button
                  type="button"
                  className="floating-button light"
                  onClick={() => {
                    // Se vuelve hasta el paso por el que se ENTRO, no hasta el
                    // 1: cuando el tamaño se eligio en la pantalla anterior,
                    // retroceder mostraba de nuevo esa eleccion adentro del
                    // armador, con el diseño viejo, y despues la pantalla de
                    // "elegi tipo" que ese local ni usa.
                    if (gelatoStep <= gelatoPasoDeEntrada) {
                      cerrarArmador()
                      return
                    }

                    setGelatoStep((current) => Math.max(1, current - 1))
                  }}
                  aria-label="Volver"
                >
                  <IconBack />
                </button>

                <div className="gelato-builder-brand">
                  {slugify(accountId ?? '').includes('milkey') ? (<MilkeyLogo className="gelato-builder-brand-image mk-builder-logo" />) : presentation.theme?.logoImage ? (<img className="gelato-builder-brand-image" src={presentation.theme.logoImage} alt={presentation.branding?.wordmark ?? ""} />) : (<strong className="gelato-builder-brand-texto">{presentation.branding?.wordmark ?? ""}</strong>)}
                </div>

                <button type="button" className="cart-button" onClick={() => setIsCartOpen(true)}>
                  <IconCart />
                  {orderCount > 0 ? <span className="cart-badge">{orderCount}</span> : null}
                </button>
              </div>

              {/* Solo los pasos que este local realmente usa. Con un solo tipo
                  cargado, "Elegi tipo" no existe en el recorrido y numerarlo
                  como paso 1 hacia arrancar la cuenta en 2. Los pasos se
                  renumeran solos. */}
              {(() => {
                const pasos = [
                  ...(gelatoFormats.length > 1 ? [[1, 'Elegí tipo']] : []),
                  [2, 'Elegí tamaño'],
                  [3, 'Elegí sabores'],
                  ...(adicionalesHelado.length && !promoEnCurso ? [[4, 'Adicionales']] : []),
                ]
                if (pasos.length < 2) return null

                return (
                  <div className="gelato-stepper">
                    {pasos.map(([paso, label], index) => (
                      <div
                        key={label}
                        className={`gelato-step ${paso === gelatoStep ? 'active' : ''} ${paso < gelatoStep ? 'done' : ''}`}
                      >
                        <span>{index + 1}</span>
                        <small>{label}</small>
                      </div>
                    ))}
                  </div>
                )
              })()}

              {gelatoStep === 1 ? (
                <div className="gelato-builder-section">
                  <div className="gelato-builder-copy">
                    <span className="gelato-builder-icon" aria-hidden="true" />
                    <h2>Elegi el formato</h2>
                    <p>Escoge como quieres disfrutar tu helado antes de seguir.</p>
                  </div>

                  <div className="gelato-size-list gelato-format-select-list">
                    {gelatoFormats.map((format) => (
                      <button
                        key={format.id}
                        type="button"
                        className={`gelato-size-card gelato-format-select-card ${
                          gelatoFormat === format.id ? 'selected' : ''
                        }`}
                        style={{
                          '--gelato-size-accent': format.accent,
                          '--gelato-size-tint': format.tint,
                        }}
                        onClick={() => format.enabled && setGelatoFormat(format.id)}
                        disabled={!format.enabled}
                      >
                        <div className="gelato-size-visual">
                          <span className="gelato-size-scoop">{format.icon}</span>
                        </div>
                        <div className="gelato-size-copy">
                          <strong>{format.title}</strong>
                          <span>{format.enabled ? 'Disponible ahora' : 'Muy pronto'}</span>
                          <small>{format.description}</small>
                        </div>
                        <span className="gelato-size-check" />
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    className="primary-action gelato-continue"
                    onClick={() => setGelatoStep(2)}
                  >
                    <span>Continuar</span>
                    <strong>{'>'}</strong>
                  </button>
                </div>
              ) : null}

              {gelatoStep === 2 ? (
                <div className="gelato-builder-section">
                  <div className="gelato-builder-copy">
                    <span className="gelato-builder-icon" aria-hidden="true" />
                    <h2>Elegi tu tamano</h2>
                    <p>Todos nuestros helados son artesanales y hechos con amor.</p>
                  </div>

                  <div className="gelato-size-list">
                    {gelatoSizeOptions.map((item) => {
                      const isSelected = item.id === selectedGelatoSize?.id

                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`gelato-size-card ${isSelected ? 'selected' : ''}`}
                          onClick={() => setGelatoSizeId(item.id)}
                        >
                          <div className="gelato-size-visual">
                            <span className="gelato-size-scoop" />
                          </div>
                          <div className="gelato-size-copy">
                            <strong>{item.name}</strong>
                            <span>{item.price}</span>
                            <small>Hasta {topeDeSabores(item, configHeladeria)} sabores</small>
                          </div>
                          <span className="gelato-size-check" />
                        </button>
                      )
                    })}
                  </div>

                  <button
                    type="button"
                    className="primary-action gelato-continue"
                    onClick={() => setGelatoStep(3)}
                  >
                    <span>Continuar</span>
                    <strong>{'>'}</strong>
                  </button>

                  <article className="gelato-info-card">
                    <span className="gelato-info-icon">!</span>
                    <div>
                      <strong>Importante</strong>
                      <p>
                        Puedes elegir diferentes sabores dentro del limite permitido para cada tamano.
                      </p>
                    </div>
                  </article>
                </div>
              ) : null}

              {gelatoStep === 3 ? (
                <div className="gelato-builder-section">
                  <div className="gelato-builder-copy">
                    <span className="gelato-builder-icon" aria-hidden="true" />
                    {/* En una promo de varios potes hay que decir CUAL se esta
                        eligiendo: si no, el cliente elige, la pantalla se
                        vacia y parece que se borro lo que puso. */}
                    <h2>
                      {promoEnCurso && promoEnCurso.promo.potes > 1
                        ? `Pote ${promoEnCurso.pote} de ${promoEnCurso.promo.potes}`
                        : 'Elegi tus sabores'}
                    </h2>
                    <p>
                      Puedes elegir hasta <strong>{gelatoFlavorLimit}</strong> sabores para{' '}
                      <strong>{promoEnCurso ? promoEnCurso.producto.name : selectedGelatoSize?.name}</strong>.
                    </p>
                  </div>

                  {/* Lo ya elegido en los potes anteriores queda a la vista:
                      con cuatro potes seguidos, sin esto no hay forma de
                      acordarse de lo que se puso en el primero. */}
                  {promoEnCurso?.elegidosPorPote.length ? (
                    <ul className="gelato-promo-elegidos">
                      {promoEnCurso.elegidosPorPote.map((sabores, i) => (
                        <li key={sabores.join()}>
                          <strong>Pote {i + 1}</strong>
                          <span>{sabores.join(', ')}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {/* Los grupos los arma el local. Si no armo ninguno o todos
                      los gustos caen en el mismo, no hay nada que filtrar y la
                      fila no se dibuja. */}
                  {gelatoFlavorCategories.length ? (
                    <div className="gelato-flavor-filters">
                      {gelatoFlavorCategories.map((category) => (
                        <button
                          key={category}
                          type="button"
                          className={`gelato-filter-chip ${filtroDeSaboresVigente === category ? 'active' : ''}`}
                          onClick={() => setGelatoFlavorFilter(category)}
                        >
                          {category}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  <div className="gelato-flavor-grid">
                    {filteredGelatoFlavors.map((flavor) => {
                      const isSelected = gelatoSelectedFlavors.includes(flavor.id)

                      return (
                        <button
                          key={flavor.id}
                          type="button"
                          className={`gelato-flavor-card ${isSelected ? 'selected' : ''} ${
                            !configHeladeria.sinFotos && configHeladeria.saboresConFotoPropia && !flavor.hasCustomImage ? 'sin-foto' : ''
                          } ${configHeladeria.saboresConFotoPropia ? 'con-fotos-propias' : ''}`}
                          onClick={() => handleToggleGelatoFlavor(flavor.id)}
                        >
                          <span className="gelato-flavor-plus">{isSelected ? '' : '+'}</span>
                          {/* flavor.image la resuelve el servidor: respeta la
                              foto propia del local si la cargo, y usa el mismo
                              mapeo por nombre que el resto del menu. */}
                          {configHeladeria.sinFotos ? null : configHeladeria.saboresConFotoPropia && !flavor.hasCustomImage ? (
                            // Sin foto propia no se inventa una: un recuadro neutro mantiene
                            // la grilla pareja.
                            <span className="gelato-flavor-vacia" aria-hidden="true">
                              <IconCucurucho />
                            </span>
                          ) : (

                            <img
                              className="gelato-flavor-image"
                              src={flavor.image || getGelatoFlavorAsset(flavor.name)}
                              alt={flavor.name}
                            />
                          )}
                          <strong>{flavor.name}</strong>
                          <p>{flavor.description}</p>
                          <small>{flavor.flavorCategory}</small>
                        </button>
                      )
                    })}
                  </div>

                  <div className="gelato-builder-footer">
                    <span>{gelatoSelectedFlavors.length} / {gelatoFlavorLimit} sabores elegidos</span>
                    {/* Con potes por delante el boton no puede decir "agregar
                        al pedido": todavia no agrega nada, sigue al siguiente.
                        Y el precio recien se muestra en el ultimo, que es
                        cuando de verdad se cobra. */}
                    <button
                      type="button"
                      className="primary-action gelato-continue"
                      onClick={() => {
                        // Con extras para ofrecer, antes de agregar se pasa por el paso 4.
                        if (adicionalesHelado.length && !promoEnCurso) {
                          setGelatoStep(4)
                          return
                        }
                        handleAddGelatoOrder()
                      }}
                      disabled={!gelatoSelectedFlavors.length}
                    >
                      <span>
                        {promoEnCurso && promoEnCurso.pote < promoEnCurso.promo.potes
                          ? `Seguir con el pote ${promoEnCurso.pote + 1}`
                          : adicionalesHelado.length && !promoEnCurso
                            ? 'Continuar'
                            : 'Agregar al pedido'}
                      </span>
                      <strong>
                        {promoEnCurso
                          ? (promoEnCurso.pote < promoEnCurso.promo.potes ? '' : promoEnCurso.producto.price ?? '')
                          : selectedGelatoSize?.price ?? ''}
                      </strong>
                    </button>
                  </div>
                </div>
              ) : null}

              {gelatoStep === 4 ? (
                <div className="gelato-builder-section">
                  <div className="gelato-builder-copy">
                    <span className="gelato-builder-icon" aria-hidden="true" />
                    <h2>¿Querés algún adicional?</h2>
                    <p>Es opcional. Si no querés ninguno, tocá <strong>Agregar al pedido</strong>.</p>
                  </div>

                  {(() => {
                    // Las salsas van juntas y de a una; el resto, con cantidad.
                    const esSalsa = esSalsaDeHelado
                    const grupos = [
                      ['Salsas', adicionalesHelado.filter(esSalsa)],
                      ['Extras', adicionalesHelado.filter((item) => !esSalsa(item))],
                    ].filter(([, items]) => items.length)

                    return grupos.map(([titulo, items]) => {
                      const esGrupoDeSalsas = titulo === 'Salsas'

                      return (
                        <div key={titulo} className="gelato-adicionales-grupo">
                          <h3>{titulo}</h3>
                          {esGrupoDeSalsas ? <p className="gelato-adicionales-ayuda">Elegí una por pote.</p> : null}
                          <div className="gelato-adicionales-lista">
                            {items.map((item) => {
                              const cantidad = Number(gelatoAdicionales[item.id] || 0)
                              const precio = precioDeAdicional(item.price)

                              // Las salsas: UNA sola por pote. Elegir otra cambia la
                              // elegida; tocar la misma la saca.
                              if (esGrupoDeSalsas) {
                                const idsDeSalsas = items.map((otra) => otra.id)
                                const elegirSalsa = () =>
                                  setGelatoAdicionales((actual) => {
                                    const copia = { ...actual }
                                    for (const id of idsDeSalsas) delete copia[id]
                                    if (!cantidad) copia[item.id] = 1
                                    return copia
                                  })

                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    className={`gelato-adicional gelato-adicional-salsa ${cantidad ? 'elegido' : ''}`}
                                    onClick={elegirSalsa}
                                    aria-pressed={Boolean(cantidad)}
                                  >
                                    <div className="gelato-adicional-texto">
                                      <strong>{nombreCortoDeSalsa(item.name)}</strong>
                                      {precio ? <span>{precio}</span> : null}
                                    </div>
                                    <span className="gelato-adicional-marca" aria-hidden="true">{cantidad ? '✓' : '+'}</span>
                                  </button>
                                )
                              }

                              const maximo = 10
                              const cambiar = (delta) =>
                                setGelatoAdicionales((actual) => {
                                  const siguiente = Math.max(0, Math.min(maximo, Number(actual[item.id] || 0) + delta))
                                  const copia = { ...actual }
                                  if (siguiente) copia[item.id] = siguiente
                                  else delete copia[item.id]
                                  return copia
                                })

                              return (
                                <div key={item.id} className={`gelato-adicional ${cantidad ? 'elegido' : ''}`}>
                                  <div className="gelato-adicional-texto">
                                    <strong>{item.name}</strong>
                                    {precio ? <span>{precio}</span> : null}
                                  </div>
                                  {cantidad ? (
                                    <div className="gelato-adicional-cantidad">
                                      <button type="button" onClick={() => cambiar(-1)} aria-label={`Quitar ${item.name}`}>−</button>
                                      <b>{cantidad}</b>
                                      <button type="button" onClick={() => cambiar(1)} disabled={cantidad >= maximo} aria-label={`Sumar ${item.name}`}>+</button>
                                    </div>
                                  ) : (
                                    <button type="button" className="gelato-adicional-agregar" onClick={() => cambiar(1)} aria-label={`Agregar ${item.name}`}>+</button>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })
                  })()}

                  <div className="gelato-builder-footer">
                    <span>
                      {Object.values(gelatoAdicionales).reduce((total, cantidad) => total + Number(cantidad || 0), 0)} adicionales
                    </span>
                    <button type="button" className="primary-action gelato-continue" onClick={handleAddGelatoOrder}>
                      <span>Agregar al pedido</span>
                      <strong>
                        {formatPrice(
                          toNumericPrice(selectedGelatoSize?.price) +
                            adicionalesHelado.reduce(
                              (total, item) => total + toNumericPrice(item.price) * Number(gelatoAdicionales[item.id] || 0),
                              0,
                            ),
                        )}
                      </strong>
                    </button>
                  </div>
                </div>
              ) : null}
            </section>
          </div>
        </div>
      ) : null}

      {selectedDish ? (
        <div className="detail-screen" role="presentation" onClick={() => setSelectedDish(null)}>
          <div
            className={`detail-phone ${appClassName}`}
            style={getPresentationStyles(presentation, accountId)}
            onClick={(event) => event.stopPropagation()}
          >
            {isWeeklyPlanDetail ? (
              <WeeklyPlanDetail
                dish={selectedDish}
                days={detailWeeklyPlanDays}
                selections={selectedOptions}
                onSelectOption={handleSelectDetailOption}
                currencySymbol={currencySymbol}
                extraTotal={detailExtraTotal}
                quantity={detailQuantity}
                onQuantityChange={setDetailQuantity}
                onClose={() => setSelectedDish(null)}
                addDisabled={
                  !detailSelectionsValid || weeklyPlanIsEmpty || orderingBlocked || detailStockBlocked
                }
                addLabel={
                  orderingBlocked
                    ? 'Pedidos cerrados'
                    : detailStockBlocked
                      ? detailBlockedLabel
                      : weeklyPlanIsEmpty
                        ? 'Elegi al menos una vianda'
                        : detailSelectionsValid
                          ? 'Agregar al pedido'
                          : weeklyPlanMissingDays.length === 1
                            ? `Falta el ${weeklyPlanMissingDays[0].weekday.label.toLowerCase()}`
                            : `Faltan ${weeklyPlanMissingDays.length} dias`
                }
                onAdd={() => {
                  handleAddItem(selectedDish, detailQuantity, {
                    summary: buildSelectionSummary(detailSelectableGroups, selectedOptions),
                    seleccionesCapta: selectedOptions,
                    unitPrice:
                      (selectedDish.unitPrice ?? toNumericPrice(selectedDish.price)) + detailExtraTotal,
                  })
                  setSelectedDish(null)
                }}
              />
            ) : isKikaDetail ? (
              <>
                <section className="kika-detail-hero">
                  <KikaDetailHeroVisual dish={selectedDish} presentation={presentation} />

                  <div className="kika-detail-topbar">
                    <button
                      type="button"
                      className="kika-detail-floating"
                      onClick={() => setSelectedDish(null)}
                      aria-label="Volver"
                    >
                      <IconBack />
                    </button>
                    <button
                      type="button"
                      className={`kika-detail-floating ${esFavorito(selectedDish) ? 'favorito' : ''}`}
                      aria-label={esFavorito(selectedDish) ? 'Quitar de favoritos' : 'Guardar en favoritos'}
                      aria-pressed={esFavorito(selectedDish)}
                      onClick={() => alternarFavorito(selectedDish)}
                    >
                      <IconHeart />
                    </button>
                  </div>

                  <div className="kika-detail-intro">
                    <span className="kika-detail-logo">
                      <strong>KIKA</strong>
                      <small>CAFÉ</small>
                    </span>
                    <h2>{conCortes(selectedDish.name)}</h2>
                    <p>{selectedDish.description || getKikaDetailDescription(selectedDish)}</p>
                    <strong className="kika-detail-price">
                      {formatPrice(
                        selectedDish.unitPrice ?? toNumericPrice(selectedDish.price),
                        currencySymbol,
                      )}
                    </strong>
                    {getProductLoyaltyPoints(selectedDish, loyaltySettings) > 0 ? (
                      <span className="kika-detail-points">
                        +{getProductLoyaltyPoints(selectedDish, loyaltySettings)} {pointsName}
                      </span>
                    ) : null}
                  </div>

                  <div className="quantity-stepper kika-detail-stepper">
                    <button
                      type="button"
                      onClick={() => setDetailQuantity((current) => Math.max(1, current - 1))}
                      aria-label="Disminuir cantidad"
                    >
                      <IconMinus />
                    </button>
                    <span>{detailQuantity}</span>
                    <button
                      type="button"
                      onClick={() => setDetailQuantity((current) => current + 1)}
                      aria-label="Aumentar cantidad"
                    >
                      <IconPlus />
                    </button>
                  </div>
                </section>

                <section className="kika-detail-sheet">
                  <div className="kika-detail-wave" aria-hidden="true">
                    <span />
                  </div>

                  <section className="kika-detail-section kika-detail-description-block">
                    <h3>
                      <IconKikaLeaf />
                      <span>Descripción</span>
                    </h3>
                    <p>{getKikaDetailDescription(selectedDish)}</p>
                  </section>

                  {detailSelectableGroups
                    .filter((group) => group.display !== 'select')
                    .map((group) => (
                      <section key={group.id} className="kika-detail-section">
                        <h3>{group.title}</h3>
                        <div className="kika-addon-row">
                          {group.options.map((rawOption) => {
                            const option = normalizeOptionEntry(rawOption)
                            const selectedValue = selectedOptions[group.id]
                            const isSelected = Array.isArray(selectedValue)
                              ? selectedValue.includes(option.value)
                              : selectedValue === option.value

                            return (
                              <button
                                key={option.value}
                                type="button"
                                className={`kika-addon-option ${isSelected ? 'selected' : ''}`}
                                onClick={() => handleSelectDetailOption(group, option.value)}
                              >
                                <span className="kika-addon-icon">{getKikaOptionIcon(option.label)}</span>
                                <span>{option.label}</span>
                                {isSelected ? <em aria-hidden="true">✓</em> : null}
                              </button>
                            )
                          })}
                        </div>
                      </section>
                    ))}

                  {detailSelectableGroups.some((group) => group.display === 'select') ? (
                    <section className="kika-detail-section">
                      <h3>Personaliza tu bebida</h3>
                      <div className="kika-select-grid">
                        {detailSelectableGroups
                          .filter((group) => group.display === 'select')
                          .map((group) => (
                            <label key={group.id} className="kika-select-field">
                              <span>{group.title}</span>
                              <select
                                value={selectedOptions[group.id] ?? ''}
                                onChange={(event) => handleSelectDetailOption(group, event.target.value)}
                              >
                                <option value="" disabled>
                                  Elegi una opcion
                                </option>
                                {group.options.map((rawOption) => {
                                  const option = normalizeOptionEntry(rawOption)

                                  return (
                                    <option key={option.value} value={option.value}>
                                      {option.label}
                                    </option>
                                  )
                                })}
                              </select>
                            </label>
                          ))}
                      </div>
                    </section>
                  ) : null}

                  <article className="kika-detail-note-card">
                    <IconKikaLeaf />
                    <span>Todos nuestros cafés son elaborados con granos de especialidad.</span>
                  </article>

                  {!detailSelectionsValid ? (
                    <p className="detail-note">Completa los opcionales obligatorios antes de agregar este producto.</p>
                  ) : null}

                  <button
                    type="button"
                    className="kika-detail-add"
                    disabled={!detailSelectionsValid || orderingBlocked || detailStockBlocked}
                    onClick={() => {
                      handleAddItem(selectedDish, detailQuantity, {
                        summary: buildSelectionSummary(detailSelectableGroups, selectedOptions),
                    seleccionesCapta: selectedOptions,
                        unitPrice:
                          (selectedDish.unitPrice ?? toNumericPrice(selectedDish.price)) + detailExtraTotal,
                      })
                      setSelectedDish(null)
                    }}
                  >
                    <span>{orderingBlocked ? 'Pedidos cerrados' : detailStockBlocked ? detailBlockedLabel : 'Agregar al pedido'}</span>
                    <strong>
                      {formatPrice(
                        ((selectedDish.unitPrice ?? toNumericPrice(selectedDish.price)) + detailExtraTotal) *
                          detailQuantity,
                        currencySymbol,
                      )}
                    </strong>
                  </button>
                </section>

                <nav className="kika-bottom-nav kika-detail-bottom-nav" aria-label="Navegacion del menu Kika">
                  <button type="button" className="active" onClick={() => setSelectedDish(null)}>
                    <IconHome />
                    <span>Inicio</span>
                  </button>
                  <button type="button" onClick={() => setSelectedDish(null)}>
                    <IconKikaBook />
                    <span>Menu</span>
                  </button>
                  <button
                    type="button"
                    className={orderCount > 0 ? 'has-order' : ''}
                    onClick={() => setIsCartOpen(true)}
                  >
                    <IconKikaBag />
                    {orderCount > 0 ? <strong className="kika-nav-badge">{orderCount}</strong> : null}
                    <span>Pedidos</span>
                  </button>
                  <button type="button" onClick={handleOpenLoyalty}>
                    <IconAward />
                    <span>Premios</span>
                  </button>
                  <button type="button" onClick={() => setIsSocialMenuOpen(true)}>
                    <IconKikaUsers />
                    <span>Nosotros</span>
                  </button>
                </nav>
              </>
            ) : isHostDetail ? (
              <>
                {detailHasHeroMedia ? (
                  <div className="detail-hero host-detail-hero">
                    {selectedDish.video ? (
                      <video
                        src={getVideoFrameSrc(selectedDish.video)}
                        preload="auto"
                        autoPlay={shouldAutoplayVideoPreview(presentation)}
                        muted={presentation.preview?.mutedVideos ?? true}
                        loop={shouldAutoplayVideoPreview(presentation)}
                        playsInline
                      />
                    ) : (
                      <img
                        src={selectedDish.image}
                        alt={selectedDish.name}
                        className={getImageAnimationClass(selectedDish)}
                      />
                    )}

                    <div className="detail-topbar host-detail-topbar">
                      <button
                        type="button"
                        className="floating-button dark"
                        onClick={() => setSelectedDish(null)}
                        aria-label="Volver"
                      >
                        <IconBack />
                      </button>
                      <div className="host-detail-topbar-actions">
                        <button type="button" className="floating-button dark" aria-label="Compartir">
                          <IconShare />
                        </button>
                        <button
                          type="button"
                          className={`floating-button dark ${esFavorito(selectedDish) ? 'favorito' : ''}`}
                          aria-label={esFavorito(selectedDish) ? 'Quitar de favoritos' : 'Guardar en favoritos'}
                          aria-pressed={esFavorito(selectedDish)}
                          onClick={() => alternarFavorito(selectedDish)}
                        >
                          <IconHeart />
                        </button>
                      </div>
                    </div>

                    <span className="host-detail-hero-badge">Mas elegido</span>
                  </div>
                ) : null}

                <section className={`detail-sheet host-detail-sheet ${detailHasHeroMedia ? '' : 'no-hero'}`}>
                  {!detailHasHeroMedia ? (
                    <div className="detail-topbar host-detail-topbar host-detail-topbar-inline">
                      <button
                        type="button"
                        className="floating-button dark"
                        onClick={() => setSelectedDish(null)}
                        aria-label="Volver"
                      >
                        <IconBack />
                      </button>
                      <div className="host-detail-topbar-actions">
                        <button type="button" className="floating-button dark" aria-label="Compartir">
                          <IconShare />
                        </button>
                        <button
                          type="button"
                          className={`floating-button dark ${esFavorito(selectedDish) ? 'favorito' : ''}`}
                          aria-label={esFavorito(selectedDish) ? 'Quitar de favoritos' : 'Guardar en favoritos'}
                          aria-pressed={esFavorito(selectedDish)}
                          onClick={() => alternarFavorito(selectedDish)}
                        >
                          <IconHeart />
                        </button>
                      </div>
                    </div>
                  ) : null}

                  <div className="host-detail-head">
                    <div className="host-detail-copy">
                      <h2>{String(selectedDish.name ?? '').toUpperCase()}</h2>
                      <p className="host-detail-summary">{selectedDish.description}</p>
                  {presentation.theme?.ocultarNotaDetalle || vistaCapta ? null : (
                        <p className="host-detail-note">{getDetailNote(selectedDish)}</p>
                      )}
                    </div>

                    <div className="host-detail-price-stack">
                      <strong>
                        {formatPrice(
                          selectedDish.unitPrice ?? toNumericPrice(selectedDish.price),
                          currencySymbol,
                        )}
                      </strong>

                      <div className="quantity-stepper host-quantity-stepper">
                        <button
                          type="button"
                          onClick={() => setDetailQuantity((current) => Math.max(1, current - 1))}
                          aria-label="Disminuir cantidad"
                        >
                          <IconMinus />
                        </button>
                        <span>{detailQuantity}</span>
                        <button
                          type="button"
                          onClick={() => setDetailQuantity((current) => current + 1)}
                          aria-label="Aumentar cantidad"
                        >
                          <span aria-hidden="true">+</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {renderIncludedProductsBlock()}

                  {detailSelectableGroups.map((group, index) => (
                    <div
                      key={group.id}
                      className={`option-group host-option-group host-option-group-${getHostOptionKind(group)}`}
                    >
                      <div className="host-option-head">
                        <h3>
                          {index + 1}. {String(group.title ?? '').toUpperCase()}
                          {getHostOptionKind(group) === 'drink' && (group.selectionLimit ?? 1) > 1
                            ? ` (${group.selectionLimit})`
                            : ''}
                        </h3>
                        <span>{group.required ? 'Obligatorio' : 'Opcional'}</span>
                      </div>

                      <div className={`option-grid host-option-grid host-option-grid-${getHostOptionKind(group)}`}>
                        {group.options.map((rawOption) => {
                          const option = normalizeOptionEntry(rawOption)
                          const selectedValue = selectedOptions[group.id]
                          const isSelected = Array.isArray(selectedValue)
                            ? selectedValue.includes(option.value)
                            : selectedValue === option.value
                          const optionMedia = renderDetailOptionMedia(option, presentation)
                          const optionKind = getHostOptionKind(group)

                          return (
                            <button
                              key={option.value}
                              type="button"
                              className={`option-card host-option-card ${
                                isSelected ? 'selected' : ''
                              } ${optionMedia ? 'has-media' : 'no-media'} host-option-card-${optionKind}`}
                              onClick={() => handleSelectDetailOption(group, option.value)}
                            >
                              {optionMedia ? (
                                <span className={`host-option-media host-option-media-${optionKind}`}>
                                  {optionMedia}
                                </span>
                              ) : null}
                              <span className="host-option-label">{option.label}</span>
                              {option.subtitle && optionKind === 'drink' ? (
                                <small className="host-option-subtitle">{option.subtitle}</small>
                              ) : null}
                              {Number(option.price || 0) !== 0 ? (
                                <small>{formatearDiferencia(Number(option.price || 0), currencySymbol)}</small>
                              ) : null}
                              {isSelected ? <span className="host-option-check">✓</span> : null}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </section>
              </>
            ) : (
              <>
                {detailHasHeroMedia ? (
                  <div className="detail-hero">
                    {selectedDish.video ? (
                      <video
                        src={getVideoFrameSrc(selectedDish.video)}
                        preload="auto"
                        autoPlay={shouldAutoplayVideoPreview(presentation)}
                        muted={presentation.preview?.mutedVideos ?? true}
                        loop={shouldAutoplayVideoPreview(presentation)}
                        playsInline
                      />
                    ) : (
                      <img
                        src={selectedDish.image}
                        alt={selectedDish.name}
                        className={getImageAnimationClass(selectedDish)}
                      />
                    )}

                    <div className="detail-topbar">
                      <button
                        type="button"
                        className="floating-button light"
                        onClick={() => setSelectedDish(null)}
                        aria-label="Volver"
                      >
                        <IconBack />
                      </button>
                      <button
                        type="button"
                        className={`floating-button dark ${esFavorito(selectedDish) ? 'favorito' : ''}`}
                        aria-label={esFavorito(selectedDish) ? 'Quitar de favoritos' : 'Guardar en favoritos'}
                        aria-pressed={esFavorito(selectedDish)}
                        onClick={() => alternarFavorito(selectedDish)}
                      >
                        <IconHeart />
                      </button>
                    </div>
                  </div>
                ) : null}

                <section className={`detail-sheet ${detailHasHeroMedia ? '' : 'no-hero'}`}>
                  {!detailHasHeroMedia ? (
                    <div className="detail-topbar detail-topbar-inline">
                      <button
                        type="button"
                        className="floating-button light"
                        onClick={() => setSelectedDish(null)}
                        aria-label="Volver"
                      >
                        <IconBack />
                      </button>
                      <button
                        type="button"
                        className={`floating-button dark ${esFavorito(selectedDish) ? 'favorito' : ''}`}
                        aria-label={esFavorito(selectedDish) ? 'Quitar de favoritos' : 'Guardar en favoritos'}
                        aria-pressed={esFavorito(selectedDish)}
                        onClick={() => alternarFavorito(selectedDish)}
                      >
                        <IconHeart />
                      </button>
                    </div>
                  ) : null}
                  <div className="sheet-handle" />

                  <div className="detail-head">
                    <div>
                      <h2>{conCortes(selectedDish.name)}</h2>
                      <strong>
                        {formatPrice(
                          selectedDish.unitPrice ?? toNumericPrice(selectedDish.price),
                          currencySymbol,
                        )}
                      </strong>
                    </div>
                    {selectedDish.video ? (
                      <span className="detail-badge">
                        <IconPlay />
                        Vista previa
                      </span>
                    ) : selectedDish.destacado ? (
                      /* Sin condicion, esta etiqueta salia en TODOS los
                         productos: era el "else" de tener video. */
                      <span className="detail-badge">
                        <IconSpark />
                        Mas pedido
                      </span>
                    ) : null}
                  </div>

                  <p className="detail-description">{selectedDish.description}</p>

                  {renderIncludedProductsBlock()}

                  {detailSelectableGroups.map((group) => (
                    <div key={group.id} className="option-group">
                      <h3>{group.title}</h3>
                      <p>
                        {group.kind === 'cantidades'
                          ? group.cantidadObjetivo
                            ? `${(selectedOptions[group.id] || []).length} de ${group.cantidadObjetivo} facturas elegidas`
                            : 'Elegí media docena o una docena para empezar.'
                          : isGroupMultiple(group)
                          ? group.required
                            ? `Obligatorio: elige ${group.minSelect || 1}${getGroupSelectionLimit(group) ? ` a ${getGroupSelectionLimit(group)}` : ' o más'}`
                            : `Opcional${getGroupSelectionLimit(group) ? `: hasta ${getGroupSelectionLimit(group)}` : ''}`
                          : group.required
                            ? 'Obligatorio: elige uno'
                            : 'Opcional'}
                      </p>
                      <div className="option-grid">
                        {group.options.map((rawOption) => {
                          const option = normalizeOptionEntry(rawOption)
                          const selectedValue = selectedOptions[group.id]
                          const isSelected = Array.isArray(selectedValue)
                            ? selectedValue.includes(option.value)
                            : selectedValue === option.value
                          const optionMedia = renderDetailOptionMedia(option, presentation)

                          if (group.kind === 'cantidades') {
                            const elegidas = Array.isArray(selectedValue) ? selectedValue : []
                            const cantidad = elegidas.filter((v) => v === option.value).length
                            return (
                              <div key={option.value} className={`option-card factura-variedad ${cantidad ? 'selected' : ''}`}>
                                <button type="button" className="factura-sumar"
                                  disabled={!group.cantidadObjetivo || elegidas.length >= group.cantidadObjetivo}
                                  onClick={() => handleSelectDetailOption(group, option.value)}>
                                  <span>{option.label}</span><span aria-hidden="true">+</span>
                                </button>
                                <div className="factura-cantidad">
                                  <button type="button" aria-label={`Quitar una ${option.label}`} disabled={!cantidad}
                                    onClick={() => handleSelectDetailOption(group, option.value, -1)}>−</button>
                                  <output aria-label={`Cantidad de ${option.label}`}>{cantidad}</output>
                                </div>
                              </div>
                            )
                          }

                          return (
                            <button
                              key={option.value}
                              type="button"
                              className={`option-card ${isSelected ? 'selected' : ''} ${optionMedia ? 'has-media' : ''}`}
                              onClick={() => handleSelectDetailOption(group, option.value)}
                            >
                              {optionMedia ? optionMedia : null}
                              <span className="option-label">{option.label}</span>
                              {group.precioFinal ? (
                                <small className="option-price">
                                  {formatPrice(
                                    (selectedDish.unitPrice ?? toNumericPrice(selectedDish.price)) + Number(option.price || 0),
                                    currencySymbol,
                                  )}
                                </small>
                              ) : Number(option.price || 0) !== 0 ? (
                                <small className="option-price">
                                  {formatearDiferencia(Number(option.price || 0), currencySymbol)}
                                </small>
                              ) : null}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))}

                  <div className="quantity-stepper">
                    <button
                      type="button"
                      onClick={() => setDetailQuantity((current) => Math.max(1, current - 1))}
                      aria-label="Disminuir cantidad"
                    >
                      <IconMinus />
                    </button>
                    <span>{detailQuantity}</span>
                    <button
                      type="button"
                      onClick={() => setDetailQuantity((current) => current + 1)}
                      aria-label="Aumentar cantidad"
                    >
                      <IconPlus />
                    </button>
                  </div>

                  {showSaborPampaDetailBulkActions ? (
                    <div className="pampa-detail-bulk-actions" aria-label="Agregar por docena">
                      <button
                        type="button"
                        disabled={!detailSelectionsValid || orderingBlocked || detailStockBlocked}
                        onClick={() => {
                          handleAddItem(selectedDish, 6, {
                            summary: buildSelectionSummary(detailSelectableGroups, selectedOptions),
                    seleccionesCapta: selectedOptions,
                            unitPrice:
                              (selectedDish.unitPrice ?? toNumericPrice(selectedDish.price)) + detailExtraTotal,
                          })
                          setSelectedDish(null)
                        }}
                      >
                        <span>Media docena</span>
                        <strong>+6</strong>
                      </button>
                      <button
                        type="button"
                        disabled={!detailSelectionsValid || orderingBlocked || detailStockBlocked}
                        onClick={() => {
                          handleAddItem(selectedDish, 12, {
                            summary: buildSelectionSummary(detailSelectableGroups, selectedOptions),
                    seleccionesCapta: selectedOptions,
                            unitPrice:
                              (selectedDish.unitPrice ?? toNumericPrice(selectedDish.price)) + detailExtraTotal,
                          })
                          setSelectedDish(null)
                        }}
                      >
                        <span>Docena</span>
                        <strong>+12</strong>
                      </button>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    className="primary-action"
                    disabled={!detailSelectionsValid || orderingBlocked || detailStockBlocked}
                    onClick={() => {
                      handleAddItem(selectedDish, detailQuantity, {
                        summary: buildSelectionSummary(detailSelectableGroups, selectedOptions),
                    seleccionesCapta: selectedOptions,
                        unitPrice:
                          (selectedDish.unitPrice ?? toNumericPrice(selectedDish.price)) + detailExtraTotal,
                      })
                      setSelectedDish(null)
                    }}
                  >
                    <span>{orderingBlocked ? 'Pedidos cerrados' : detailStockBlocked ? detailBlockedLabel : 'Agregar al pedido'}</span>
                    <strong>
                      {formatPrice(
                        ((selectedDish.unitPrice ?? toNumericPrice(selectedDish.price)) + detailExtraTotal) *
                          detailQuantity,
                        currencySymbol,
                      )}
                    </strong>
                  </button>

                  {!detailSelectionsValid ? (
                    <p className="detail-note">Completa los opcionales obligatorios antes de agregar este producto.</p>
                  ) : null}

                  {/* La nota promete cosas que el local puede no ofrecer
                      ("tu punto de coccion", "la masa que elegiste"): se arma
                      adivinando el rubro por el nombre del plato, no por lo que
                      el producto tiene cargado. */}
                  {presentation.theme?.ocultarNotaDetalle ? null : (
                    <p className="detail-note">{getDetailNote(selectedDish)}</p>
                  )}

                  <div className="option-group recommendation-group">
                    <h3>También te puede gustar</h3>
                    <div className="recommendation-row">
                      {recommendations.map((item) => (
                        <article
                          key={item.id}
                          className={`mini-card ${!configHeladeria.sinFotos && (item.video || item.hasCustomImage) ? '' : 'no-media'}`}
                        >
                          {renderMiniCardMedia(item)}

                          <div className="mini-card-body">
                            <h4>{item.name}</h4>
                            {item.categoryLabel ? <p className="mini-card-category">{item.categoryLabel}</p> : null}
                            <div className="mini-card-footer">
                              <strong>{textoDePrecio(item.price)}</strong>
                              <button
                                type="button"
                                className="mini-add"
                                onClick={() => handleAddItem(item)}
                                aria-label={`Agregar ${item.name}`}
                              >
                                <IconPlus />
                              </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>
                </section>
              </>
            )}

            {/* Sin la barra "Ver mi pedido" en la ficha del producto: quedaba encima
                del boton "Agregar al pedido" cuando ya habia algo en el carrito. El
                carrito se abre desde la lista, que es donde esta la barra. */}

            {isHostDetail ? (
              <footer className="detail-order-bar host-detail-order-bar">
                <div className="host-detail-total">
                  <span>Total</span>
                  <strong>
                    {formatPrice(
                      ((selectedDish.unitPrice ?? toNumericPrice(selectedDish.price)) + detailExtraTotal) *
                        detailQuantity,
                      currencySymbol,
                    )}
                  </strong>
                </div>
                <button
                  type="button"
                  className="host-detail-cart-button"
                  disabled={!detailSelectionsValid || orderingBlocked || detailStockBlocked}
                  onClick={() => {
                    handleAddItem(selectedDish, detailQuantity, {
                      summary: buildSelectionSummary(detailSelectableGroups, selectedOptions),
                    seleccionesCapta: selectedOptions,
                      unitPrice:
                        (selectedDish.unitPrice ?? toNumericPrice(selectedDish.price)) + detailExtraTotal,
                    })
                    setSelectedDish(null)
                  }}
                >
                  <IconCart />
                  <span>{orderingBlocked ? 'Pedidos cerrados' : detailStockBlocked ? detailBlockedLabel : 'Agregar al carrito'}</span>
                </button>
              </footer>
            ) : null}
          </div>
        </div>
      ) : null}

      {isCartOpen ? (
        <div className="detail-screen" role="presentation" onClick={() => setIsCartOpen(false)}>
          <div
            className={`detail-phone ${appClassName}`}
            style={getPresentationStyles(presentation, accountId)}
            onClick={(event) => event.stopPropagation()}
          >
            <section className="checkout-sheet">
              <div className="checkout-head">
                <button
                  type="button"
                  className="floating-button light"
                  onClick={() => setIsCartOpen(false)}
                  aria-label="Cerrar pedido"
                >
                  <IconBack />
                </button>
                <div>
                  <h2>Tu pedido</h2>
                  <p>Revisá los productos antes de elegir la entrega.</p>
                </div>
              </div>

              {avisoRepetir ? (
                <p className={`checkout-message ${avisoRepetir.cargados ? 'success' : 'error'}`}>
                  {avisoRepetir.cargados
                    ? 'Cargamos tu pedido anterior con los precios de hoy. Revisalo antes de confirmar.'
                    : 'No pudimos cargar tu pedido anterior: esos productos ya no están disponibles.'}
                  {avisoRepetir.cargados && avisoRepetir.faltan.length
                    ? ` No están disponibles: ${avisoRepetir.faltan.join(', ')}.`
                    : ''}
                </p>
              ) : null}

              <div className="checkout-summary">
                {hasOrderItems ? (
                  <>
                    {cartItems.map((item) => (
                      <div key={item.lineId} className="checkout-item">
                        <div>
                          <strong>{item.name}</strong>
                          <span>{Number(item.unitPrice) > 0 ? `${formatPrice(item.unitPrice, currencySymbol)} c/u` : 'Sin cargo'}</span>
                          {item.notes ? <span className="checkout-item-notes">{item.notes}</span> : null}
                        </div>
                        <div className="checkout-item-controls">
                          <button
                            type="button"
                            onClick={() => handleSetItemQuantity(item.lineId, item.quantity - 1)}
                          >
                            <span aria-hidden="true">-</span>
                          </button>
                          <span>{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => handleSetItemQuantity(item.lineId, item.quantity + 1)}
                          >
                            <span aria-hidden="true">+</span>
                          </button>
                        </div>
                      </div>
                    ))}
                    {rewardRedemptions.map((item) => (
                      <div key={item.rewardId} className="checkout-item checkout-item-redemption">
                        <div>
                          <strong>{item.title}</strong>
                          <span>
                            {item.rewardType === 'discount'
                              ? `Descuento: -${formatPrice(calculateRedemptionDiscountTotal([item], cartSubtotal), currencySymbol)}`
                              : `Canje: ${item.pointsCost} ${pointsName} c/u`}
                          </span>
                        </div>
                        <div className="checkout-item-controls">
                          <button
                            type="button"
                            onClick={() => handleSetRewardQuantity(item.rewardId, item.quantity - 1)}
                          >
                            <span aria-hidden="true">-</span>
                          </button>
                          <span>{item.quantity}</span>
                          {item.rewardType === 'discount' ? null : (
                            <button
                              type="button"
                              onClick={() => handleSetRewardQuantity(item.rewardId, item.quantity + 1)}
                            >
                              <span aria-hidden="true">+</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </>
                ) : (
                  <section className="state-panel">
                    <p>Tu carrito esta vacio.</p>
                    <span>Agrega productos del menu para empezar tu pedido.</span>
                  </section>
                )}
              </div>

              {hasOrderItems ? (
                <>
                  {vistaCapta ? resumenCapta : null}
                  {cartRecommendations.length && !presentation.theme?.modoKiosco ? (
                    <section className="cart-panel">
                      <div className="section-heading compact">
                        <h2>Recomendados para sumar</h2>
                      </div>
                      <div className="recommendation-row">
                        {cartRecommendations.map((item) => (
                          <article
                            key={item.id}
                            className={`mini-card ${!configHeladeria.sinFotos && (item.video || item.hasCustomImage) ? '' : 'no-media'}`}
                          >
                            {renderMiniCardMedia(item)}
                            <div className="mini-card-body">
                              <h4>{item.name}</h4>
                              {item.categoryLabel ? <p className="mini-card-category">{item.categoryLabel}</p> : null}
                              <div className="mini-card-footer">
                                <strong>{textoDePrecio(item.price)}</strong>
                                <button
                                  type="button"
                                  className="mini-add"
                                  onClick={() => handleAddItem(item)}
                                  aria-label={`Agregar ${item.name}`}
                                >
                                  <IconPlus />
                                </button>
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>
                    </section>
                  ) : null}

                  {(presentation.theme?.modoKiosco ? [] : cartExtraSections).map((section) => (
                    <section key={section.key} className="cart-panel">
                      <div className="section-heading compact">
                        <h2>{section.title}</h2>
                      </div>
                      <div
                        className={section.key === 'bebidas'
                          ? 'recommendation-row cart-drinks-slider pairing-mini-row'
                          : 'recommendation-row recommendation-row-2 pairing-mini-row'}
                        tabIndex={section.key === 'bebidas' && section.items.length > 1 ? 0 : undefined}
                        role={section.key === 'bebidas' ? 'group' : undefined}
                        aria-label={section.key === 'bebidas' ? section.title : undefined}
                      >
                        {section.items.map((product) => {
                          const isAdded = pairingFeedbackId === product.id

                          return (
                            <article
                              key={product.id}
                              className={`mini-card pairing-mini-card ${!configHeladeria.sinFotos && (product.video || product.hasCustomImage) ? '' : 'no-media'} ${isAdded ? 'is-added' : ''}`}
                            >
                              {renderMiniCardMedia(product)}
                              <div className="mini-card-body">
                                <h4>{product.name}</h4>
                                {product.categoryLabel ? <p className="mini-card-category">{product.categoryLabel}</p> : null}
                                <div className="mini-card-footer">
                                  <strong>{textoDePrecio(product.price)}</strong>
                                  <button
                                    type="button"
                                    className="mini-add"
                                    onClick={() => handleAddPairing(product)}
                                    aria-label={`Agregar ${product.name}`}
                                  >
                                    <IconPlus />
                                  </button>
                                </div>
                              </div>
                            </article>
                          )
                        })}
                      </div>
                    </section>
                  ))}

                  {!vistaCapta ? (
                  <div className="cart-summary-card">
                    <div>
                      <span>Total actual</span>
                      {redemptionPointsTotal > 0 ? (
                        <small>
                          Canje: {redemptionPointsTotal} {pointsName}
                        </small>
                      ) : null}
                      {redemptionDiscountTotal > 0 ? (
                        <small>Descuento: -{formatPrice(redemptionDiscountTotal, currencySymbol)}</small>
                      ) : null}
                  {selectedDeliveryFee > 0 ? (
                    <small>Envio: +{formatPrice(selectedDeliveryFee, currencySymbol)}</small>
                  ) : null}
                  {deliveryZonesEnabled && orderForm.deliveryType === 'delivery' && deliveryQuote?.zone?.name ? (
                    <small>Zona: {deliveryQuote.zone.name}</small>
                  ) : null}
                  {paymentSurchargeAmount > 0 ? (
                    <small>
                      Recargo {getPaymentSurchargeLabel(orderForm.paymentMethod)} ({paymentSurchargePercent}%): +
                      {formatPrice(paymentSurchargeAmount, currencySymbol)}
                    </small>
                  ) : null}
                      {loyaltyEarnPreviewText ? <small>{loyaltyEarnPreviewText}</small> : null}
                    </div>
                    <strong>{formatPrice(orderTotal, currencySymbol)}</strong>
                  </div>
                  ) : null}

                  {orderingBlocked ? (
                    <p className="checkout-message error">{orderingClosedMessage}</p>
                  ) : null}
                  {puedeProgramar ? (
                    <p className="checkout-message">El local está cerrado: en el siguiente paso elegís para cuándo lo querés.</p>
                  ) : null}

                  <button
                    type="button"
                    className="primary-action"
                    disabled={orderingBlocked}
                    onClick={() => {
                      if (orderingBlocked) {
                        showOrderingClosedNotice()
                        return
                      }

                      setIsCartOpen(false)
                      setIsCheckoutOpen(true)
                    }}
                  >
                    <span>{orderingBlocked ? 'Pedidos cerrados' : vistaCapta ? 'Continuar a entrega y pago' : 'Continuar con tus datos'}</span>
                    {vistaCapta ? null : <strong>{orderTotalLabel}</strong>}
                  </button>
                </>
              ) : null}
            </section>
          </div>
        </div>
      ) : null}

      {isCheckoutOpen ? (
        <div className="detail-screen" role="presentation" onClick={() => setIsCheckoutOpen(false)}>
          <div
            className={`detail-phone ${appClassName}`}
            style={getPresentationStyles(presentation, accountId)}
            onClick={(event) => event.stopPropagation()}
          >
            <section className="checkout-sheet">
              <div className="checkout-head">
                <button
                  type="button"
                  className="floating-button light"
                  onClick={() => {
                    setIsCheckoutOpen(false)
                    setIsCartOpen(true)
                  }}
                  aria-label="Cerrar pedido"
                >
                  <IconBack />
                </button>
                <div>
                  <h2>{isTableOrder ? 'Confirmar en mesa' : 'Confirmar pedido'}</h2>
                  <p>
                    {isTableOrder
                      ? 'Solo necesitamos tus datos para identificar el pedido en el local.'
                      : 'Elegí cómo recibir y pagar tu pedido.'}
                  </p>
                </div>
              </div>

              <div className="checkout-summary">
                {cartItems.map((item) => (
                  <div key={item.lineId} className="checkout-item">
                    <div>
                      <strong>{item.name}</strong>
                      <span>{Number(item.unitPrice) > 0 ? `${formatPrice(item.unitPrice, currencySymbol)} c/u` : 'Sin cargo'}</span>
                      {item.notes ? <span className="checkout-item-notes">{item.notes}</span> : null}
                    </div>
                    <div className="checkout-item-controls">
                      <button
                        type="button"
                        onClick={() => handleSetItemQuantity(item.lineId, item.quantity - 1)}
                      >
                        <span aria-hidden="true">-</span>
                      </button>
                      <span>{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => handleSetItemQuantity(item.lineId, item.quantity + 1)}
                      >
                        <span aria-hidden="true">+</span>
                      </button>
                    </div>
                  </div>
                ))}
                {rewardRedemptions.map((item) => (
                  <div key={item.rewardId} className="checkout-item checkout-item-redemption">
                    <div>
                      <strong>{item.title}</strong>
                      <span>
                        {item.rewardType === 'discount'
                          ? `Descuento: -${formatPrice(calculateRedemptionDiscountTotal([item], cartSubtotal), currencySymbol)}`
                          : `Canje: ${item.pointsCost} ${pointsName} c/u`}
                      </span>
                    </div>
                    <div className="checkout-item-controls">
                      <button
                        type="button"
                        onClick={() => handleSetRewardQuantity(item.rewardId, item.quantity - 1)}
                      >
                        <span aria-hidden="true">-</span>
                      </button>
                      <span>{item.quantity}</span>
                      {item.rewardType === 'discount' ? null : (
                        <button
                          type="button"
                          onClick={() => handleSetRewardQuantity(item.rewardId, item.quantity + 1)}
                        >
                          <span aria-hidden="true">+</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {hasOrderItems && !vistaCapta ? (
                <div className="cart-summary-card checkout-points-summary">
                  <div>
                    <span>Total actual</span>
                    {redemptionPointsTotal > 0 ? (
                      <small>
                        Canje: {redemptionPointsTotal} {pointsName}
                      </small>
                    ) : null}
                    {redemptionDiscountTotal > 0 ? (
                      <small>Descuento: -{formatPrice(redemptionDiscountTotal, currencySymbol)}</small>
                    ) : null}
                    {selectedDeliveryFee > 0 ? (
                      <small>Envio: +{formatPrice(selectedDeliveryFee, currencySymbol)}</small>
                    ) : null}
                    {paymentSurchargeAmount > 0 ? (
                      <small>
                        Recargo {getPaymentSurchargeLabel(orderForm.paymentMethod)} ({paymentSurchargePercent}%): +
                        {formatPrice(paymentSurchargeAmount, currencySymbol)}
                      </small>
                    ) : null}
                    {descuentoCupon > 0 ? (
                      <small>
                        {cuponAplicado?.tipo === 'codigo_local' ? 'Código' : 'Cupón'} {cuponAplicado?.codigo}: -
                        {formatPrice(descuentoCupon, currencySymbol)}
                      </small>
                    ) : null}
                    {descuentoCapta > 0 ? (
                      <small>Puntos Capta: -{formatPrice(descuentoCapta, currencySymbol)}</small>
                    ) : null}
                    {loyaltyEarnPreviewText ? <small>{loyaltyEarnPreviewText}</small> : null}
                  </div>
                  <strong>{formatPrice(orderTotal, currencySymbol)}</strong>
                </div>
              ) : null}

              <form className="checkout-form" onSubmit={handleSubmitOrder}>
                {demo ? <p className="capta-demo-aviso">Usamos datos de ejemplo. El pedido y el pago se simulan.</p> : null}
                {puedeProgramar ? (
                  <label className="checkout-field checkout-programar">
                    <span>¿Para cuándo? El local está cerrado ahora</span>
                    <select
                      value={turnoElegido}
                      onChange={(event) => setProgramadoPara(event.target.value)}
                      required
                    >
                      <option value="">Elegí un horario</option>
                      {turnosProgramables.map((turno) => (
                        <option key={turno.iso} value={turno.iso}>
                          {turno.texto.charAt(0).toUpperCase() + turno.texto.slice(1)}
                        </option>
                      ))}
                    </select>
                    <small>Lo preparamos para esa hora. {enLaApp() ? "Te avisamos con una notificación." : "Te avisamos por WhatsApp."}</small>
                  </label>
                ) : null}

                {!isTableOrder ? (
                  <>
                    <div className="checkout-grid">
                      <label className="checkout-field">
                        <span>Entrega</span>
                        <select
                          value={orderForm.deliveryType}
                          onChange={(event) => updateOrderForm('deliveryType', event.target.value)}
                        >
                          <option value="delivery">Delivery</option>
                          {permiteRetiro ? <option value="retiro">Retiro</option> : null}
                        </select>
                      </label>

                      <label className="checkout-field">
                        <span>Pago</span>
                        <select
                          value={pagoElegido}
                          onChange={(event) => updateOrderForm('paymentMethod', event.target.value)}
                        >
                          {formasDePago.map((forma) => (
                            <option key={forma.valor} value={forma.valor}>
                              {forma.texto}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {soloEfectivo ? (
                      <div className="checkout-transferencia checkout-solo-efectivo" role="note">
                        <span>Solo efectivo</span>
                        <strong>
                          {nombresSoloEfectivo.join(', ')} {nombresSoloEfectivo.length > 1 ? 'se pagan' : 'se paga'} solo en efectivo.
                        </strong>
                        <p>Por eso este pedido se paga en efectivo. Si querés pagar de otra forma, sacá la promo del carrito.</p>
                      </div>
                    ) : null}

                    {orderForm.deliveryType === 'delivery' ? (
                      <>
                        <label className="checkout-field">
                          <span>Dirección de entrega</span>
                          <input
                            value={orderForm.address}
                            onChange={(event) => updateOrderForm('address', event.target.value)}
                            placeholder="Calle 123"
                            readOnly={Boolean(demo)}
                            required={orderForm.deliveryType === 'delivery'}
                          />
                        </label>

                        {checkoutCapta ? (
                          <label className="checkout-field">
                            <span>Entre calles</span>
                            <input
                              value={entreCalles}
                              onChange={(event) => setEntreCalles(event.target.value)}
                              placeholder="Ej. Moreno y Rivadavia"
                              maxLength={120}
                            />
                          </label>
                        ) : null}

                        {/* Como en las apps de delivery: detecta la ubicacion y
                            el cliente acomoda el pin en su puerta. */}
                        {!demo ? <div className="checkout-ubicacion">
                          <button
                            type="button"
                            className="checkout-ubicacion-boton"
                            onClick={() => setMapaUbicacion({ detectar: !ubicacionElegida })}
                          >
                            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2">
                              <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" strokeLinejoin="round" />
                              <circle cx="12" cy="9.5" r="2.5" />
                            </svg>
                            {ubicacionElegida ? 'Ajustar en el mapa' : 'Detectar mi ubicación'}
                          </button>
                          {ubicacionElegida ? (
                            <span className="checkout-ubicacion-estado ok">
                              Ubicación marcada en el mapa ·{' '}
                              <button type="button" className="checkout-ubicacion-quitar" onClick={handleQuitarUbicacion}>
                                Quitar
                              </button>
                            </span>
                          ) : (
                            <span className="checkout-ubicacion-estado">Marcá tu puerta en el mapa y el repartidor llega directo.</span>
                          )}
                        </div> : null}
                        {mapaUbicacion ? (
                          <UbicacionEnMapa
                            accountId={accountId}
                            inicial={ubicacionElegida}
                            centroLocal={menu?.localLocation}
                            detectarAlAbrir={mapaUbicacion.detectar}
                            onConfirmar={handleConfirmarUbicacion}
                            onCerrar={cerrarMapaUbicacion}
                          />
                        ) : null}

                        {!checkoutCapta && (!hideNeighborhoodField || (deliveryCity && !ocultarCiudadDelLocal)) ? (
                          <div className="checkout-grid">
                            {!hideNeighborhoodField ? (
                              <label className="checkout-field">
                                <span>Barrio</span>
                                <input
                                  value={orderForm.neighborhood}
                                  onChange={(event) => updateOrderForm('neighborhood', event.target.value)}
                                  placeholder="Barrio"
                                  readOnly={Boolean(demo)}
                                />
                              </label>
                            ) : null}
                            {deliveryCity && !ocultarCiudadDelLocal ? (
                              <div className="checkout-city-note">
                                <span>Ciudad del local</span>
                                <strong>{deliveryProvince ? `${deliveryCity}, ${deliveryProvince}` : deliveryCity}</strong>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                        {deliveryZonesEnabled ? (
                          <div className={`delivery-zone-feedback ${deliveryQuote?.allowed ? 'success' : 'error'}`}>
                            <strong>
                              {deliveryQuoteStatus === 'checking'
                                ? 'Calculando zona de entrega...'
                                : deliveryQuote?.allowed
                                  ? `${deliveryQuote.zone?.name || 'Zona habilitada'} - ${menu?.envioGratis || llegoAlEnvioGratis ? 'Envío gratis' : `Envio ${formatPrice(Number(deliveryQuote.fee || 0), currencySymbol)}`}`
                                  : deliveryQuote?.message || 'Ingresá tu dirección para validar el área de entrega.'}
                            </strong>
                            <span>
                              {deliveryQuote?.allowed
                                ? 'El pedido esta dentro del area de entrega.'
                                : 'Si queda fuera de zona, podés elegir retiro por el local.'}
                            </span>
                            {deliveryQuote?.allowed && deliveryQuote?.zonaDudosa && !ubicacionElegida ? (
                              <span className="delivery-zone-duda">
                                No encontramos tu altura exacta en el mapa: puede ser{' '}
                                {(deliveryQuote.zonaDudosa.posibles || []).map((z) => z.name).join(' o ')}.{' '}
                                <button type="button" onClick={() => setMapaUbicacion({ detectar: true })}>
                                  Marcá tu puerta en el mapa
                                </button>{' '}
                                para pagar el envío justo.
                              </span>
                            ) : null}
                            {deliveryQuote?.needsConfirmation && Array.isArray(deliveryQuote.candidates) && deliveryQuote.candidates.length > 0 ? (
                              <div className="delivery-address-options">
                                {deliveryQuote.candidates.map((candidate) => (
                                  <button
                                    type="button"
                                    key={candidate.id}
                                    onClick={() => handleSelectDeliveryCandidate(candidate)}
                                  >
                                    <span>{candidate.label}</span>
                                    <small>
                                      {candidate.allowed
                                        ? `${candidate.zone?.name || 'Zona habilitada'} - ${menu?.envioGratis || llegoAlEnvioGratis ? 'Envío gratis' : formatPrice(Number(candidate.fee || 0), currencySymbol)}`
                                        : 'Fuera del area'}
                                    </small>
                                  </button>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </>
                    ) : null}

                  </>
                ) : null}

                {hasOrderItems && vistaCapta ? resumenCapta : null}
                {hayDatosGuardados(datosGuardados) ? (
                  <p className="checkout-datos-guardados">
                    <span>Completamos tus datos del último pedido.</span>
                    <button type="button" onClick={handleOlvidarDatos}>
                      Borrarlos
                    </button>
                  </p>
                ) : null}

                <label className="checkout-field">
                  <span>Nombre</span>
                  <input
                    value={orderForm.name}
                    onChange={(event) => updateOrderForm('name', event.target.value)}
                    placeholder="Tu nombre"
                    readOnly={Boolean(demo)}
                    required
                  />
                </label>

                <label className="checkout-field">
                  {/* En la mesa es opcional: solo sirve para mandarle el detalle por WhatsApp. */}
                  <span>{isTableOrder ? 'Celular (opcional)' : 'Celular (con característica)'}</span>
                  <input
                    value={orderForm.phone}
                    onChange={(event) => updateOrderForm('phone', event.target.value)}
                    placeholder={isTableOrder ? 'Si querés el detalle por WhatsApp' : 'Ej: 2346 587122'}
                    inputMode="tel"
                    autoComplete="tel"
                    readOnly={Boolean(demo)}
                    required={!isTableOrder}
                  />
                </label>

                {/* Un solo campo para los dos descuentos con codigo: el cupon de Capta (lo paga
                    Capta; solo si el cliente entro desde la app) y el codigo de una campaña del
                    local (uno por cliente, un solo uso; solo si el local tiene codigos dando
                    vueltas o el cliente llego con uno en el link). */}
                {(desdeLaVitrina || menu?.tieneCodigosDescuento || cuponSolicitado) && !isTableOrder && hasOrderItems ? (
                  <div className="capta-cupon-checkout">
                    {desdeLaVitrina ? <p className="capta-puntos-checkout-nota">{MENSAJE_BENEFICIOS_NO_ACUMULABLES}</p> : null}
                    <div className="capta-cupon-cabecera">
                      <span>{desdeLaVitrina ? 'Cupón o código de descuento' : 'Código de descuento'}</span>
                    </div>
                    {cuponSolicitado ? (
                      <>
                      <div className="capta-cupon-aplicado" aria-live="polite">
                        <span>
                          <strong>{cuponAplicado?.codigo || cuponSolicitado}</strong>
                          <small className={tienePromoLanzamiento ? 'capta-cupon-error' : undefined}>
                            {tienePromoLanzamiento ? MENSAJE_LANZAMIENTO_NO_ACUMULABLE : cuponAplicado
                              ? `${cuponAplicado.titulo} · −${formatPrice(cuponAplicado.pesos, currencySymbol)}`
                              : resultadoActual?.datos?.motivo || (cuponProbando
                                ? 'Validando beneficio…'
                                : 'Completá el celular y la entrega para usarlo.')}
                          </small>
                        </span>
                        <button type="button" onClick={() => elegirCupon('')}>
                          Quitar
                        </button>
                      </div>
                      {desdeLaVitrina && celularDelPedido && !celularVerificado ? (
                        <VerificarCelular telefono={celularDelPedido} tokenPendiente={sesionCapta?.token} onVerificado={setSesionCapta} />
                      ) : null}
                      </>
                    ) : (
                      <>
                        <div className="capta-cupon-fila">
                          <input
                            value={cuponTexto}
                            onChange={(event) => setCuponTexto(event.target.value.toUpperCase())}
                            placeholder={desdeLaVitrina ? 'Tengo un cupón' : 'Tengo un código'}
                            maxLength={24}
                            autoCapitalize="characters"
                            autoComplete="off"
                            aria-label="Código de descuento"
                            disabled={tienePromoLanzamiento}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') {
                                event.preventDefault()
                                elegirCupon(cuponTexto.trim())
                              }
                            }}
                          />
                          <button
                            type="button"
                            disabled={tienePromoLanzamiento || !cuponTexto.trim() || cuponProbando}
                            onClick={() => elegirCupon(cuponTexto.trim())}
                          >
                            {cuponProbando ? '…' : 'Aplicar'}
                          </button>
                        </div>
                        {cuponesAlAlcance.length ? (
                          <div className="capta-cupon-chips">
                            {cuponesAlAlcance.map((c) => (
                              <button key={c.codigo} type="button" onClick={() => elegirCupon(c.codigo)}
                                disabled={tienePromoLanzamiento}
                                title={tienePromoLanzamiento ? MENSAJE_LANZAMIENTO_NO_ACUMULABLE : undefined}>
                                <b>{c.texto}</b>
                                <span>{c.propio ? 'Tuyo · ' : ''}{c.codigo}</span>
                                {tienePromoLanzamiento ? <small>No acumulable con lanzamiento</small> : null}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                ) : null}

                {tienePromoLanzamiento ? <p className="capta-puntos-checkout-nota" role="status">{MENSAJE_LANZAMIENTO_NO_ACUMULABLE}</p> : null}

                {/* Los puntos de Capta Delivery. Aparecen solo si el cliente
                    entro desde la app y tiene algo para usar. */}
                {puntosCapta && puntosParaMostrar > 0 ? (
                  <div className={`capta-puntos-checkout${canjeCapta.pesos > 0 ? '' : ' capta-puntos-checkout-sin-canje'}`}>
                    <div className="capta-puntos-checkout-cabecera">
                      <span className="capta-puntos-checkout-marca">Puntos Capta</span>
                      <strong>
                        {puntosParaMostrar} {puntosParaMostrar === 1 ? 'punto' : 'puntos'}
                        <small> · {formatPrice(puntosParaMostrar * (puntosCapta.config?.valorDelPunto || 0), currencySymbol)}</small>
                      </strong>
                    </div>

                    {canjeCapta.pesos > 0 && !celularVerificado ? (
                      <VerificarCelular
                        key={celularDelPedido}
                        telefono={celularDelPedido}
                        tokenPendiente={sesionCapta?.token}
                        onVerificado={(sesion) => {
                          setSesionCapta(sesion)
                          elegirCupon('')
                          setRewardRedemptions([])
                          setUsarPuntosCapta(true)
                        }}
                      />
                    ) : canjeCapta.pesos > 0 ? (
                      <>
                        <label className="capta-puntos-checkout-usar">
                          <input
                            type="checkbox"
                            checked={usarPuntosCapta}
                            onChange={(event) => {
                              if (event.target.checked) {
                                elegirCupon('')
                                setRewardRedemptions([])
                              }
                              setUsarPuntosCapta(event.target.checked)
                            }}
                          />
                          <span>
                            Usar {formatPrice(canjeCapta.pesos, currencySymbol)} en este pedido
                          </span>
                        </label>
                        {porQueNoEntraTodo(canjeCapta.motivo, puntosCapta.config) ? (
                          <p className="capta-puntos-checkout-nota">
                            {porQueNoEntraTodo(canjeCapta.motivo, puntosCapta.config)}
                          </p>
                        ) : null}
                      </>
                    ) : (
                      <p className="capta-puntos-checkout-nota">
                        {porQueNoEntraTodo(canjeCapta.motivo, puntosCapta.config) ||
                          'En este pedido no se pueden usar.'}
                      </p>
                    )}
                  </div>
                ) : null}

                {!isTableOrder ? (
                  <>
                    {pagoElegido === 'transferencia' && datosDeTransferencia ? (
                      <div className="checkout-transferencia">
                        {/* Lo primero que busca el que va a transferir: cuanto.
                            Es el mismo total del pedido, con envio y recargo. */}
                        <span>Total a transferir</span>
                        <strong className="checkout-transferencia-total">{envioPendiente || beneficioPendiente ? 'Total por confirmar' : formatPrice(orderTotal, currencySymbol)}</strong>
                        {envioPendiente || beneficioPendiente ? (
                          <p>Completá la entrega y los datos para ver el total final antes de transferir.</p>
                        ) : null}
                        <span>Transferí a</span>
                        {datosDeTransferencia.alias ? (
                          <strong>Alias: {datosDeTransferencia.alias}</strong>
                        ) : null}
                        {datosDeTransferencia.cvu ? (
                          <strong>CBU/CVU: {datosDeTransferencia.cvu}</strong>
                        ) : null}
                        {datosDeTransferencia.titular ? (
                          <em>A nombre de {datosDeTransferencia.titular}</em>
                        ) : null}
                        {datosDeTransferencia.banco ? <em>{datosDeTransferencia.banco}</em> : null}
                        {desdeLaVitrina && menu?.pagos?.transferenciaManual ? <p>Confirmá el pedido, transferí y tocá «Ya transferí» en el seguimiento. No necesitás adjuntar comprobante. El local confirmará el pago antes de preparar el pedido.</p> : null}
                        {datosDeTransferencia.instrucciones && !(desdeLaVitrina && menu?.pagos?.transferenciaManual) ? (
                          <p>{datosDeTransferencia.instrucciones}</p>
                        ) : null}
                      </div>
                    ) : null}

                    {!demo ? <label className="checkout-field">
                      <span>Notas</span>
                      <textarea
                        rows="3"
                        value={orderForm.notes}
                        onChange={(event) => updateOrderForm('notes', event.target.value)}
                        placeholder="Aclaraciones del pedido"
                      />
                    </label> : null}
                  </>
                ) : null}

                {checkoutMessage ? <p className={`checkout-message ${checkoutStatus}`}>{checkoutMessage}</p> : null}
                {orderingBlocked ? <p className="checkout-message error">{orderingClosedMessage}</p> : null}
                {lastOrder ? <p className="checkout-message success">{lastOrder.status === 'pendiente_pago' ? 'Último pedido pendiente de pago' : 'Último pedido confirmado'}: #{lastOrder.orderNumber}</p> : null}

                <button
                  type="submit"
                  className="primary-action"
                  disabled={checkoutStatus === 'submitting' || orderingBlocked || deliveryZoneBlocksCheckout || cuponProbando || (vistaCapta && !hasOrderItems)}
                >
                  <span>
                    {demo ? 'Simular pedido' : orderingBlocked
                      ? 'Pedidos cerrados'
                      : checkoutStatus === 'submitting'
                        ? 'Enviando pedido...'
                        : 'Enviar pedido'}
                  </span>
                  <strong>{orderTotalLabel}</strong>
                </button>
              </form>
            </section>
          </div>
        </div>
      ) : null}

      {isCommunityOpen ? (
        <div className="detail-screen" role="presentation" onClick={() => setIsCommunityOpen(false)}>
          <div
            className={`detail-phone ${appClassName}`}
            style={getPresentationStyles(presentation, accountId)}
            onClick={(event) => event.stopPropagation()}
          >
            <section className="checkout-sheet loyalty-sheet kika-community-sheet">
              <div className="checkout-head kika-community-head">
                <button
                  type="button"
                  className="floating-button light"
                  onClick={() => setIsCommunityOpen(false)}
                  aria-label="Cerrar comunidad"
                >
                  <IconBack />
                </button>
                <div className="kika-community-hero">
                  <span className="kika-community-eyebrow">Programa de puntos</span>
                  <h2>{templateId === 'almendra' ? 'Comunidad Almendra' : 'Comunidad Kika'}</h2>
                  <p>
                    {templateId === 'almendra'
                      ? 'Sumate gratis, acumulá puntos con cada compra y canjealos por premios y experiencias.'
                      : 'Sumate gratis, acumulá puntos con cada compra y canjealos por beneficios pensados para vos.'}
                  </p>
                  <div className="kika-community-score">
                    <strong>1 compra</strong>
                    <span>= más puntos para tu próximo mimo</span>
                  </div>
                </div>
              </div>

              <div
                className="kika-community-benefits"
                aria-label={templateId === 'almendra' ? 'Beneficios de Comunidad Almendra' : 'Beneficios de Comunidad Kika'}
              >
                <article>
                  <IconAward />
                  <div>
                    <strong>Sumás puntos</strong>
                    <span>Cada pedido te acerca a nuevas recompensas.</span>
                  </div>
                </article>
                <article>
                  <IconHeart />
                  <div>
                    <strong>Beneficios exclusivos</strong>
                    <span>Promos, regalos y sorpresas para la comunidad.</span>
                  </div>
                </article>
                <article>
                  <IconSpark />
                  <div>
                    <strong>Cumple especial</strong>
                    <span>Tu fecha nos ayuda a prepararte algo lindo.</span>
                  </div>
                </article>
              </div>

              <form className="checkout-form loyalty-form kika-community-form" onSubmit={handleJoinCommunity}>
                <div className="kika-community-form-title">
                  <strong>Dejanos tus datos</strong>
                  <span>Solo necesitamos esto para activar tu cuenta.</span>
                </div>

                <label className="checkout-field">
                  <span>Nombre</span>
                  <input
                    value={communityForm.name}
                    onChange={(event) => updateCommunityForm('name', event.target.value)}
                    placeholder="Tu nombre"
                    autoComplete="given-name"
                    required
                  />
                </label>

                <label className="checkout-field">
                  <span>Fecha de nacimiento</span>
                  <input
                    type="date"
                    value={communityForm.birthDate}
                    onChange={(event) => updateCommunityForm('birthDate', event.target.value)}
                    required
                  />
                </label>

                <label className="checkout-field">
                  <span>Celular</span>
                  <input
                    value={communityForm.phone}
                    onChange={(event) => updateCommunityForm('phone', event.target.value)}
                    placeholder="549..."
                    inputMode="tel"
                    autoComplete="tel"
                    required
                  />
                </label>

                {communityMessage ? (
                  <p className={`checkout-message ${communityStatus}`}>{communityMessage}</p>
                ) : null}

                <button
                  type="submit"
                  className="primary-action"
                  disabled={communityStatus === 'loading'}
                >
                  <span>{communityStatus === 'loading' ? 'Sumando...' : 'Sumarme'}</span>
                  <strong>
                    <IconAward />
                  </strong>
                </button>
              </form>
            </section>
          </div>
        </div>
      ) : null}

      {isLoyaltyOpen ? (
        <div className="detail-screen" role="presentation" onClick={() => setIsLoyaltyOpen(false)}>
          <div
            className={`detail-phone ${appClassName}`}
            style={getPresentationStyles(presentation, accountId)}
            onClick={(event) => event.stopPropagation()}
          >
            <section className="checkout-sheet loyalty-sheet">
              {templateId === 'pizzeria' && loyaltyStatus !== 'ready' ? (
                <div className="lp-entrada">
                  <button
                    type="button"
                    className="floating-button light lp-entrada-volver"
                    onClick={() => setIsLoyaltyOpen(false)}
                    aria-label="Cerrar puntos"
                  >
                    <IconBack />
                  </button>
                  <div className="lp-entrada-hero">
                    <span className="lp-entrada-icono"><IconAward /></span>
                    <h2>Mis {pointsName}</h2>
                    <p>Sumás con cada compra y los canjeás por premios.</p>
                  </div>
                  <ol className="lp-entrada-pasos">
                    <li>
                      <b>1</b>
                      <span>Pedís como siempre</span>
                    </li>
                    <li>
                      <b>2</b>
                      <span>
                        {loyaltySettings?.pointsPerStep && loyaltySettings?.spendAmountStep
                          ? `Sumás ${loyaltySettings.pointsPerStep} ${pointsName} por cada ${formatPrice(loyaltySettings.spendAmountStep, currencySymbol)}`
                          : `Sumás ${pointsName} con cada compra`}
                      </span>
                    </li>
                    <li>
                      <b>3</b>
                      <span>Canjeás por comida y descuentos</span>
                    </li>
                  </ol>
                  <form className="lp-entrada-form" onSubmit={handleCheckLoyalty}>
                    <label htmlFor="lp-celular">Tu celular</label>
                    <div className="lp-entrada-campo">
                      <span aria-hidden="true">+54 9</span>
                      <input
                        id="lp-celular"
                        value={loyaltyPhone}
                        onChange={(event) => setLoyaltyPhone(event.target.value)}
                        placeholder="2346 123456"
                        inputMode="tel"
                        autoComplete="tel"
                        required
                      />
                    </div>
                    <small>Con el número que usás para pedir. Sin 0 ni 15.</small>
                    {loyaltyMessage ? (
                      <p className={`lp-entrada-error${loyaltyStatus === 'error' ? ' es-error' : ''}`} role="alert">{loyaltyMessage}</p>
                    ) : null}
                    <button type="submit" className="lp-entrada-boton" disabled={loyaltyStatus === 'loading'}>
                      {loyaltyStatus === 'loading' ? 'Consultando...' : 'Ver mis puntos'}
                    </button>
                  </form>
                </div>
              ) : (
                <>
              <div className="checkout-head">
                <button
                  type="button"
                  className="floating-button light"
                  onClick={() => setIsLoyaltyOpen(false)}
                  aria-label="Cerrar puntos"
                >
                  <IconBack />
                </button>
                <div>
                  <h2>
                    {templateId === 'kika'
                      ? 'Premios Kika'
                      : templateId === 'almendra'
                        ? 'Premios Almendra'
                        : 'Mis puntos'}
                  </h2>
                  <p>
                    {templateId === 'kika' || templateId === 'almendra'
                      ? 'Ingresá tu celular, consultá tus puntos y canjeá premios disponibles.'
                      : 'Ingresa tu celular y consulta el saldo acumulado en este menu.'}
                  </p>
                </div>
              </div>

              <form className="checkout-form loyalty-form" onSubmit={handleCheckLoyalty}>
                <label className="checkout-field">
                  <span>Celular</span>
                  <input
                    value={loyaltyPhone}
                    onChange={(event) => setLoyaltyPhone(event.target.value)}
                    placeholder="549..."
                    inputMode="tel"
                    required
                  />
                </label>

                {loyaltyMessage ? (
                  <p className={`checkout-message ${loyaltyStatus}`}>{loyaltyMessage}</p>
                ) : null}

                <button
                  type="submit"
                  className="primary-action"
                  disabled={loyaltyStatus === 'loading'}
                >
                  <span>
                    {loyaltyStatus === 'loading'
                      ? 'Consultando...'
                      : templateId === 'kika' || templateId === 'almendra'
                        ? 'Ver premios'
                        : 'Consultar puntos'}
                  </span>
                  <strong>
                    <IconAward />
                  </strong>
                </button>
              </form>
                </>
              )}

              {loyaltyStatus === 'ready' && loyaltyData ? (
                <div className="loyalty-result">
                  {loyaltyData.settings?.enabled ? (
                    <>
                      <div className="loyalty-balance-card">
                        <span>Saldo disponible</span>
                        <strong>
                          {loyaltyData.balance ?? 0} {loyaltyData.settings?.pointsName ?? 'puntos'}
                        </strong>
                        <small>
                          {loyaltyData.customer
                            ? `Numero asociado: ${loyaltyData.customer.phone}`
                            : 'Todavía no había puntos asociados a este número.'}
                        </small>
                      </div>

                      {renderLoyaltyCustomerProfile()}

                      {loyaltyData.rewards?.length ? (
                        <section className="cart-panel">
                          <div className="section-heading compact">
                            <h2>{templateId === 'kika' || templateId === 'almendra' ? 'Premios para canjear' : 'Canjes disponibles'}</h2>
                          </div>
                          <div className="loyalty-reward-list">
                            {loyaltyData.rewards.map((reward) => {
                              const selectedReward = rewardRedemptions.find(
                                (line) => line.rewardId === reward.id,
                              )
                              const isDiscountReward = reward.rewardType === 'discount'
                              const selectedPoints =
                                redemptionPointsTotal - (selectedReward?.pointsCost ?? 0) * (selectedReward?.quantity ?? 0)
                              const canAdd =
                                reward.redeemable &&
                                (!isDiscountReward || !selectedReward) &&
                                selectedPoints +
                                  (selectedReward?.pointsCost ?? reward.pointsCost) *
                                    ((selectedReward?.quantity ?? 0) + 1) <=
                                  (loyaltyData.balance ?? 0)

                              return (
                                <article
                                  key={reward.id}
                                  className={`loyalty-reward-card ${reward.redeemable ? 'redeemable' : ''}`}
                                >
                                  {renderRewardMedia(reward)}
                                  <div>
                                    <strong>{reward.title}</strong>
                                    <span>
                                      {reward.rewardType === 'discount'
                                        ? `${reward.discountType === 'fixed'
                                            ? formatPrice(reward.discountValue, currencySymbol)
                                            : `${reward.discountValue}%`} OFF · ${reward.pointsCost} ${loyaltyData.settings?.pointsName ?? 'puntos'}`
                                        : `${reward.pointsCost} ${loyaltyData.settings?.pointsName ?? 'puntos'}`}
                                    </span>
                                    {selectedReward ? (
                                      <em>{selectedReward.quantity} en tu pedido</em>
                                    ) : null}
                                  </div>
                                  <button
                                    type="button"
                                    className="loyalty-reward-action"
                                    disabled={!canAdd}
                                    onClick={() => handleAddRewardRedemption(reward)}
                                  >
                                    {canAdd ? 'Canjear' : 'Sin puntos'}
                                  </button>
                                </article>
                              )
                            })}
                          </div>
                        </section>
                      ) : (
                        <p className="loyalty-empty">Este restaurante todavia no cargo productos para canjear.</p>
                      )}
                    </>
                  ) : (
                    <div className="loyalty-balance-card">
                      <span>Programa de puntos</span>
                      <strong>No activo</strong>
                      <small>Este restaurante todavia no habilito puntos para clientes.</small>
                    </div>
                  )}
                </div>
              ) : null}
            </section>
          </div>
        </div>
      ) : null}

      {/* La tarjeta se cobra ANTES de la confirmacion: el pedido ya esta hecho,
          pero mostrarle "listo" a alguien que todavia no pago es mentirle. */}
      {/* Las variables del tema VAN en el overlay: se dibuja fuera de la
          pantalla del menu, asi que sin esto cada var(--theme-*) caia en su
          valor de reserva —el rosa de la heladeria para la que se hizo la
          plantilla— y la confirmacion salia de otra marca. */}
      {pagoConTarjeta ? (
        <div className="confirmation-overlay" role="presentation" style={getPresentationStyles(presentation, accountId)}>
          <div className={`confirmation-card confirmation-card-${templateId} pago-tarjeta-card`}>
            <h2>Pagá con tu tarjeta</h2>
            <p className="pago-tarjeta-monto">{formatPrice(pagoConTarjeta.total, currencySymbol)}</p>
            <PagoTarjeta
              publicKey={pagoConTarjeta.publicKey}
              accountId={accountId}
              orderId={pagoConTarjeta.orderId}
              total={pagoConTarjeta.total}
              email={pagoConTarjeta.email}
              linkDeMercadoPago={pagoConTarjeta.link}
              onAprobado={() => {
                setPagoConTarjeta(null)
                if (checkoutConSeguimiento) {
                  abrirSeguimientoDelPedido({ id: pagoConTarjeta.orderId, trackingToken: lastOrder?.trackingToken })
                } else {
                  setShowConfirmation(true)
                }
              }}
              // Cerrar sin pagar NO confirma: antes mostraba "pedido confirmado"
              // a alguien que no habia pagado. El pedido sigue esperando el pago
              // y el local todavia no lo ve.
              onCerrar={() => {
                setEsperandoPago({
                  orderId: pagoConTarjeta.orderId,
                  orderNumber: pagoConTarjeta.orderNumber ?? lastOrder?.orderNumber ?? null,
                  link: pagoConTarjeta.link || null,
                })
                setPagoConTarjeta(null)
              }}
            />
          </div>
        </div>
      ) : null}

      {/* FALTA EL PAGO. No es una confirmacion: el local todavia no ve el
          pedido. Se ofrece pagar, o revisar si ya pago, sin perder el pedido. */}
      {esperandoPago && !pagoConTarjeta && !showConfirmation ? (
        <div className="confirmation-overlay" role="presentation" style={getPresentationStyles(presentation, accountId)}>
          <div className={`confirmation-card confirmation-card-${templateId} pago-tarjeta-card`}>
            <h2>{esperandoPago.recienHecho ? 'Pagá tu pedido' : 'Falta el pago'}</h2>
            <p>
              {esperandoPago.recienHecho
                ? `${esperandoPago.orderNumber ? `Tu pedido #${esperandoPago.orderNumber}` : 'Tu pedido'} se confirma cuando pagás. Si Mercado Pago no se abrió solo, tocá el botón.`
                : `${esperandoPago.orderNumber ? `Tu pedido #${esperandoPago.orderNumber}` : 'Tu pedido'} queda esperando el pago. El local lo recibe apenas se acredita.`}
            </p>
            <div className="pago-tarjeta">
              {esperandoPago.link ? (
                <a className="pago-tarjeta-accion" href={esperandoPago.link}>Pagar con Mercado Pago</a>
              ) : null}
              <button
                type="button"
                className="pago-tarjeta-accion"
                disabled={Boolean(esperandoPago.verificando)}
                onClick={async () => {
                  const actual = esperandoPago
                  setEsperandoPago({ ...actual, verificando: true, aviso: '' })
                  try {
                    const respuesta = await fetch(
                      `/api/accounts/${encodeURIComponent(accountId)}/pago?pedido=${encodeURIComponent(actual.orderId)}`,
                    )
                    const data = await respuesta.json().catch(() => null)
                    if (respuesta.ok && data?.pagado) {
                      let guardado = null
                      try {
                        guardado = JSON.parse(window.sessionStorage.getItem('capta:pedido-en-pago') || 'null')
                        window.sessionStorage.removeItem('capta:pedido-en-pago')
                      } catch {
                        guardado = null
                      }
                      setEsperandoPago(null)
                      if (checkoutConSeguimiento) {
                        const orden = lastOrder?.id === actual.orderId ? lastOrder : guardado
                        abrirSeguimientoDelPedido({ id: actual.orderId, trackingToken: orden?.id === actual.orderId ? orden.trackingToken : null })
                        return
                      }
                      setLastOrder((anterior) =>
                        anterior?.id === actual.orderId
                          ? anterior
                          : guardado?.id === actual.orderId
                            ? guardado
                            : { id: actual.orderId, orderNumber: data.orderNumber ?? actual.orderNumber, total: 0 },
                      )
                      setShowConfirmation(true)
                    } else {
                      setEsperandoPago({
                        ...actual,
                        verificando: false,
                        aviso: 'Todavía no se acreditó. Si ya pagaste, puede tardar unos minutos.',
                      })
                    }
                  } catch {
                    setEsperandoPago({ ...actual, verificando: false, aviso: 'No pudimos revisar el pago. Probá de nuevo.' })
                  }
                }}
              >
                {esperandoPago.verificando ? 'Revisando…' : 'Ya pagué, revisar'}
              </button>
              {esperandoPago.aviso ? <p className="pago-tarjeta-cargando">{esperandoPago.aviso}</p> : null}
              <button type="button" className="pago-tarjeta-secundario" onClick={() => setEsperandoPago(null)}>
                Volver al menú
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showConfirmation && lastOrder ? (
        <div
          className="confirmation-overlay"
          role="presentation"
          style={getPresentationStyles(presentation, accountId)}
        >
          <div
            className={`confirmation-card confirmation-card-${templateId}${
              marcaConfirmacionPropia ? ' confirmation-card-marca-propia' : ''
            }${presentation.theme?.modoKiosco && presentation.theme?.temaClaro ? ' confirmation-card-claro' : ''}`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="confirmation-hero" aria-hidden="true">
              {templateId === 'gelato' && configHeladeria.logo ? (
                /* Con el sello del local no hace falta nada mas: la foto de
                   bocha y la banda de arriba son el arte de la heladeria para
                   la que se hizo la plantilla, no de este local. */
                <div className="confirmation-gelato-top confirmation-gelato-top-sello">
                  <img className="confirmation-gelato-logo" src={configHeladeria.logo} alt="" />
                  <span className="confirmation-gelato-pill">Pedido enviado</span>
                </div>
              ) : templateId === 'gelato' && marcaConfirmacionPropia ? (
                /* La heladeria tiene SU marca: va esa. La foto de la bocha y
                   la banda de arriba son el arte de la heladeria para la que
                   se dibujo la plantilla, no de este local (Troka). */
                <div className="confirmation-gelato-top confirmation-gelato-top-sello">
                  {marcaConfirmacionLogo ? (
                    <img className="confirmation-gelato-logo" src={marcaConfirmacionLogo} alt="" />
                  ) : (
                    <strong className="confirmation-gelato-wordmark">{marcaConfirmacionNombre}</strong>
                  )}
                  <span className="confirmation-gelato-pill">Pedido enviado</span>
                </div>
              ) : templateId === 'gelato' ? (
                <div className="confirmation-gelato-top">
                  {presentation.theme?.logoImage ? (<img className="confirmation-gelato-brand" src={presentation.theme.logoImage} alt="" />) : null}
                  <span className="confirmation-gelato-pill">Pedido enviado</span>
                  <img className="confirmation-gelato-scoop" src="/gelato/flavor-fresa.png" alt="" />
                </div>
              ) : templateId === 'burger' ? (
                <div className="confirmation-burger-top">
                  {marcaConfirmacionLogo ? (
                    /* El local tiene su marca: "BRASA" es la de la plantilla. */
                    <img
                      className="confirmation-burger-logo"
                      src={marcaConfirmacionLogo}
                      alt={marcaConfirmacionNombre || 'Logo del local'}
                    />
                  ) : (
                    <>
                      <span className="confirmation-burger-flame">
                        <IconFlame />
                      </span>
                      <strong>{marcaConfirmacionNombre || 'BRASA'}</strong>
                      <small>{marcaConfirmacionNombre ? 'Pedido confirmado' : 'Pedido al fuego'}</small>
                    </>
                  )}
                </div>
              ) : templateId === 'pizzeria' ? (
                <div className="confirmation-pizzeria-top">
                  {marcaConfirmacionLogo ? (
                    /* El local tiene su marca: la de la plantilla es de otro. */
                    <img
                      className="confirmation-pizzeria-logo"
                      src={marcaConfirmacionLogo}
                      alt={marcaConfirmacionNombre || 'Logo del local'}
                    />
                  ) : (
                    <>
                      <span className="confirmation-pizzeria-oven">
                        <IconPizzaOutline />
                      </span>
                      <strong>{marcaConfirmacionNombre || 'LA BUONA'}</strong>
                      <small>{marcaConfirmacionNombre ? 'Pedido confirmado' : 'Pedido al horno'}</small>
                    </>
                  )}
                </div>
              ) : templateId === 'sabor-pampa' && presentation.theme?.modoKiosco ? null : templateId === 'sabor-pampa' ? (
                <div className="confirmation-pampa-top">
                  {/* El local que tiene marca propia ve la SUYA. Esta plantilla
                      la heredan otros negocios (Chicha), y les decia "sabor a
                      pampa" al confirmar el pedido. */}
                  {marcaConfirmacionLogo ? (
                    <img
                      className="confirmation-pampa-logo"
                      src={marcaConfirmacionLogo}
                      alt={marcaConfirmacionNombre || 'Logo del local'}
                    />
                  ) : (
                    <span className="confirmation-pampa-seal">
                      {presentation.theme?.modoKiosco ? <IconCart /> : <IconEmpanada />}
                    </span>
                  )}
                  <div>
                    <strong>{marcaConfirmacionNombre || 'sabor a pampa'}</strong>
                    <small>{marcaConfirmacionNombre ? 'Pedido confirmado' : 'Pedido casero confirmado'}</small>
                  </div>
                </div>
              ) : templateId === 'kika' || templateId === 'almendra' ? (
                <div className="confirmation-kika-top">
                  <span className="confirmation-kika-seal">
                    {templateId === 'almendra' ? <IconAlmendraMark /> : <IconKikaCup />}
                  </span>
                  <div>
                    <strong>{templateId === 'almendra' ? 'ALMENDRA' : 'KIKA'}</strong>
                    <small>Pedido recibido en mesa</small>
                  </div>
                </div>
              ) : (
                <div className="confirmation-ticket">
                  <span className="confirmation-ticket-dot confirmation-ticket-dot-left" />
                  <span className="confirmation-ticket-dot confirmation-ticket-dot-right" />
                  <div className="confirmation-ticket-mark">
                    <span className="confirmation-ticket-mark-line" />
                    <span className="confirmation-ticket-mark-line confirmation-ticket-mark-line-short" />
                  </div>
                  <span className="confirmation-ticket-status">Confirmado</span>
                </div>
              )}
            </div>
            <span className="confirmation-kicker">
              {pedidoEnLaMesa
                ? 'Pedido en la mesa'
                : templateId === 'gelato'
                ? 'Listo para preparar'
                : templateId === 'burger'
                  ? (marcaConfirmacionPropia ? 'Pedido enviado' : 'Hecho a la parrilla')
                  : templateId === 'pizzeria'
                    ? (marcaConfirmacionPropia ? 'Pedido enviado' : 'Directo al horno')
                    : templateId === 'sabor-pampa'
                      ? (presentation.theme?.modoKiosco ? 'Pedido recibido' : 'Listo para preparar')
                      : templateId === 'kika' || templateId === 'almendra'
                        ? 'Pedido en el local'
                      : 'Pedido enviado'}
            </span>
            <h3>
              {pedidoEnLaMesa || templateId === 'kika' || templateId === 'almendra' || lastOrder.status === 'por_aceptar'
                ? `Pedido #${lastOrder.orderNumber} recibido`
                : `Pedido #${lastOrder.orderNumber} confirmado`}
            </h3>
            <p>
              {/* El local tiene que aceptarlo: la confirmacion con la demora le
                  llega por WhatsApp cuando lo acepta. */}
              {lastOrder.status === 'por_aceptar'
                ? (pedidoEnLaMesa
                    ? 'El local está revisando tu pedido. Enseguida lo empiezan a preparar.'
                    : enLaApp() ? 'El local está revisando tu pedido. Te avisamos con una notificación cuando lo acepte.' : 'El local está revisando tu pedido. En unos minutos te confirmamos por WhatsApp con la demora.')
                : pedidoEnLaMesa
                ? `¡Listo! Tu pedido ya está en la cocina y te lo llevamos a ${aLaMesa}. La cuenta la pagás al final.`
                : templateId === 'sabor-pampa'
                ? (presentation.theme?.modoKiosco
                    ? 'Ya recibimos tu pedido. Te avisamos por WhatsApp cuando esté listo.'
                    : marcaConfirmacionPropia
                    ? 'Ya recibimos tu pedido. Lo preparamos y te contactamos para coordinarlo.'
                    : 'Ya recibimos tu pedido. Lo preparamos con el sabor de casa y te contactamos para coordinarlo.')
                : templateId === 'kika' || templateId === 'almendra'
                  ? 'Gracias. Tu pedido ya quedó registrado para prepararlo en el local.'
                : enLaApp() ? 'Ya recibimos tu pedido. Te avisamos con una notificación cuando cambie.' : 'Ya recibimos tu pedido y vamos a seguir informandote por WhatsApp.'}
            </p>
            {lastOrder.programado?.texto ? (
              <p className="confirmation-programado">
                Programado para <strong>{lastOrder.programado.texto}</strong>. El local lo prepara para esa hora.
              </p>
            ) : null}
            <div className="confirmation-meta">
              <div>
                <span>Total</span>
                <strong>{formatPrice(lastOrder.total ?? 0, currencySymbol)}</strong>
              </div>
              {pedidoEnLaMesa ? (
                <div>
                  <span>Mesa</span>
                  <strong>{mesaDelPedido ? mesaDelPedido.replace(/^mesa\s*/i, '') || mesaDelPedido : 'La tuya'}</strong>
                </div>
              ) : templateId === 'kika' || templateId === 'almendra' ? (
                <div>
                  <span>Modalidad</span>
                  <strong>Mesa</strong>
                </div>
              ) : (
                <div>
                  <span>WhatsApp</span>
                  <strong>{buildWhatsappNumberPreview(lastOrder.customer?.phone)}</strong>
                </div>
              )}
            </div>
            {/* Lo que se pidio. En la heladeria el detalle son los gustos de
                cada pote: es lo que el cliente quiere revisar antes de cerrar
                la pantalla, y lo unico que no puede volver a mirar despues. */}
            {templateId === 'gelato' && lastOrder.lineas?.length ? (
              <ul className="confirmation-lineas">
                {lastOrder.lineas.map((linea, i) => (
                  <li key={`${linea.nombre}-${i}`}>
                    <strong>
                      {linea.cantidad > 1 ? `${linea.cantidad}x ` : ''}
                      {linea.nombre}
                    </strong>
                    {linea.detalle ? <span>{linea.detalle}</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {lastOrder.loyalty?.enabled ? (
              <div className="confirmation-meta confirmation-meta-loyalty">
                <div>
                  <span>Ganaste</span>
                  <strong>
                    {lastOrder.loyalty.pointsEarned ?? 0} {lastOrder.loyalty.pointsName || 'puntos'}
                  </strong>
                </div>
                <div>
                  <span>Saldo actual</span>
                  <strong>
                    {lastOrder.loyalty.balance ?? 0} {lastOrder.loyalty.pointsName || 'puntos'}
                  </strong>
                </div>
              </div>
            ) : null}
            <div className="confirmation-timeline">
              <div className="confirmation-step active">
                <span />
                <div>
                  <strong>Pedido recibido</strong>
                  <small>{pedidoEnLaMesa ? 'Ya le llegó a la cocina.' : 'Ya quedo cargado correctamente.'}</small>
                </div>
              </div>
              <div className="confirmation-step">
                <span />
                <div>
                  <strong>
                    {isTableOrder || templateId === 'kika' || templateId === 'almendra'
                      ? 'En preparación'
                      : lastOrder.entrega === 'retiro'
                        ? 'Lo retirás por el local'
                        : 'Envio por WhatsApp'}
                  </strong>
                  <small>
                    {isTableOrder
                      ? (pedidoEnLaMesa ? `Cuando esté listo te lo llevamos a ${aLaMesa}.` : 'El equipo del local ya recibió tu pedido y lo está preparando.')
                      : templateId === 'kika' || templateId === 'almendra'
                      ? `El equipo de ${templateId === 'almendra' ? 'Almendra' : 'Kika'} lo verá desde el local para prepararlo.`
                      /* Decirle "envio" a alguien que eligio retirar es
                         contarle otro pedido. */
                      : lastOrder.entrega === 'retiro'
                      ? 'Lo dejamos listo y te avisamos cuando lo podés pasar a buscar.'
                      : lastOrder.customerWhatsapp?.url
                      ? 'Se abrio el chat con el pedido listo para enviar.'
                      : 'Te vamos a contactar para coordinar el pedido.'}
                  </small>
                </div>
              </div>
            </div>
            {/* PAGA POR TRANSFERENCIA. El pedido quedo hecho pero la plata no
                esta: aca van el monto, adonde transferir y el paso que falta,
                que es mandar el comprobante. En el carrito ya lo vio, pero al
                confirmar el carrito se cierra y se lo lleva puesto. */}
            {lastOrder.pago === 'transferencia' && datosDeTransferencia ? (
              <div className="confirmation-transferencia">
                <span>Falta transferir</span>
                <strong className="confirmation-transferencia-total">
                  {formatPrice(lastOrder.total ?? 0, currencySymbol)}
                </strong>
                <span>Transferí a</span>
                {datosDeTransferencia.alias ? (
                  <strong className="confirmation-transferencia-dato">
                    Alias: {datosDeTransferencia.alias}
                    <button type="button" onClick={() => copiarDatoDeTransferencia(datosDeTransferencia.alias)}>
                      {datoCopiado === datosDeTransferencia.alias ? 'Copiado' : 'Copiar'}
                    </button>
                  </strong>
                ) : null}
                {datosDeTransferencia.cvu ? (
                  <strong className="confirmation-transferencia-dato">
                    CBU/CVU: {datosDeTransferencia.cvu}
                    <button type="button" onClick={() => copiarDatoDeTransferencia(datosDeTransferencia.cvu)}>
                      {datoCopiado === datosDeTransferencia.cvu ? 'Copiado' : 'Copiar'}
                    </button>
                  </strong>
                ) : null}
                {datosDeTransferencia.titular ? <em>A nombre de {datosDeTransferencia.titular}</em> : null}
                {datosDeTransferencia.banco ? <em>{datosDeTransferencia.banco}</em> : null}
                {datosDeTransferencia.instrucciones ? <p>{datosDeTransferencia.instrucciones}</p> : null}
                {/* El local sin WhatsApp cargado no tiene adonde recibir el
                    comprobante: no se le promete al cliente un chat que no
                    existe (restaurants.phone, en Ajustes > Perfil). */}
                <p className="confirmation-transferencia-paso">
                  {lastOrder.customerWhatsapp?.url ? (
                    <>Cuando transfieras, <strong>mandanos el comprobante por WhatsApp</strong> así confirmamos tu pedido.</>
                  ) : (
                    <>Cuando transfieras, <strong>guardá el comprobante</strong>: te lo vamos a pedir para confirmar el pedido.</>
                  )}
                </p>
              </div>
            ) : null}

            {templateId !== 'kika' && templateId !== 'almendra' && lastOrder.customerWhatsapp?.url ? (
              <button
                type="button"
                className="confirmation-button confirmation-button-secondary"
                onClick={() => openWhatsappOrderChat(lastOrder.customerWhatsapp.url)}
              >
                {lastOrder.pago === 'transferencia' && datosDeTransferencia
                  ? 'Mandar el comprobante por WhatsApp'
                  : 'Abrir WhatsApp otra vez'}
              </button>
            ) : null}
            <button
              type="button"
              className="confirmation-button"
              onClick={() => setShowConfirmation(false)}
            >
              Volver al menu
            </button>
          </div>
        </div>
      ) : null}
    </>
  )
}
