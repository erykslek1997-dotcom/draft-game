import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './fonts'
import './index.css'
import './night/punk.css'
import './night/menu.css'
import './night/menuF3.css'
import './night/firstFilm.css'

// 2026-12-03: the worn-print filter the big headlines use (night/punk.css).
document.body.insertAdjacentHTML(
  'beforeend',
  '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="pb-worn"><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="3" seed="4" result="n"/><feColorMatrix in="n" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -14 12.6" result="h"/><feComposite in="SourceGraphic" in2="h" operator="in"/></filter></svg>',
)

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
import { CrashScreen } from './CrashScreen.tsx'
import { layGround } from './night/ground'
import { letWindowsGo } from './night/motion'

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
    <CrashScreen>
      <App />
    </CrashScreen>
  </StrictMode>,
)

// Nobody waits for it: the ground starts to move once the first screen is there.
setTimeout(layGround, 300)
letWindowsGo()
