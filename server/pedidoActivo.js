import { getServerConfig } from './config.js'
import { pedidoVencido } from '../shared/pedidoVencido.js'

const ESTADOS = {
  new: 'Pedido recibido',
  preparing: 'En preparación',
  ready: 'Listo',
  delivering: 'En camino',
  pendiente_pago: 'Esperando el pago',
  por_aceptar: 'Por confirmar',
}

export async function pedidoActivo(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({})
  }

  const token = req.query?.token
  if (typeof token !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(token)) {
    return res.status(400).json({})
  }

  const base = getServerConfig().dashboardUrl.replace(/\/+$/, '')
  try {
    const respuesta = await fetch(`${base}/api/public/order-tracking?token=${token}`, {
      signal: AbortSignal.timeout(8000),
    })
    if (respuesta.status === 404) return res.status(404).json({})
    if (!respuesta.ok) return res.status(502).json({})

    const { order, transferencia } = await respuesta.json()
    if (!order) return res.status(502).json({})
    // Terminado, o tan viejo que ya no se muestra aunque nadie lo haya cerrado.
    if (['delivered', 'completed', 'cancelled', 'pago_vencido'].includes(order.status) || pedidoVencido(order.created_at)) {
      return res.json({ terminado: true })
    }
    return res.json({
      id: order.id,
      numero: order.order_number,
      local: order.restaurants?.name || '',
      slug: order.restaurants?.slug || '',
      fecha: order.created_at,
      total: Number(order.total) || 0,
      terminado: false,
      estado: order.status === 'pendiente_pago' && transferencia?.manual
        ? (transferencia.avisadaAt ? 'Verificando pago' : 'Esperando transferencia')
        : ESTADOS[order.status] || 'Estado sin confirmar',
      seguimiento: `https://seguimiento.capta.ar/seguimiento/${token}`,
    })
  } catch {
    return res.status(502).json({})
  }
}
