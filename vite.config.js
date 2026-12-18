import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

const previaCatalogo = process.env.CAPTA_PREVIA_CATALOGO === '1'
const rutasPublicasPrevia = /^\/api\/(?:delivery\/(?:locales|sliders|explora|cupones|buscar|estado|mandados)|accounts\/[\w-]+\/menu)$/

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'host-html-fallback',
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          const pathname = request.url?.split('?')[0] ?? '/'
          const consulta = request.url?.includes('?') ? request.url.slice(request.url.indexOf('?')) : ''
          if (previaCatalogo && pathname.startsWith('/api/')) {
            if (request.method !== 'GET' || !rutasPublicasPrevia.test(pathname)) {
              response.statusCode = 403
              response.setHeader('Content-Type', 'application/json')
              response.end(JSON.stringify({ error: 'La vista local solo lee el catálogo público.' }))
              return
            }
            delete request.headers.authorization
            delete request.headers.cookie
          }
          // La vitrina de Capta Delivery tiene su propio html: sin esto, en
          // desarrollo /pedi caia en el menu generico (host.html).
          if (pathname === '/pedi' || pathname.startsWith('/pedi/')) {
            request.url = `/pedi.html${consulta}`
            next()
            return
          }
          if (pathname === '/demo' || pathname === '/demo/') {
            request.url = `/demo.html${consulta}`
            next()
            return
          }
          if (!pathname.startsWith('/api/') && !pathname.startsWith('/@') && !pathname.includes('.')) {
            request.url = `/host.html${request.url?.includes('?') ? request.url.slice(request.url.indexOf('?')) : ''}`
          }
          next()
        })
      },
    },
  ],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'host.html'),
        pedi: resolve(__dirname, 'pedi.html'),
        demo: resolve(__dirname, 'demo.html'),
        'capta-menu': resolve(__dirname, 'capta-menu.html'),
        almendra: resolve(__dirname, 'almendra.html'),
        kika: resolve(__dirname, 'kika.html'),
        saborapampa: resolve(__dirname, 'saborapampa.html'),
        lodetoto: resolve(__dirname, 'lodetoto.html'),
        babson: resolve(__dirname, 'babson.html'),
        'punto-waffle': resolve(__dirname, 'punto-waffle.html'),
        'la-argenta': resolve(__dirname, 'la-argenta.html'),
        'grupo-lea': resolve(__dirname, 'grupo-lea.html'),
        'copetin-sandwich': resolve(__dirname, 'copetin-sandwich.html'),
        'yo-helados': resolve(__dirname, 'yo-helados.html'),
        fratello: resolve(__dirname, 'fratello.html'),
        'todo-empanadas': resolve(__dirname, 'todo-empanadas.html'),
        'kiosco-9-de-julio': resolve(__dirname, 'kiosco-9-de-julio.html'),
        troka: resolve(__dirname, 'troka.html'),
        ipplis: resolve(__dirname, 'ipplis.html'),
        dallys: resolve(__dirname, 'dallys.html'),
        ambrosia: resolve(__dirname, 'ambrosia.html'),
        florian: resolve(__dirname, 'florian.html'),
        'delivery-de-kiosco': resolve(__dirname, 'delivery-de-kiosco.html'),
        'moli-express': resolve(__dirname, 'moli-express.html'),
        dolce: resolve(__dirname, 'dolce.html'),
        'roll-y-va': resolve(__dirname, 'roll-y-va.html'),
        'mr-pasteleria': resolve(__dirname, 'mr-pasteleria.html'),
        papparella: resolve(__dirname, 'papparella.html'),
        'milkey-helados': resolve(__dirname, 'milkey-helados.html'),
        panacea: resolve(__dirname, 'panacea.html'),
        racing: resolve(__dirname, 'racing.html'),
        boutiquecian: resolve(__dirname, 'boutique-cian.html'),
        craftburguer: resolve(__dirname, 'craft-burguer.html'),
        bruderpizza: resolve(__dirname, 'bruderpizza.html'),
        chicha: resolve(__dirname, 'chicha.html'),
      },
    },
  },
  server: {
    proxy: {
      '/api': {
        target: previaCatalogo ? 'https://capta.ar' : 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
})
