// La pantalla de carga de Capta Delivery: la que ve un menu que no tiene una propia (MenuLoadingScreen)
// mientras se trae el menu del local. Antes decia "capta digital menu" con un diseño oscuro generico.

import './cargando-capta.css'

export function CargandoCapta() {
  return (
    <main className="cc-pagina">
      <div className="cc-luz" aria-hidden="true" />
      <div className="cc-centro" role="status" aria-live="polite" aria-label="Cargando el menú">
        <div className="cc-anillo" aria-hidden="true">
          <span className="cc-giro" />
          <span className="cc-plato">
            <img src="/capta/marca/mascota-v2.webp" alt="" width="96" height="96" />
          </span>
        </div>
        <p className="cc-marca">
          Capta <b>Delivery</b>
        </p>
        <p className="cc-texto">
          Cargando el menú
          <span className="cc-puntos" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </p>
      </div>
      <div className="cc-esqueleto" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="cc-fila" style={{ animationDelay: `${i * 0.12}s` }}>
            <span className="cc-foto" />
            <span className="cc-lineas">
              <span />
              <span />
              <span />
            </span>
          </div>
        ))}
      </div>
    </main>
  )
}
