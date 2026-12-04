// Entrar a la cuenta de Capta Delivery con el celular: se pide un codigo, llega
// por el WhatsApp de Capta y se escribe. Lo verifica el dashboard
// (/api/public/cuenta, a traves de server/cuenta.js).

import { useEffect, useRef, useState } from 'react'
import { almacenDelNavegador, leerDatos } from '../shared/datosDelCliente.js'
import { celularValido, MENSAJE_CELULAR_INVALIDO, normalizarCelular } from '../shared/celular.js'
import { celularLindo, guardarSesion, pedirCuenta } from './sesionCapta.js'
import { leerInvitacion, registrarResultadoDeInvitacion } from './invitacionCapta.js'
import { leerVueltaDeRed, mensajeDeErrorDeRed, urlParaEntrarCon } from '../shared/ingresoRedes.js'
import { enLaApp } from './avisosApp.js'
import './invitacion-registro.css'

function Icono({ nombre }) {
  return (
    <span className="material-symbols-outlined cd-icono" aria-hidden="true">
      {nombre}
    </span>
  )
}

// Que redes (Google, Facebook) estan prendidas: se pregunta una vez por pagina.
let redesPedidas = null
function pedirRedes() {
  if (!redesPedidas) {
    redesPedidas = pedirCuenta('POST', { accion: 'proveedores' }).catch(() => ({}))
  }
  return redesPedidas
}

function LogoGoogle() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  )
}

function LogoFacebook() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path fill="#fff" d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z" />
    </svg>
  )
}

/** Los botones "Continuar con Google / Facebook", solo los de las redes prendidas. */
function BotonesDeRedes({ redes }) {
  const [yendo, setYendo] = useState('')
  if (!redes || (!redes.google && !redes.facebook)) return null
  // Dentro de la app de las tiendas Google bloquea el ingreso en la vista embebida: se entra en el navegador
  // del celular, que vuelve a la app por /capta/vuelta-app.html (ver escucharVueltaDeRedes en avisosApp.js).
  const navegador = enLaApp() ? window.Capacitor.Plugins?.Browser : null
  const ir = (red) => {
    setYendo(red)
    if (navegador) {
      const url = `${window.location.origin}${urlParaEntrarCon(red, `${window.location.origin}/capta/vuelta-app.html`)}`
      navegador.open({ url, toolbarColor: '#fff7f0' }).catch(() => window.location.assign(url))
      // Si cierra el navegador sin entrar, el boton vuelve a estar listo.
      window.setTimeout(() => setYendo(''), 3000)
      return
    }
    window.location.assign(urlParaEntrarCon(red, window.location.href))
  }
  return (
    <div className="cd-redes">
      {redes.google ? (
        <button type="button" className="cd-red cd-red-google" disabled={Boolean(yendo)} onClick={() => ir('google')}>
          <LogoGoogle />
          {yendo === 'google' ? 'Abriendo Google…' : 'Continuar con Google'}
        </button>
      ) : null}
      {redes.facebook ? (
        <button type="button" className="cd-red cd-red-facebook" disabled={Boolean(yendo)} onClick={() => ir('facebook')}>
          <LogoFacebook />
          {yendo === 'facebook' ? 'Abriendo Facebook…' : 'Continuar con Facebook'}
        </button>
      ) : null}
      <p className="cd-redes-o">
        <span>o con tu celular</span>
      </p>
    </div>
  )
}

/**
 * El paso a paso para entrar. `onListo(sesion, nueva)` cuando el codigo esta bien.
 * `vinculo`: viene de entrar con Google/Facebook y falta confirmar el celular (sin botones de redes).
 */
