// Registro con nombre y celular -> giro sin verificar -> verificación para habilitar el premio.
// El vale conserva el resultado; el servidor solo entrega el beneficio a una sesión verificada.

import { eventoMeta } from './pixelMeta.js'
import { useEffect, useRef, useState } from 'react'
import { Ingresar } from './CuentaCapta.jsx'
import { Rueda } from './RuletaCapta.jsx'
import { premiosDeLaRueda } from '../shared/invitarRegistro.js'
import { almacenDelNavegador } from '../shared/datosDelCliente.js'
import { guardarGiroSinCuenta, prepararGiroSinCuenta, guardarRegistroRuleta, leerRegistroRuleta } from '../shared/ruletaSinRegistro.js'
import { celularValido, MENSAJE_CELULAR_INVALIDO, normalizarCelular } from '../shared/celular.js'
import { anguloParaGajo } from '../shared/ruleta.js'
import { guardarSesion, pedirCuenta } from './sesionCapta.js'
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
export function InvitacionRegistro({ vidriera, giroPendiente = null, onGiro, onAhoraNo, onEntro, sesionPendiente = null }) {
  const [registro, setRegistro] = useState(() => sesionPendiente?.cliente ? { nombre: sesionPendiente.cliente.nombre || 'Tu cuenta', telefono: sesionPendiente.cliente.telefono } : leerRegistroRuleta(almacenDelNavegador()))
  const [paso, setPaso] = useState(() => giroPendiente ? 'resultado' : registro && vidriera?.registroSinCodigo ? 'jugar' : 'invitar')
  const [nombreRegistro, setNombreRegistro] = useState(registro?.nombre || '')
  const [celularRegistro, setCelularRegistro] = useState(registro?.telefono || '')
  const [registrando, setRegistrando] = useState(false)
  const [codigoYaEnviado, setCodigoYaEnviado] = useState(false)
  const [giro, setGiro] = useState(giroPendiente)
  const [fase, setFase] = useState('listo')
  const [angulo, setAngulo] = useState(() => giroPendiente ? anguloParaGajo(giroPendiente.indice, giroPendiente.gajos.length, 0.5) : 0)
  const [error, setError] = useState('')
  const girando = useRef(false)
  const caja = useRef(null)
  const conRuleta = Boolean(vidriera?.activa && vidriera.gajos?.length > 1)
  const sinVerificacion = vidriera?.beneficiosSinVerificacion === true
  const premios = conRuleta ? premiosDeLaRueda(vidriera.gajos) : []

  useEffect(() => {
    if (fase !== 'girando') return undefined
    const reloj = window.setTimeout(() => { setFase('listo'); setPaso('resultado') }, 5500)
    return () => window.clearTimeout(reloj)
  }, [fase])

  const girar = async () => {
    if (girando.current || giro) return
    if (!registro) { setPaso('registrar'); return }
    girando.current = true
    setFase('pidiendo')
    setError('')
    try {
      const datos = await pedirCuenta('POST', { accion: 'girar_anonimo', telefono: registro.telefono, nombre: registro.nombre })
      const resultado = prepararGiroSinCuenta(datos)
      if (!resultado) throw new Error('No pudimos guardar el resultado. Probá de nuevo.')
      guardarGiroSinCuenta(almacenDelNavegador(), resultado)
      eventoMeta('Lead', { content_name: 'giro_ruleta' }, `giro-${registro.telefono}`)
      setGiro(resultado)
      onGiro?.(resultado)
      setFase('girando')
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => setAngulo(anguloParaGajo(resultado.indice, resultado.gajos.length, Math.random()))))
    } catch (e) {
      setError(e.message)
      setFase('listo')
      girando.current = false
    }
  }

  const frenar = () => {
    if (fase === 'girando') { setFase('listo'); setPaso('resultado') }
  }

  const registrarParaJugar = async (evento) => {
    evento.preventDefault()
    if (registrando) return
    setError('')
    if (nombreRegistro.trim().length < 2) { setError('Escribí tu nombre para registrarte.'); return }
    if (!celularValido(celularRegistro)) { setError(MENSAJE_CELULAR_INVALIDO); return }
    setRegistrando(true)
    try {
      // El código se pide recién al usar el premio, nunca al dejar los datos para jugar.
      const datos = { nombre: nombreRegistro.trim().slice(0, 100), telefono: normalizarCelular(celularRegistro) }
      if (sinVerificacion) {
        const cuenta = await pedirCuenta('POST', { accion: 'registrar_sin_codigo', ...datos })
        const sesion = { token: cuenta.token, cliente: cuenta.cliente }
        guardarSesion(sesion)
        onEntro(sesion, true)
      }
      guardarRegistroRuleta(almacenDelNavegador(), datos)
      eventoMeta('CompleteRegistration', { content_name: 'ruleta' }, `reg-${datos.telefono}`)
      setRegistro(datos)
      setPaso('jugar')
    } catch (e) { setError(e.message) }
    finally { setRegistrando(false) }
  }

  const abrirVerificacion = () => {
    setCodigoYaEnviado(Boolean(registro?.codigoEnviadoAt && Date.now() - registro.codigoEnviadoAt < 180000))
    setPaso('ingresar')
  }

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
    else document.activeElement?.blur?.()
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
          {conRuleta ? <Rueda gajos={giro?.gajos || vidriera.gajos} angulo={angulo} onFrenar={frenar} className="ir-rueda" /> : null}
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
              <h2 id="ir-titulo">{conRuleta ? 'Registrate y descubrí tu premio' : 'Sumate a Capta y ganá beneficios'}</h2>
              <p className="ir-bajada">
                {conRuleta
                  ? sinVerificacion ? 'Registrate con tu nombre y celular, girá y disfrutá tu premio.' : vidriera?.registroSinCodigo ? 'Dejanos tu nombre y celular para jugar. Verificás tu número después, para usar el premio.' : 'Creá tu cuenta y descubrí tu premio de bienvenida.'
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

              {error ? <p className="rl-error" role="alert">{error}</p> : null}
              <button type="button" className="ir-principal" onClick={() => setPaso(conRuleta && vidriera?.registroSinCodigo ? 'registrar' : 'ingresar')}>
                {conRuleta ? 'Registrarme para jugar' : 'Crear mi cuenta'}
                <Icono nombre="arrow_forward" />
              </button>
              <button type="button" className="ir-despues" onClick={onAhoraNo}>
                Ahora no
              </button>
              <p className="ir-letra">
                <Icono nombre="lock" />
                {conRuleta ? sinVerificacion ? 'Un beneficio de bienvenida por persona, para cuentas nuevas.' : 'Un beneficio de bienvenida por persona, para cuentas nuevas. La verificación se pide para usar el premio.' : 'Registrate para acceder a tus beneficios.'}
              </p>
            </>
          ) : paso === 'registrar' ? (
            <>
              <h2 id="ir-titulo">Registrate para jugar</h2>
              <p className="ir-bajada">Completá tus datos. No necesitás ingresar el código para girar.</p>
              <form className="ir-registro-previo" onSubmit={registrarParaJugar}>
                <label>Nombre<input name="nombre" autoComplete="given-name" value={nombreRegistro} maxLength={100} onChange={(e) => setNombreRegistro(e.target.value)} /></label>
                <label>Celular con característica<input name="telefono" type="tel" autoComplete="tel" placeholder="Ej. 2346 587122" value={celularRegistro} onChange={(e) => setCelularRegistro(e.target.value)} /></label>
                {error ? <p className="rl-error" role="alert">{error}</p> : null}
                <button type="submit" className="ir-principal" disabled={registrando}>{registrando ? 'Registrando…' : 'Registrarme y jugar'}</button>
              </form>
              <p className="ir-letra">{sinVerificacion ? 'Sin código de WhatsApp: registrate y empezá a disfrutar tus beneficios.' : 'No te enviamos un código ahora. Podés jugar y verificar el número cuando quieras usar tu premio.'}</p>
            </>
          ) : paso === 'jugar' ? (
            <>
              <h2 id="ir-titulo">¡{registro?.nombre}, tu giro está listo!</h2>
              <p className="ir-bajada">{sinVerificacion ? 'Ya podés girar y usar tu premio. ¡Mucha suerte!' : 'Ya podés jugar. El código de verificación se pide después, para usar el premio.'}</p>
              {error ? <p className="rl-error" role="alert">{error}</p> : null}
              <button type="button" className="ir-principal" onClick={() => void girar()} disabled={fase !== 'listo'}>{fase === 'listo' ? 'Girar la ruleta' : 'Girando…'}</button>
              <button type="button" className="ir-despues" onClick={onAhoraNo}>Más tarde</button>
            </>
          ) : paso === 'resultado' ? (
            <div className="ir-premio-resultado" aria-live="polite">
              <span className="ir-etiqueta">Tu giro gratis</span>
              <h2 id="ir-titulo">{giro?.premio ? '¡Ganaste!' : 'Esta vez no salió'}</h2>
              {giro?.premio ? (
                <>
                  <strong>{giro.premio.texto}</strong>
                  <p>{giro.premio.donde}</p>
                  <p>{sinVerificacion ? 'Guardamos tu premio en tu cuenta para que puedas usarlo al pedir.' : 'Tu premio está pendiente. Verificá tu número para guardarlo en tu cuenta y usarlo al pedir.'}</p>
                  <button type="button" className="ir-principal" onClick={sinVerificacion ? sesionPendiente?.token ? onAhoraNo : () => setPaso('ingresar') : abrirVerificacion}>{sinVerificacion ? 'Usar mi beneficio' : 'Verificar mi número y usarlo'}</button>
                </>
              ) : <p>Gracias por jugar. Podés crear tu cuenta para conocer los beneficios de Capta.</p>}
              {!giro?.premio ? <button type="button" className="ir-principal" onClick={() => setPaso('ingresar')}>Crear mi cuenta</button> : null}
              <button type="button" className="ir-despues" onClick={onAhoraNo}>Más tarde</button>
            </div>
          ) : (
            <>
              <button type="button" className="ir-volver" onClick={() => setPaso(giro ? 'resultado' : 'invitar')}>
                <Icono nombre="arrow_back" /> Volver
              </button>
              <h2 id="ir-titulo" className="ir-oculto">Crear mi cuenta</h2>
              <Ingresar titulo="Verificá tu número" celularInicial={registro?.telefono || ''} codigoEnviado={codigoYaEnviado} sesionParaVerificar={sesionPendiente?.token} onListo={(sesion, nueva) => {
                if (nueva && registro?.nombre) void pedirCuenta('POST', { accion: 'actualizar', nombre: registro.nombre }, sesion.token).catch(() => {})
                onEntro(sesion, nueva)
              }} />
              <p className="ir-letra">
                {conRuleta
                  ? 'Al verificar tu celular habilitamos el premio que ganaste. Un beneficio de bienvenida por persona, para cuentas nuevas.'
                  : 'Si ya tenés cuenta, entrás con el mismo número.'}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
