import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './fonts'
import './index.css'

// 2026-12-02: traffic statistics without cookies (Cloudflare Web Analytics). The token is the
// repository Variable VITE_CF_BEACON; without it (local builds, forks) nothing is loaded.
const cfBeacon = import.meta.env.VITE_CF_BEACON as string | undefined
if (cfBeacon && import.meta.env.PROD) {
  const s = document.createElement('script')
  s.defer = true
  s.src = 'https://static.cloudflareinsights.com/beacon.min.js'
  s.setAttribute('data-cf-beacon', JSON.stringify({ token: cfBeacon }))
  document.head.appendChild(s)
}
import App from './App.tsx'

// 2026-11-05, the playtest ("dół nie jest przyklejony", Brave on Android): a browser's bottom
// toolbar can cover the end of the layout viewport, so a bar stuck to `bottom: 0` sits under it.
// The visual viewport says how much is actually hidden; the pinned bars lift by that much.
const vv = window.visualViewport
if (vv) {
  const sync = () => {
    const hidden = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
    document.documentElement.style.setProperty('--vv-bottom', `${hidden < 200 ? hidden : 0}px`)
  }
  vv.addEventListener('resize', sync)
  vv.addEventListener('scroll', sync)
  sync()
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
