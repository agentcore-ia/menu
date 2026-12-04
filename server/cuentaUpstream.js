import https from 'node:https'
import net from 'node:net'

// En contingencias, las cuentas pueden usar el respaldo sin cambiar el panel.
// Se conserva la validación TLS del dominio; no se aceptan certificados inválidos.
export function pedirCuentaUpstream(base, opciones) {
  const cuentaUrl = process.env.CAPTA_CUENTA_URL || base
  const ip = process.env.CAPTA_CUENTA_IP || ''
  const url = `${cuentaUrl.replace(/\/+$/, '')}/api/public/cuenta`
  if (!ip) return fetch(url, opciones)
  if (!net.isIP(ip) || !url.startsWith('https://')) throw new Error('Configuración de cuentas inválida')
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method: opciones.method || 'GET', headers: opciones.headers,
      lookup: (_host, options, callback) => callback(null, options.all ? [{ address: ip, family: net.isIP(ip) }] : ip, net.isIP(ip)),
      timeout: 15000,
    }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => resolve(new Response(Buffer.concat(chunks), { status: res.statusCode, headers: res.headers })))
      res.on('error', reject)
    })
    req.on('timeout', () => req.destroy(new Error('Se agotó el tiempo de espera de cuentas')))
    req.on('error', reject)
    if (opciones.body) req.write(opciones.body)
    req.end()
  })
}