export function Ingresar({ onListo, titulo = 'Entrá con tu celular', bajada = '', vinculo = '', celularInicial = '', codigoEnviado = false, sesionParaVerificar = null }) {
  const [paso, setPaso] = useState(codigoEnviado ? 'codigo' : 'celular')
  const [celular, setCelular] = useState(() => {
    // Guardado como 549..., se muestra como lo escribe la gente (2346 58-7122).
    const guardado = celularInicial || leerDatos(almacenDelNavegador())?.phone || ''
    return /^549\d{10}$/.test(guardado) ? celularLindo(guardado) : guardado
  })
  const [codigo, setCodigo] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')
  const [esperar, setEsperar] = useState(0)
  const [redes, setRedes] = useState(null)
  const [nombreRegistro, setNombreRegistro] = useState('')
  const sinCodigo = redes?.beneficiosSinVerificacion === true && !vinculo

  // Google/Facebook (no cuando ya entro con una red y falta confirmar el celular).
  useEffect(() => {
    if (vinculo) return undefined
    let vivo = true
    pedirRedes().then((r) => {
      if (vivo) setRedes(r || {})
    })
    return () => {
      vivo = false
    }
  }, [vinculo, sesionParaVerificar])
  // Con redes, la cabeza habla de entrar en general y lo del codigo por WhatsApp va con el celular, abajo.
  const conRedes = paso === 'celular' && !vinculo && Boolean(redes?.google || redes?.facebook)
  const tituloVisible = conRedes ? titulo.replace(/\s+con tu celular$/i, '').replace(/^Entrá$/, 'Entrá a tu cuenta') : titulo

  // La cuenta regresiva para poder pedir otro codigo.
  useEffect(() => {
    if (esperar <= 0) return undefined
    const t = window.setTimeout(() => setEsperar((s) => s - 1), 1000)
    return () => window.clearTimeout(t)
  }, [esperar])

  const pedirCodigo = async () => {
    setError('')
    if (!celularValido(celular)) {
      setError(MENSAJE_CELULAR_INVALIDO)
      return
    }
    setTrabajando(true)
    try {
      if (sinCodigo) {
        if (sesionParaVerificar) {
          const actual = await pedirCuenta('GET', null, sesionParaVerificar)
          if (actual.cliente?.beneficiosHabilitados) {
            const sesion = { token: sesionParaVerificar, cliente: actual.cliente }
            guardarSesion(sesion)
            onListo(sesion, false)
            return
          }
        }
        const datos = await pedirCuenta('POST', { accion: 'registrar_sin_codigo', telefono: celular, nombre: nombreRegistro })
        const sesion = { token: datos.token, cliente: datos.cliente }
        guardarSesion(sesion)
        onListo(sesion, Boolean(datos.nuevo))
        return
      }
      await pedirCuenta('POST', { accion: 'pedir_codigo', telefono: celular })
      setPaso('codigo')
      setCodigo('')
      setEsperar(60)
    } catch (e) {
      setError(e.message)
      if (e.esperarSegundos) {
        setPaso('codigo')
        setEsperar(e.esperarSegundos)
      }
    } finally {
      setTrabajando(false)
    }
  }

  const verificar = async (valor = codigo) => {
    const limpio = String(valor).replace(/\D/g, '')
    if (limpio.length !== 6) {
      setError('Escribí los 6 números del código.')
      return
    }
    setError('')
    setTrabajando(true)
    try {
      const datos = await pedirCuenta('POST', {
        accion: 'verificar',
        telefono: celular,
        codigo: limpio,
        invitacion: leerInvitacion() || undefined,
        vinculo: vinculo || undefined,
      }, sesionParaVerificar)
      const sesion = { token: datos.token, cliente: datos.cliente }
      guardarSesion(sesion)
      // Si entro por un link de invitacion: lo que le toco (solo cuentas nuevas).
      registrarResultadoDeInvitacion(datos)
      onListo(sesion, Boolean(datos.nuevo))
    } catch (e) {
      setError(e.message)
    } finally {
      setTrabajando(false)
    }
  }

  return (
    <div className="cd-ingresar">
      <div className="cd-ingresar-cabeza">
        <span className="cd-ingresar-icono">
          <Icono nombre={conRedes ? 'person' : paso === 'celular' ? 'smartphone' : 'sms'} />
        </span>
        <div>
          <strong>{paso === 'celular' ? tituloVisible : 'Escribí el código'}</strong>
          <small>
            {conRedes
              ? 'Elegí cómo querés entrar.'
              : paso === 'celular'
                ? sinCodigo ? 'Completá tus datos y empezá a usar tus beneficios. Sin código de WhatsApp.' : bajada || 'Te mandamos un código por WhatsApp. Sin contraseñas.'
                : `Te lo mandamos por WhatsApp al ${celularLindo(normalizarCelular(celular))}.`}
          </small>
        </div>
      </div>

      {conRedes ? <BotonesDeRedes redes={redes} /> : null}

      {paso === 'celular' ? (
        <form
          className="cd-ingresar-form"
          onSubmit={(e) => {
            e.preventDefault()
            void pedirCodigo()
          }}
        >
          {sinCodigo ? <label><span className="cd-ingresar-etiqueta">Tu nombre</span><input name="nombre" autoComplete="given-name" value={nombreRegistro} maxLength={80} onChange={(e) => setNombreRegistro(e.target.value)} /></label> : null}
          <label>
            <span className="cd-ingresar-etiqueta">Tu celular con característica</span>
            <input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={celular}
              onChange={(e) => setCelular(e.target.value)}
              placeholder="Ej. 2346 587122"
            />
          </label>
          {conRedes && !sinCodigo ? <small className="cd-ingresar-nota">Te mandamos un código por WhatsApp. Sin contraseñas.</small> : null}
          <button type="submit" disabled={trabajando}>
            {trabajando ? 'Ingresando…' : sinCodigo ? 'Continuar sin código' : 'Recibir código por WhatsApp'}
          </button>
        </form>
      ) : (
        <form
          className="cd-ingresar-form"
          onSubmit={(e) => {
            e.preventDefault()
            void verificar()
          }}
        >
          <input
            className="cd-ingresar-codigo"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            value={codigo}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 6)
              setCodigo(v)
              // Con los 6 numeros entra solo, sin tocar el boton.
              if (v.length === 6 && !trabajando) void verificar(v)
            }}
            placeholder="••••••"
            aria-label="Código de 6 números"
            autoFocus
          />
          <button type="submit" disabled={trabajando || codigo.length !== 6}>
            {trabajando ? 'Verificando…' : 'Entrar'}
          </button>
          <div className="cd-ingresar-links">
            <button type="button" onClick={() => setPaso('celular')}>
              Cambiar número
            </button>
            <button type="button" disabled={esperar > 0 || trabajando} onClick={() => void pedirCodigo()}>
              {esperar > 0 ? `Reenviar en ${esperar} s` : 'Reenviar código'}
            </button>
          </div>
        </form>
      )}

      {error ? <p className="cd-puntos-error">{error}</p> : null}
    </div>
  )
}

