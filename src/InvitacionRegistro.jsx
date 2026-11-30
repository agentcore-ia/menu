// El popup de capta.ar para quien entra SIN cuenta: "tu regalo de bienvenida te espera".
//
// Muestra la ruleta de bienvenida dando vueltas con lo que se puede ganar (si el admin la tiene
// prendida) y deja crear la cuenta ahi mismo, con el celular y el codigo de WhatsApp. Cuando entra,
// el popup se cierra y aparece la ruleta de verdad (RuletaCapta.jsx), lista para girar.
// Si la ruleta esta apagada, invita igual a crear la cuenta por sus beneficios.

import { useEffect, useRef, useState } from 'react'
import { Ingresar } from './CuentaCapta.jsx'
import { Rueda } from './RuletaCapta.jsx'
import { premiosDeLaRueda } from '../shared/invitarRegistro.js'
import './invitacion-registro.css'

function Icono({ nombre }) {
  return (
    <span className="material-symbols-outlined ir-icono" aria-hidden="true">
      {nombre}
    </span>
  )
}

// Papelitos de colores de fondo: posicion, color y demora fijos (no cambian en cada render).
const PAPELITOS = [
  { x: 8, y: 18, c: '#ffd54a', d: 0, r: 20 },
  { x: 20, y: 70, c: '#fff', d: 1.2, r: -30 },
  { x: 30, y: 12, c: '#ffe7d6', d: 2.1, r: 45 },
  { x: 72, y: 14, c: '#fff', d: 0.6, r: -15 },
  { x: 84, y: 62, c: '#ffd54a', d: 1.7, r: 60 },
  { x: 92, y: 26, c: '#ffe7d6', d: 2.6, r: 10 },
  { x: 12, y: 46, c: '#ffb38a', d: 3.1, r: -50 },
  { x: 88, y: 84, c: '#fff', d: 0.3, r: 35 },
]

const VENTAJAS = [
  { icono: 'stars', titulo: 'Sumás puntos', texto: 'en cada pedido' },
  { icono: 'sell', titulo: 'Cupones', texto: 'solo para vos' },
  { icono: 'redeem', titulo: 'Promos de estreno', texto: 'solo estos días' },
]

/**
 * `vidriera`: { activa, gajos, diasValidez } de la ruleta, o null si no hay.
 * `onAhoraNo`: cerro sin crear la cuenta. `onEntro(sesion, nueva)`: ya entro.
 */
