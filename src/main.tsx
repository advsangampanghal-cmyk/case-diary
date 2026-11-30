import React from 'react'
import ReactDOM from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import { applyPrefs, loadPrefs } from './lib/prefs'
import { startAutoSync } from './lib/sync'
import { db } from './lib/db'
import './styles.css'

applyPrefs(loadPrefs())
registerSW({ immediate: true })
// Ask the browser not to clear our offline data (important on iPhone).
navigator.storage?.persist?.().catch(() => {})
db.open().then(startAutoSync)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
