// Si capta.ar esta cerrado a pedidos (la app todavia no se lanzo).
//
// Es solo para avisarle al cliente antes de que arme el pedido: la regla la aplica el
// servidor. Durante el prelanzamiento se cierra desde el primer render, sin esperar la red.

import { useEffect, useState } from 'react'
import { appEnPrelanzamiento } from '../shared/appCapta.js'

export function useAppSinPedidos(activo) {
  const [cerrada, setCerrada] = useState(appEnPrelanzamiento)

  useEffect(() => {
    if (!activo) return undefined
    let vivo = true
    const consultar = () => fetch('/api/delivery/estado', { cache: 'no-store' })
      .then((respuesta) => (respuesta.ok ? respuesta.json() : null))
      .then((datos) => {
        if (vivo && datos) setCerrada(appEnPrelanzamiento() || datos.pedidos !== true)
      })
      .catch(() => {})
    void consultar()
    const intervalo = window.setInterval(consultar, 60000)
    return () => {
      vivo = false
      window.clearInterval(intervalo)
    }
  }, [activo])

  return Boolean(activo && (appEnPrelanzamiento() || cerrada))
}