export function InvitacionRegistro({ vidriera, onAhoraNo, onEntro }) {
  const [paso, setPaso] = useState('invitar')
  const caja = useRef(null)
  const conRuleta = Boolean(vidriera?.activa && vidriera.gajos?.length > 1)
  const premios = conRuleta ? premiosDeLaRueda(vidriera.gajos) : []

  // Escape cierra, y la pagina de atras no se mueve mientras esta abierto.
  useEffect(() => {
    const tecla = (e) => {
      if (e.key === 'Escape') onAhoraNo()
    }
    window.addEventListener('keydown', tecla)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', tecla)
      document.body.style.overflow = antes
    }
  }, [onAhoraNo])

  // Al invitar, el foco va al boton. Al pasar a crear la cuenta NO se enfoca el celular: en el telefono
  // eso abre el teclado de golpe y tapa la ventana (y los botones de Google/Facebook). Lo abre quien toca.
  useEffect(() => {
    if (paso === 'invitar') caja.current?.querySelector('.ir-principal')?.focus({ preventScroll: true })
    else caja.current?.querySelector('.ir-volver')?.focus({ preventScroll: true })
  }, [paso])

  // Con el teclado abierto, la ventana se acomoda en lo que queda de pantalla (visualViewport) y se
  // esconde la escena de arriba, para que el campo y el boton queden a la vista.
  const fondo = useRef(null)
  const [conTeclado, setConTeclado] = useState(false)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return undefined
    const acomodar = () => {
      const el = fondo.current
      if (!el) return
      const teclado = vv.height < window.innerHeight * 0.8
      setConTeclado(teclado)
      el.style.height = teclado ? `${vv.height}px` : ''
      el.style.top = teclado ? `${vv.offsetTop}px` : ''
      el.style.bottom = teclado ? 'auto' : ''
      if (teclado) {
        const activo = document.activeElement
        if (activo && caja.current?.contains(activo)) activo.scrollIntoView({ block: 'center' })
      }
    }
    vv.addEventListener('resize', acomodar)
    vv.addEventListener('scroll', acomodar)
    return () => {
      vv.removeEventListener('resize', acomodar)
      vv.removeEventListener('scroll', acomodar)
    }
  }, [])

  return (
    <div ref={fondo} className={conTeclado ? 'ir-fondo ir-con-teclado' : 'ir-fondo'} onClick={onAhoraNo}>
      <div
        ref={caja}
        className={paso === 'ingresar' ? 'ir-caja ir-caja-ingresando' : 'ir-caja'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ir-titulo"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="ir-cerrar" onClick={onAhoraNo} aria-label="Cerrar">
          <Icono nombre="close" />
        </button>

        <div className={conRuleta ? 'ir-escena ir-escena-con-rueda' : 'ir-escena'} aria-hidden="true">
          <span className="ir-rayos" />
          {PAPELITOS.map((p, i) => (
            <span
              key={i}
              className="ir-papelito"
              style={{ left: `${p.x}%`, top: `${p.y}%`, background: p.c, animationDelay: `${p.d}s`, '--giro': `${p.r}deg` }}
            />
          ))}
          {conRuleta ? <Rueda gajos={vidriera.gajos} tranquila className="ir-rueda" /> : null}
          {/* La mascota con el regalo: con ruleta, abajo a la izquierda señalandola; sin ruleta, sola al medio. */}
          {/* Animada (WebP con transparencia); quieta si el celular pide menos movimiento. */}
          <picture>
            <source media="(prefers-reduced-motion: reduce)" srcSet="/capta/marca/mascota-regalo.webp" />
            <img className="ir-mascota" src="/capta/marca/mascota-regalo-animada.webp" alt="" width="242" height="304" />
          </picture>
          {conRuleta ? (
            <span className="ir-sello">
              <Icono nombre="featured_seasonal_and_gifts" /> 1 giro gratis
            </span>
          ) : null}
        </div>

        <div className="ir-cuerpo">
          {paso === 'invitar' ? (
            <>
              <span className="ir-etiqueta">Lanzamiento Capta · Chivilcoy</span>
              <h2 id="ir-titulo">{conRuleta ? 'Tu regalo de bienvenida te espera' : 'Sumate a Capta y ganá beneficios'}</h2>
              <p className="ir-bajada">
                {conRuleta
                  ? 'Creá tu cuenta gratis y girá la ruleta. Podés ganar:'
                  : 'Creá tu cuenta gratis con tu celular y empezá a aprovecharla en tu próximo pedido.'}
              </p>

              {premios.length ? (
                <ul className="ir-premios" aria-label="Premios de la ruleta">
                  {premios.map((p, i) => (
                    <li key={p.etiqueta} style={{ animationDelay: `${0.15 + i * 0.08}s` }}>
                      <Icono nombre={p.icono} />
                      {p.etiqueta}
                    </li>
                  ))}
                </ul>
              ) : null}

              <ul className="ir-ventajas">
                {VENTAJAS.map((v) => (
                  <li key={v.icono}>
                    <span className="ir-ventaja-icono">
                      <Icono nombre={v.icono} />
                    </span>
                    <span>
                      <strong>{v.titulo}</strong>
                      <small>{v.texto}</small>
                    </span>
                  </li>
                ))}
              </ul>

              <button type="button" className="ir-principal" onClick={() => setPaso('ingresar')}>
                {conRuleta ? 'Crear mi cuenta y girar' : 'Crear mi cuenta'}
                <Icono nombre="arrow_forward" />
              </button>
              <button type="button" className="ir-despues" onClick={onAhoraNo}>
                Ahora no
              </button>
              <p className="ir-letra">
                <Icono nombre="lock" />
                Sin contraseñas: entrás con un código por WhatsApp.
                {conRuleta ? ` Un giro por cuenta nueva; lo que ganes te dura ${vidriera.diasValidez || 7} días.` : ''}
              </p>
            </>
          ) : (
            <>
              <button type="button" className="ir-volver" onClick={() => setPaso('invitar')}>
                <Icono nombre="arrow_back" /> Volver
              </button>
              <h2 id="ir-titulo" className="ir-oculto">Crear mi cuenta</h2>
              <Ingresar titulo="Creá tu cuenta con tu celular" onListo={onEntro} />
              <p className="ir-letra">
                {conRuleta
                  ? 'Apenas entrás, te aparece la ruleta para girar. Si ya tenés cuenta, entrás con el mismo número.'
                  : 'Si ya tenés cuenta, entrás con el mismo número.'}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
