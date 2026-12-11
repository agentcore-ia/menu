// Seguir un pedido SIN salir de la pagina: la pantalla de seguimiento se abre encima, dentro de la
// misma pagina, y al cerrarla (o con "atras" del celular) se vuelve a donde estaba el cliente.
//
// Toma todos los links de seguimiento de la vitrina (pedidos, mandados) con un solo escuchador de clicks,
// asi no hay que cambiar cada boton. Si algo falla, el link sigue siendo un link normal.
import { useEffect, useState } from 'react'
import { guardarSeguimientoPedido } from './pedidoActivo.js'
import { useTrafico } from './useTrafico.js'

const HOST_SEGUIMIENTO = 'seguimiento.capta.ar'

/** El link si es de seguimiento de Capta; si no, null. */
function linkDeSeguimiento(href) {
  try {
    const url = new URL(href, window.location.href)
    if (url.protocol !== 'https:' || url.hostname !== HOST_SEGUIMIENTO) return null
    return url.pathname.startsWith('/seguimiento/') ? url.href : null
  } catch {
    return null
  }
}

/**
 * Lo que tapa la barra de abajo: desde su borde de arriba hasta el fondo de la pantalla. Solo si esta
 * abajo de todo (en la computadora es "sticky" y con poco contenido queda a mitad de pantalla: ahi el
 * seguimiento ocupa todo).
 */
function espacioDeLaBarra(barra) {
  if (!barra) return 0
  const caja = barra.getBoundingClientRect()
  if (caja.height === 0 || caja.bottom < window.innerHeight - 40) return 0
  return Math.max(0, Math.round(window.innerHeight - caja.top))
}

export function VisorSeguimiento() {
  const [url, setUrl] = useState(null)
  useTrafico('seguimiento', '', Boolean(url))
  // Lo que ocupa la barra de abajo (desde su borde de arriba hasta el fondo de la pantalla): el seguimiento
  // termina ahi, y el visor sigue blanco por detras de la barra. Antes el visor terminaba arriba de la barra y
  // por la barra (semitransparente, y en pantallas anchas flotando separada del borde) se asomaba el inicio.
  const [altoBarra, setAltoBarra] = useState(0)

  // Cualquier click en un link de seguimiento lo abre aca adentro (salvo ctrl/cmd/shift o boton del medio,
  // que siguen abriendo una pestana como siempre).
  useEffect(() => {
    const alTocar = (evento) => {
      if (evento.defaultPrevented || evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return
      const ancla = evento.target instanceof Element ? evento.target.closest('a[href]') : null
      const destino = ancla ? linkDeSeguimiento(ancla.getAttribute('href')) : null
      if (!destino) return
      evento.preventDefault()
      try {
        window.history.pushState({ seguimiento: true }, '')
      } catch {
        // sin historial: se cierra igual con el boton
      }
      const barra = document.querySelector('.cd-barra-inferior')
      setAltoBarra(espacioDeLaBarra(barra))
      setUrl(destino)
    }
    document.addEventListener('click', alTocar)
    return () => document.removeEventListener('click', alTocar)
  }, [])

  // ?seguir=<codigo>: la app (al tocar un aviso o despues de pedir) abre el seguimiento aca, con la barra a la vista.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const codigo = params.get('seguir') || ''
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(codigo)) return undefined
    guardarSeguimientoPedido(codigo)
    params.delete('seguir')
    const limpia = `${window.location.pathname}${params.toString() ? `?${params}` : ''}${window.location.hash}`
    try {
      window.history.replaceState(window.history.state, '', limpia)
      window.history.pushState({ seguimiento: true }, '')
    } catch {
      // sin historial: se cierra igual con el boton
    }
    // La barra se dibuja en el mismo render: se mide en el cuadro siguiente.
    const cuadro = window.requestAnimationFrame(() => {
      const barra = document.querySelector('.cd-barra-inferior')
      setAltoBarra(espacioDeLaBarra(barra))
      setUrl(`https://${HOST_SEGUIMIENTO}/seguimiento/${codigo}`)
    })
    return () => window.cancelAnimationFrame(cuadro)
  }, [])

  // "Atras" del celular y Escape cierran el visor, no la pagina.
  useEffect(() => {
    if (!url) return undefined
    const alVolver = () => setUrl(null)
    // Tocar un boton de la barra de abajo (Inicio, Perfil...) cierra el seguimiento y hace lo que ese boton dice.
    const alTocarBarra = (evento) => {
      if (evento.target instanceof Element && evento.target.closest('.cd-barra-inferior')) {
        if (window.history.state?.seguimiento) window.history.back()
        else setUrl(null)
      }
    }
    const alTeclear = (evento) => {
      if (evento.key === 'Escape') window.history.back()
    }
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('popstate', alVolver)
    window.addEventListener('keydown', alTeclear)
    document.addEventListener('click', alTocarBarra)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('popstate', alVolver)
      window.removeEventListener('keydown', alTeclear)
      document.removeEventListener('click', alTocarBarra)
    }
  }, [url])

  if (!url) return null

  const cerrar = () => {
    // Volver un paso en el historial dispara popstate, que cierra el visor.
    if (window.history.state?.seguimiento) window.history.back()
    else setUrl(null)
  }

  return (
    <div className="cd-visor" style={{ paddingBottom: altoBarra }} role="dialog" aria-modal="true" aria-label="Seguimiento de tu pedido">
      <div className="cd-visor-barra">
        <button type="button" className="cd-visor-volver" onClick={cerrar}>
          <span className="material-symbols-outlined" aria-hidden="true">
            arrow_back
          </span>
          Volver
        </button>
        <strong>Seguimiento de tu pedido</strong>
      </div>
      <iframe className="cd-visor-marco" src={url} title="Seguimiento de tu pedido" allow="geolocation" />
    </div>
  )
}