// El vale sirve una sola vez: si la pantalla se monta dos veces (React en desarrollo), las dos esperan
// el mismo canje en vez de gastarlo dos veces.
const canjes = new Map()
function canjearUnaVez(vale) {
  if (!canjes.has(vale)) canjes.set(vale, pedirCuenta('POST', { accion: 'oauth_canjear', vale }))
  return canjes.get(vale)
}

function CompletarCelularSocial({ vinculo, onListo }) {
  const [celular, setCelular] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')
  const completar = async (evento) => {
    evento.preventDefault()
    if (trabajando) return
    setError('')
    if (!celularValido(celular)) { setError(MENSAJE_CELULAR_INVALIDO); return }
    setTrabajando(true)
    try {
      const datos = await pedirCuenta('POST', { accion: 'oauth_registrar_celular', vinculo, telefono: celular })
      const sesion = { token: datos.token, cliente: datos.cliente }
      guardarSesion(sesion)
      onListo(sesion, Boolean(datos.nuevo))
    } catch (e) { setError(e.message) }
    finally { setTrabajando(false) }
  }
  return (
    <form className="ir-registro-previo" onSubmit={completar}>
      <label>Tu celular con característica<input type="tel" name="telefono" autoComplete="tel" placeholder="Ej. 2346 587122" value={celular} onChange={(e) => setCelular(e.target.value)} /></label>
      {error ? <p className="cd-puntos-error" role="alert">{error}</p> : null}
      <button className="ir-principal" type="submit" disabled={trabajando}>{trabajando ? 'Creando tu cuenta…' : 'Crear mi cuenta'}</button>
      <p className="ir-letra">No te enviamos ningún código ahora. Tu celular queda guardado en tu cuenta.</p>
    </form>
  )
}

/**
 * La vuelta de Google/Facebook: capta.ar vuelve con un vale en el "#". Se canjea; si esa red ya tiene
 * celular, entra directo; si no, se le pide confirmar el celular (una sola vez).
 * `onListo(sesion, nueva)` al entrar; `onAviso(texto)` para avisar si algo salio mal.
 */
