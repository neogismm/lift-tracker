import '@fontsource-variable/inter'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { AuthGate } from './auth/AuthGate'
import { installVisualViewport } from './components/useVisualViewport'
import { store, usingCloud } from './data'
import './index.css'
import { appUpdater } from './update'
import { UpdateOverlay } from './update/UpdateOverlay'

// Dev only: open the app with ?demo to replace local data with ~8 weeks of demo history.
if (import.meta.env.DEV && !usingCloud && new URLSearchParams(location.search).has('demo')) {
  const { demoData } = await import('./data/devSeed')
  await store.replaceAll(demoData())
  history.replaceState(null, '', location.pathname)
}

// Fixed UI (sheets, tab bar, toast) follows the on-screen keyboard via <html> CSS vars.
installVisualViewport()

const root = createRoot(document.getElementById('root')!)

// Start on the latest deploy: a short check before the first render (see src/update/appUpdate.ts).
// Skipped while returning from Google sign-in, so a reload can't interrupt the code exchange.
const oauthReturn = /[?&#](code|error)=/.test(location.search + location.hash)
let outcome: 'start' | 'reloading' = 'start'
if (appUpdater && !oauthReturn) {
  root.render(<UpdateOverlay />)
  outcome = await appUpdater.launch()
}

if (outcome === 'start') {
  root.render(
    <StrictMode>
      <UpdateOverlay />
      <AuthGate>
        <App />
      </AuthGate>
    </StrictMode>,
  )
  appUpdater?.watch({ document, window })
}
