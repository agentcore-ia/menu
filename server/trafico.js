import { getServerConfig } from './config.js'
import { frenarPorIp } from './frenoIp.js'
import { limpiarVisita } from '../shared/traficoCapta.js'

export async function registrarTrafico(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({}) }
  if (frenarPorIp(req, res, 'trafico', 600, 60000)) return
  const visita = limpiarVisita(req.body)
  if (!visita) return res.status(400).json({})
  const config = getServerConfig()
  const key = config.supabaseWriteApiKey || config.supabaseApiKey
  if (!key || !config.supabaseUrl) return res.status(503).json({})
  try {
    const r = await fetch(`${config.supabaseUrl}/rest/v1/rpc/capta_registrar_trafico`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify(visita), signal: AbortSignal.timeout(4000),
    })
    return res.status(r.ok ? 204 : 503).end()
  } catch { return res.status(503).json({}) }
}
