// Install prompt + service-worker update state. Listeners are attached when this module is first
// imported (at app start, since Settings is part of the main bundle), so a `beforeinstallprompt`
// fired before the user opens Settings isn't lost.
//
// We deliberately don't use `virtual:pwa-register/react`: importing it switches vite-plugin-pwa's
// `injectRegister: 'auto'` off, which would make the service worker register only once Settings
// mounts. The plugin's injected script keeps registering it on every page load instead.
import { useSyncExternalStore } from 'react'

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface PwaState {
  /** Android / desktop Chromium: a saved install prompt. */
  installPrompt: BeforeInstallPromptEvent | null
  /** `appinstalled` fired during this page's life. */
  installed: boolean
  /** A new service worker took over (autoUpdate) or is waiting (prompt mode). */
  updateReady: boolean
}

let state: PwaState = { installPrompt: null, installed: false, updateReady: false }
const listeners = new Set<() => void>()

function set(patch: Partial<PwaState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

const sw: ServiceWorkerContainer | undefined =
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : undefined

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => set({ installPrompt: e as BeforeInstallPromptEvent }))
  window.addEventListener('appinstalled', () => set({ installPrompt: null, installed: true }))
}

if (sw) {
  // The first install also fires controllerchange (clientsClaim); only a *replacement* is an update.
  const hadController = Boolean(sw.controller)
  sw.addEventListener('controllerchange', () => {
    if (hadController) set({ updateReady: true })
  })
}

export function usePwa(): PwaState {
  return useSyncExternalStore(subscribe, () => state, () => state)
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

export type UpdateCheck = 'unavailable' | 'failed' | 'current' | 'downloading' | 'ready'

export async function checkForUpdate(): Promise<UpdateCheck> {
  const reg = await sw?.getRegistration()
  if (!reg) return 'unavailable'
  try {
    await reg.update()
  } catch {
    return 'failed' // offline or server unreachable
  }
  if (reg.waiting && sw?.controller) set({ updateReady: true })
  if (state.updateReady) return 'ready'
  return reg.installing ? 'downloading' : 'current'
}

/** Activates a waiting worker if there is one, then reloads. */
export async function applyUpdate(): Promise<void> {
  const reg = await sw?.getRegistration()
  if (sw && reg?.waiting) {
    sw.addEventListener('controllerchange', () => location.reload(), { once: true })
    reg.waiting.postMessage({ type: 'SKIP_WAITING' })
    setTimeout(() => location.reload(), 3000)
    return
  }
  location.reload()
}

/** Short build id taken from the hashed bundle name (`index-AbC123xy.js`); undefined in dev. */
export function buildId(): string | undefined {
  return /-([\w-]{8})\.js$/.exec(new URL(import.meta.url).pathname)?.[1]
}
