import './App.css'
import AdminApp from './AdminApp.jsx'
import MenuApp from './MenuApp.jsx'
import VolverAVitrina from './VolverAVitrina.jsx'
import { esDominioDeLaApp, MENSAJE_APP_SIN_LANZAR, pausaDeLaApp } from '../shared/appCapta.js'
import { vinoDeLaVitrina } from './vitrinaDelCliente.js'
import { useAppSinPedidos } from './estadoDeLaApp.js'
import './prelanzamiento-capta.css'
import { cuentaMenuCompartido } from '../shared/menuCompartido.js'

function MenuConAccesoCapta() {
  const sinPedidos = useAppSinPedidos(esDominioDeLaApp(window.location.hostname) || vinoDeLaVitrina())
  const cartaCompartida = cuentaMenuCompartido(window.location.hostname, window.location.pathname)
  // En un cierre programado (feriado) se ve el menu, cerrado; la pantalla de lanzamiento no.
  if (sinPedidos && !cartaCompartida && !pausaDeLaApp()) {
    return (
      <main className="capta-prelanzamiento">
        <section className="capta-prelanzamiento-card" aria-labelledby="apertura-capta">
          <img src="/capta/marca/mascota-v2.webp" alt="Capta" width="96" height="96" />
          <p className="capta-prelanzamiento-etiqueta">Falta muy poco</p>
          <h1 id="apertura-capta">Tu próximo pedido llega el viernes 11</h1>
          <p>{MENSAJE_APP_SIN_LANZAR}</p>
          <a href="/pedi?registro=1">Registrarme</a>
          <a className="capta-prelanzamiento-volver" href="/pedi">Volver a Capta</a>
        </section>
      </main>
    )
  }
  return <><MenuApp /><VolverAVitrina /></>
}

function isAdminRoute() {
  const [firstSegment] = window.location.pathname.split('/').filter(Boolean)
  return firstSegment === 'admin'
}

export default function App() {
  if (isAdminRoute()) {
    return <AdminApp />
  }

  return <MenuConAccesoCapta />
}
