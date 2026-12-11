import { useState } from 'react'
import { MENSAJE_LANZAMIENTO_NO_ACUMULABLE, validarBeneficiosDeLanzamiento } from '../shared/slidersCapta.js'
import './App.css'

const PRODUCTO = '00000000-0000-4000-8000-000000000001'
const sliders = [{ id: 'lanzamiento', titulo: 'OFERTAS DE LANZAMIENTO', activo: true, productos: [{ productoId: PRODUCTO, precio: 10400 }] }]
const items = [{ productId: PRODUCTO, unitPrice: 10400, quantity: 1 }]

// Solo estado local y la regla compartida: no usa sesiones ni llama APIs de pedidos o beneficios.
export default function DemoCuponLanzamiento() {
  const [intento, setIntento] = useState(true)
  const probar = () => {
    try {
      validarBeneficiosDeLanzamiento({ items, cuponCapta: 'MI_CUPON' }, sliders)
    } catch (error) {
      if (error.code === 'BENEFICIO_NO_ACUMULABLE') setIntento(true)
    }
  }

  return <div className="capta-demo-cupon">
    <div className="capta-demo-cinta">Demo · No crea pedidos ni consume cupones</div>
    <header className="capta-demo-cupon-header">
      <img src="/capta/marca/mascota-v2.webp" width="44" height="44" alt="" />
      <strong>Finalizar pedido</strong>
    </header>
    <main className="capta-demo-seguimiento">
      <section className="capta-demo-panel capta-demo-cupon-controles" aria-label="Controles de la demostración">
        <div><span className="capta-demo-etiqueta">Vista de prueba</span><a href="/demo">Volver a la demo</a></div>
        <p>Probá qué aparece si un cupón ya venía seleccionado y el pedido tiene una oferta de lanzamiento.</p>
        <button type="button" className="capta-demo-accion" onClick={probar}>Simular intento con cupón</button>
      </section>
      <section className="capta-demo-panel">
        <h2>Tu pedido</h2>
        <div className="capta-demo-cupon-producto"><div><strong>1 × Helado de ½ kg</strong><small>Oferta de lanzamiento</small></div><strong>$10.400</strong></div>
      </section>
      <section className="capta-cupon-checkout" aria-label="Cupón o código de descuento">
        <div className="capta-cupon-cabecera"><span>Cupón o código de descuento</span></div>
        {intento ? <div className="capta-cupon-aplicado" aria-live="polite">
          <span><strong>MI_CUPON</strong><small className="capta-cupon-error">{MENSAJE_LANZAMIENTO_NO_ACUMULABLE}</small></span>
          <button type="button" onClick={() => setIntento(false)}>Quitar</button>
        </div> : <div className="capta-cupon-fila">
          <input aria-label="Código de descuento" placeholder="Tengo un cupón" disabled />
          <button type="button" disabled>Aplicar</button>
        </div>}
      </section>
      <p className="capta-puntos-checkout-nota" role="status">{MENSAJE_LANZAMIENTO_NO_ACUMULABLE}</p>
      <section className="capta-demo-panel" aria-label="Resumen del pedido simulado">
        <dl className="capta-demo-detalle">
          <div><dt>Productos</dt><dd>$10.400</dd></div>
          <div><dt>Envío</dt><dd>$2.500</dd></div>
          <div className="capta-demo-total"><dt>Total simulado</dt><dd>$12.900</dd></div>
        </dl>
      </section>
    </main>
  </div>
}
