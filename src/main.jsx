import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { iniciarAvisosDeLaApp } from './avisosApp.js'

document.documentElement.lang = 'es'
document.documentElement.translate = false
document.documentElement.classList.add('notranslate')
document.body.translate = false
document.body.classList.add('notranslate')

// Adentro de la app de las tiendas: permiso para avisar del pedido (en el navegador no hace nada).
void iniciarAvisosDeLaApp()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
