import { useState } from 'react'
import { Button } from '../../components/ui'
import { Section } from './fields'
import { applyUpdate, buildId, checkForUpdate, isIos, isStandalone, promptInstall, usePwa, type UpdateCheck } from './pwa'

function ShareIcon() {
  return (
    <svg
      aria-label="Share"
      className="inline-block -translate-y-0.5"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" />
    </svg>
  )
}

export function InstallSection() {
  const { installPrompt, installed } = usePwa()
  // Evaluated once per mount; display-mode doesn't change while a page is open.
  const [standalone] = useState(isStandalone)
  const [ios] = useState(isIos)
  if (standalone) return null

  return (
    <Section title="Install app">
      {installed ? (
        <p className="text-sm">Installed — open Lift Tracker from your home screen or app list.</p>
      ) : installPrompt ? (
        <>
          <p className="text-sm text-muted">Full screen, works offline, one tap from your home screen.</p>
          <Button variant="primary" size="lg" className="w-full" onClick={() => void promptInstall()}>
            Install Lift Tracker
          </Button>
        </>
      ) : ios ? (
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>
            In Safari, tap <ShareIcon /> <span className="font-medium">Share</span>.
          </li>
          <li>
            Choose <span className="font-medium">Add to Home Screen</span>, then <span className="font-medium">Add</span>.
          </li>
        </ol>
      ) : (
        <p className="text-sm text-muted">
          Use your browser's menu → <span className="text-text">Install app</span> /{' '}
          <span className="text-text">Add to Home screen</span>. Chrome and Edge show it once the page has loaded;
          some browsers can't install web apps.
        </p>
      )}
    </Section>
  )
}

const CHECK_TEXT: Record<UpdateCheck, string> = {
  unavailable: 'Offline support isn’t active in this browser session.',
  failed: 'Couldn’t check for updates — are you offline?',
  current: 'You’re on the latest version.',
  downloading: 'Downloading update…',
  ready: '',
}

export function AboutSection() {
  const { updateReady } = usePwa()
  const [check, setCheck] = useState<UpdateCheck | 'checking' | null>(null)
  const build = buildId()

  async function onCheck() {
    setCheck('checking')
    try {
      setCheck(await checkForUpdate())
    } catch {
      setCheck('failed')
    }
  }

  return (
    <Section title="About">
      <div className="flex items-center justify-between gap-3 text-sm">
        <div>
          <div className="font-medium">Lift Tracker</div>
          <div className="text-muted">
            {import.meta.env.DEV ? 'Development build' : build ? `Build ${build}` : 'Production build'}
          </div>
        </div>
        {!updateReady && (
          <Button className="whitespace-nowrap" disabled={check === 'checking'} onClick={() => void onCheck()}>
            {check === 'checking' ? 'Checking…' : 'Check for updates'}
          </Button>
        )}
      </div>
      {updateReady ? (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-accent/10 p-3 text-sm">
          <span>Update available</span>
          <Button variant="primary" onClick={() => void applyUpdate()}>
            Reload
          </Button>
        </div>
      ) : (
        check &&
        check !== 'checking' &&
        check !== 'ready' && (
          <p role="status" className="text-sm text-muted">
            {CHECK_TEXT[check]}
          </p>
        )
      )}
    </Section>
  )
}
