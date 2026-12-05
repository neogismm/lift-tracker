import '@fontsource-variable/inter'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { AuthGate } from './auth/AuthGate'
import { store, usingFirebase } from './data'
import './index.css'

// Dev only: open the app with ?demo to replace local data with ~8 weeks of demo history.
if (import.meta.env.DEV && !usingFirebase && new URLSearchParams(location.search).has('demo')) {
  const { demoData } = await import('./data/devSeed')
  await store.replaceAll(demoData())
  history.replaceState(null, '', location.pathname)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthGate>
      <App />
    </AuthGate>
  </StrictMode>,
)
