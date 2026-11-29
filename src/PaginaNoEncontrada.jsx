// La pagina de "no encontramos" para una direccion que no es de ningun local (capta.ar/asd,
// menu.net.ar/xyz). Antes salia la plantilla de un menu vacio con un error tecnico.

import { useEffect } from 'react'
import './pagina-no-encontrada.css'

/** A donde lleva "Ir al inicio": capta.ar en capta.ar, y si no, tambien capta.ar. */
function inicio() {
  const host = window.location.hostname
  return host === 'capta.ar' || host.endsWith('.capta.ar') || host === 'localhost' ? '/' : 'https://capta.ar/'
}

export function PaginaNoEncontrada() {
  const direccion = `${window.location.host}${window.location.pathname}`.replace(/\/+$/, '')

  useEffect(() => {
    const antes = document.title
    document.title = 'Página no encontrada | Capta Delivery'
    // Que los buscadores no guarden esta direccion como si fuera una pagina.
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex'
    document.head.appendChild(robots)
    return () => {
      document.title = antes
      robots.remove()
    }
  }, [])

  return (
    <main className="pn-pagina">
      <div className="pn-luz" aria-hidden="true" />
      <div className="pn-contenido">
        <div className="pn-escena" aria-hidden="true">
          <span className="pn-numero">404</span>
          <img className="pn-mascota" src="/capta/marca/mascota-perdida.webp" alt="" width="436" height="640" />
          <span className="pn-sombra" />
        </div>

        <h1>No encontramos esta página</h1>
        <p className="pn-texto">
          Puede que el link esté mal escrito o que ese local ya no esté en Capta. Igual tenemos un montón de comercios esperándote.
        </p>
        {direccion ? (
          <p className="pn-direccion" title={direccion}>
            <span className="material-symbols-outlined" aria-hidden="true">link_off</span>
            {direccion}
          </p>
        ) : null}

        <div className="pn-botones">
          <a className="pn-principal" href={inicio()}>
            <span className="material-symbols-outlined" aria-hidden="true">storefront</span>
            Ver los comercios
          </a>
          <button type="button" className="pn-secundario" onClick={() => window.history.back()}>
            Volver atrás
          </button>
        </div>
      </div>
      <a className="pn-marca" href={inicio()} aria-label="Capta Delivery">
        <img src="/capta/marca/logo-redondo.webp" alt="" width="28" height="28" />
        Capta <b>Delivery</b>
      </a>
    </main>
  )
}
