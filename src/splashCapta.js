// La entrada de capta.ar (#splash-capta, en pedi.html): sale apenas se abre la pagina y se saca cuando
// la vitrina ya tiene sus comercios y las imagenes de la primera pantalla, asi no se ve nada a medio cargar.

/** Lo que mas espera a las imagenes despues de tener los datos: si una tarda, no se queda colgado. */
const ESPERA_MAXIMA_IMAGENES_MS = 2500

let sacado = false

function sacar() {
  if (sacado) return
  sacado = true
  const splash = document.getElementById('splash-capta')
  if (splash) {
    splash.classList.add('fuera')
    setTimeout(() => splash.remove(), 450)
  }
  window.dispatchEvent(new Event('capta-entrada-lista'))
}

/** Las imagenes que se ven sin bajar, cargadas (o que fallaron). */
function imagenesDeArriba() {
  const alto = window.innerHeight || 800
  const ancho = window.innerWidth || 400
  // Solo las que se ven: las que estan mas a la derecha en las tiras que se deslizan no cargan hasta
  // que se las mira (loading="lazy"), y esperarlas dejaria la entrada colgada.
  const imagenes = [...document.querySelectorAll('#root img')].filter((img) => {
    const r = img.getBoundingClientRect()
    return r.top < alto && r.bottom > 0 && r.left < ancho && r.right > 0 && r.width > 0
  })
  return Promise.all(
    imagenes.map((img) =>
      img.complete
        ? null
        : new Promise((listo) => {
            img.addEventListener('load', listo, { once: true })
            img.addEventListener('error', listo, { once: true })
          }),
    ),
  )
}

/** Si la entrada ya se fue (o no hay): para que lo demas (el popup de registro) espere a que se vea la pagina. */
export function entradaVisible() {
  const s = document.getElementById('splash-capta')
  return Boolean(s && !s.classList.contains('fuera'))
}

/** La vitrina ya tiene los datos (o fallo): esperar las imagenes de arriba y sacar la entrada. */
export function vitrinaLista() {
  if (sacado) return
  // Dos cuadros: que React termine de pintar lo que llego.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      Promise.race([imagenesDeArriba(), new Promise((listo) => setTimeout(listo, ESPERA_MAXIMA_IMAGENES_MS))]).then(sacar)
    }),
  )
}
