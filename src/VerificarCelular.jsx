// Verificar el celular sin salir del pedido, para poder usar los puntos de
// Capta (el servidor no deja usarlos sin esto: supabaseOrderRepository.js).
// Es el mismo ingreso de menu.net.ar/pedi (codigo por WhatsApp), con el
// celular que el cliente ya escribio en el pedido.

import { useEffect, useState } from 'react'
import { guardarBienvenida, guardarSesion, pedirCuenta } from './sesionCapta.js'
import { leerInvitacion, registrarResultadoDeInvitacion } from './invitacionCapta.js'

export function VerificarCelular({ telefono, onVerificado, tokenPendiente = null }) {
  const [paso, setPaso] = useState('inicio')
  const [codigo, setCodigo] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')
  const [esperar, setEsperar] = useState(0)
  const [sinCodigo, setSinCodigo] = useState(null)
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    let vivo = true
    pedirCuenta('POST', { accion: 'proveedores' }).then((r) => { if (vivo) setSinCodigo(r.beneficiosSinVerificacion === true) }).catch(() => { if (vivo) setError('No pudimos consultar tus beneficios. Probá de nuevo.') })
    return () => { vivo = false }
  }, [intento])

  useEffect(() => {
    if (esperar <= 0) return undefined
    const t = window.setTimeout(() => setEsperar((s) => s - 1), 1000)
    return () => window.clearTimeout(t)
  }, [esperar])

  const pedirCodigo = async () => {
    setError('')
    setTrabajando(true)
    try {
      if (sinCodigo) {
        const actual = tokenPendiente ? await pedirCuenta('GET', null, tokenPendiente).catch(() => null) : null
        const datos = actual?.cliente?.beneficiosHabilitados && actual.cliente.telefono === telefono
          ? { token: tokenPendiente, cliente: actual.cliente }
          : await pedirCuenta('POST', { accion: 'registrar_sin_codigo', telefono })
        const sesion = { token: datos.token, cliente: datos.cliente }
        guardarSesion(sesion)
        onVerificado(sesion)
        return
      }
      await pedirCuenta('POST', { accion: 'pedir_codigo', telefono })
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

  const verificar = async (valor) => {
    setError('')
    setTrabajando(true)
    try {
      const datos = await pedirCuenta('POST', { accion: 'verificar', telefono, codigo: valor, invitacion: leerInvitacion() || undefined }, tokenPendiente)
      const sesion = { token: datos.token, cliente: datos.cliente }
      guardarSesion(sesion)
      // Una cuenta nueva recibe los cupones de bienvenida: se avisa en la app.
      if (Array.isArray(datos.bienvenida) && datos.bienvenida.length) guardarBienvenida(datos.bienvenida)
      registrarResultadoDeInvitacion(datos)
      onVerificado(sesion)
    } catch (e) {
      setError(e.message)
    } finally {
      setTrabajando(false)
    }
  }

  return (
    <div className="capta-verificar">
      {sinCodigo === null ? <p>Consultando tus beneficios…</p> : paso === 'inicio' ? (
        <>
          <p>{sinCodigo ? 'Usamos el celular que ingresaste para guardar tus beneficios. No necesitás un código.' : 'Para usar tus beneficios, verificá que este celular es tuyo. Te mandamos un código por WhatsApp.'}</p>
          <button type="button" disabled={trabajando} onClick={() => void pedirCodigo()}>
            {trabajando ? 'Continuando…' : sinCodigo ? 'Habilitar mis beneficios' : 'Verificar con WhatsApp'}
          </button>
        </>
      ) : (
        <>
          <p>Escribí el código de 6 números que te llegó por WhatsApp.</p>
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={codigo}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 6)
              setCodigo(v)
              if (v.length === 6 && !trabajando) void verificar(v)
            }}
            placeholder="••••••"
            aria-label="Código de 6 números"
          />
          <button type="button" className="capta-verificar-link" disabled={esperar > 0 || trabajando} onClick={() => void pedirCodigo()}>
            {trabajando ? 'Verificando…' : esperar > 0 ? `Reenviar en ${esperar} s` : 'Reenviar código'}
          </button>
        </>
      )}
      {error ? <p className="capta-verificar-error">{error}</p> : null}
      {error && sinCodigo === null ? <button type="button" onClick={() => { setError(''); setIntento((n) => n + 1) }}>Reintentar</button> : null}
    </div>
  )
}
