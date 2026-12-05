// Install prompt state, plus the Settings view of app updates (src/update). Listeners are attached
// when this module is first imported (at app start, since Settings is part of the main bundle), so a
// `beforeinstallprompt` fired before the user opens Settings isn't lost.
import { useSyncExternalStore } from 'react'
import { appUpdater, useAppUpdate, type UpdateCheck } from '../../update'

export type { UpdateCheck }

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface PwaState {
  /** Android / desktop Chromium: a saved install prompt. */
  installPrompt: BeforeInstallPromptEvent | null
  /** `appinstalled` fired during this page's life. */
  installed: boolean
}

let state: PwaState = { installPrompt: null, installed: false }
const listeners = new Set<() => void>()

function set(patch: Partial<PwaState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => set({ installPrompt: e as BeforeInstallPromptEvent }))
  window.addEventListener('appinstalled', () => set({ installPrompt: null, installed: true }))
}

export function usePwa(): PwaState & { updateReady: boolean } {
  const pwa = useSyncExternalStore(subscribe, () => state, () => state)
  /** A new version has downloaded and is waiting (it is also used automatically at the next launch). */
  const updateReady = useAppUpdate().ready
  return { ...pwa, updateReady }
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const nav = navigator as Navigator & { standalone?: boolean }
  return nav.standalone === true || Boolean(window.matchMedia?.('(display-mode: standalone)').matches)
}

/** iPhone / iPad (iPadOS reports itself as a Mac with touch). */
export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

export async function promptInstall(): Promise<void> {
  const p = state.installPrompt
  if (!p) return
  try {
    await p.prompt()
    const { outcome } = await p.userChoice
    set({ installPrompt: null, installed: state.installed || outcome === 'accepted' })
  } catch {
    // Already used or blocked by the browser — the browser's own install menu still works.
    set({ installPrompt: null })
  }
}

export function checkForUpdate(): Promise<UpdateCheck> {
  return appUpdater ? appUpdater.check() : Promise.resolve('unavailable')
}

/** Switches to a downloaded version if there is one (storing local writes first), else reloads. */
export async function applyUpdate(): Promise<void> {
  if (appUpdater) await appUpdater.apply()
  else location.reload()
}

/** Short build id taken from the hashed bundle name (`index-AbC123xy.js`); undefined in dev. */
export function buildId(): string | undefined {
  return /-([\w-]{8})\.js$/.exec(new URL(import.meta.url).pathname)?.[1]
}