export function VueltaDeRedes({ onListo, onAviso }) {
  const [pendiente, setPendiente] = useState(null)
  const listo = useRef(onListo)
  const aviso = useRef(onAviso)
  useEffect(() => {
    listo.current = onListo
    aviso.current = onAviso
  })

  // Se lee al montar, antes de limpiar la barra.
  const [vuelta] = useState(() => leerVueltaDeRed(window.location.hash))

  useEffect(() => {
    if (!vuelta) return undefined
    // El vale no queda en la barra ni en el historial.
    if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    if (vuelta.error) {
      aviso.current?.(mensajeDeErrorDeRed(vuelta.error))
      return undefined
    }
    let vivo = true
    canjearUnaVez(vuelta.vale)
      .then((datos) => {
        if (!vivo) return
        if (datos?.token) {
          const sesion = { token: datos.token, cliente: datos.cliente }
          guardarSesion(sesion)
          listo.current?.(sesion, false)
        } else if (datos?.faltaCelular && datos.vinculo) {
          setPendiente(datos)
        }
      })
      .catch((e) => {
        if (vivo) aviso.current?.(e.message)
      })
    return () => {
      vivo = false
    }
  }, [vuelta])

  if (!pendiente) return null
  const primerNombre = String(pendiente.nombre || '').split(' ')[0]
  const red = pendiente.proveedor === 'facebook' ? 'Facebook' : 'Google'
  const cerrar = () => setPendiente(null)
  return (
    <div className="ir-fondo" onClick={cerrar}>
      <div className="ir-caja ir-caja-ingresando" role="dialog" aria-modal="true" aria-labelledby="vr-titulo" onClick={(e) => e.stopPropagation()}>
        <div className="ir-cuerpo">
          <span className="ir-etiqueta">Último paso</span>
          <h2 id="vr-titulo">{primerNombre ? `¡Hola, ${primerNombre}!` : '¡Ya casi!'}</h2>
          <p className="ir-bajada vr-bajada">
            {pendiente.registroSinCodigo ? 'Dejanos tu celular para completar tu cuenta. No necesitás verificarlo ahora.' : 'Confirmá tu celular para completar tu cuenta.'} Las próximas veces entrás directo con {red}.
          </p>
          {pendiente.registroSinCodigo ? <CompletarCelularSocial
            vinculo={pendiente.vinculo}
            onListo={(sesion, nueva) => {
              setPendiente(null)
              listo.current?.(sesion, nueva)
            }}
          /> : <Ingresar vinculo={pendiente.vinculo} titulo="Tu celular" onListo={(sesion, nueva) => { setPendiente(null); listo.current?.(sesion, nueva) }} />}
          <button type="button" className="ir-despues vr-cancelar" onClick={cerrar}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  )
}

/** Su nombre, editable. */
export function NombreDeLaCuenta({ sesion, onCambio }) {
  const [editando, setEditando] = useState(false)
  const [nombre, setNombre] = useState(sesion.cliente?.nombre || '')
  const [error, setError] = useState('')

  const guardar = async () => {
    setError('')
    try {
      const datos = await pedirCuenta('POST', { accion: 'actualizar', nombre }, sesion.token)
      const nueva = { ...sesion, cliente: { ...sesion.cliente, ...(datos.cliente || { nombre }) } }
      guardarSesion(nueva)
      onCambio(nueva)
      setEditando(false)
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <div className="cd-cuenta-cabeza">
      <span className="cd-cuenta-avatar">{(sesion.cliente?.nombre || '?').trim().charAt(0).toUpperCase() || '?'}</span>
      <div className="cd-cuenta-textos">
        {editando ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void guardar()
            }}
          >
            <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} placeholder="Tu nombre" autoFocus />
            <button type="submit">Guardar</button>
          </form>
        ) : (
          <button type="button" className="cd-cuenta-nombre" onClick={() => setEditando(true)}>
            {sesion.cliente?.nombre || 'Poné tu nombre'}
            <Icono nombre="edit" />
          </button>
        )}
        <small>{celularLindo(sesion.cliente?.telefono)} · {sesion.cliente?.telefonoVerificado === false ? 'sin verificar' : 'verificado'}</small>
        {error ? <p className="cd-puntos-error">{error}</p> : null}
      </div>
    </div>
  )
}
