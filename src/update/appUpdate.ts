// Keeps the installed app on the latest deploy.
//
// The service worker serves the app from its cache, so by default a deploy shows up one launch late,
// and a home-screen app that is only ever resumed (iPhone) can stay on an old build for days. The
// worker is built in "prompt" mode (a new version waits instead of taking over a running page), and
// this module decides when to switch:
//  - At launch, before the app renders: check for a new version (≤ checkMs). If there is one, show
//    "Updating…", let it download (≤ downloadMs) and reload into it. Too slow or offline: start the
//    current version; the download carries on and is used next time.
//  - Coming back after ≥ resumeMs away counts as a launch and does the same. Shorter absences (another
//    app between sets, a file picker, the share sheet) never reload.
//  - While open: check every checkEveryMs and on return, downloading in the background. Settings
//    offers "Reload" for a version that's ready.
// Every reload first waits for local writes to be stored (beforeReload).

export interface SwWorker {
  readonly state: string
  postMessage(message: unknown): void
  addEventListener(type: 'statechange', listener: () => void): void
  removeEventListener(type: 'statechange', listener: () => void): void
}

export interface SwRegistration {
  readonly installing: SwWorker | null
  readonly waiting: SwWorker | null
  update(): Promise<unknown>
  addEventListener(type: 'updatefound', listener: () => void): void
}

export interface SwContainer {
  readonly controller: unknown
  register(url: string, options: RegistrationOptions): Promise<SwRegistration>
  addEventListener(type: 'controllerchange', listener: () => void, options?: { once?: boolean }): void
}

export interface UpdateTiming {
  /** Longest a launch waits to learn whether there is a new version. */
  checkMs: number
  /** Longest a launch waits for a new version to download. */
  downloadMs: number
  /** Away this long, coming back counts as a launch. */
  resumeMs: number
  /** Background check interval while the app is open. */
  checkEveryMs: number
  /** Longest a reload waits for local writes to be stored. */
  saveMs: number
  /** Reload anyway if the new version hasn't taken over by then. */
  takeoverMs: number
  /** At most this many automatic reloads within loopWindowMs (a broken update must not loop). */
  maxAutoReloads: number
  loopWindowMs: number
}

export const DEFAULT_TIMING: UpdateTiming = {
  checkMs: 1500,
  downloadMs: 5000,
  resumeMs: 10 * 60_000,
  checkEveryMs: 30 * 60_000,
  saveMs: 2000,
  takeoverMs: 3000,
  maxAutoReloads: 2,
  loopWindowMs: 60_000,
}

export interface UpdateState {
  /** "Updating…" is on screen (a launch is waiting for a download, or the page is about to reload). */
  updating: boolean
  /** A new version has downloaded and is waiting to be used. */
  ready: boolean
}

/** Result of a manual check (Settings). */
export type UpdateCheck = 'unavailable' | 'failed' | 'current' | 'downloading' | 'ready'

export interface UpdaterOptions {
  sw: SwContainer
  scriptUrl: string
  reload: () => void
  beforeReload: () => Promise<void>
  isOnline: () => boolean
  /** Session-scoped storage for the reload-loop guard (sessionStorage); may be unavailable. */
  session?: Pick<Storage, 'getItem' | 'setItem'>
  now?: () => number
  timing?: Partial<UpdateTiming>
}

export interface AppUpdater {
  getState(): UpdateState
  subscribe(listener: () => void): () => void
  /** Run before the first render. Resolves 'reloading' when the page is about to reload into a new version. */
  launch(): Promise<'start' | 'reloading'>
  /** Start resume/interval checks and chunk-error recovery (after the app has rendered). */
  watch(target: { document: Document; window: Window }): void
  /** Manual "Check for updates". */
  check(): Promise<UpdateCheck>
  /** Use the downloaded version now (or just reload). */
  apply(): Promise<void>
}

const LOOP_KEY = 'lift-tracker-update-reloads'

function timeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      () => {
        clearTimeout(timer)
        resolve(fallback)
      },
    )
  })
}

export function createAppUpdater(options: UpdaterOptions): AppUpdater {
  const t: UpdateTiming = { ...DEFAULT_TIMING, ...options.timing }
  const now = options.now ?? Date.now
  const { sw } = options
  let registration: Promise<SwRegistration | null> | null = null
  let reg: SwRegistration | null = null
  let state: UpdateState = { updating: false, ready: false }
  const listeners = new Set<() => void>()
  let launching: Promise<'start' | 'reloading'> | null = null
  let reloading = false
  let lastCheck = 0

  function setState(patch: Partial<UpdateState>) {
    const next = { ...state, ...patch }
    if (next.updating === state.updating && next.ready === state.ready) return
    state = next
    listeners.forEach((l) => l())
  }

  /** A new version is waiting (only meaningful when this page is controlled by the old one). */
  const hasWaiting = (r: SwRegistration | null) => Boolean(r?.waiting && sw.controller)

  function refreshReady() {
    setState({ ready: hasWaiting(reg) })
  }

  function register(): Promise<SwRegistration | null> {
    registration ??= sw.register(options.scriptUrl, { scope: '/', updateViaCache: 'none' }).then(
      (r) => {
        reg = r
        const track = () => {
          const worker = r.installing
          if (!worker) return
          const onState = () => {
            if (worker.state === 'installing') return
            worker.removeEventListener('statechange', onState)
            refreshReady()
          }
          worker.addEventListener('statechange', onState)
        }
        r.addEventListener('updatefound', track)
        track()
        refreshReady()
        return r
      },
      () => null,
    )
    return registration
  }

  /** Resolves true once the worker being installed is ready to take over; false if it fails or ms pass. */
  function installed(r: SwRegistration, ms: number): Promise<boolean> {
    const worker = r.installing
    if (!worker) return Promise.resolve(hasWaiting(r))
    return new Promise((resolve) => {
      const done = (ok: boolean) => {
        clearTimeout(timer)
        worker.removeEventListener('statechange', onState)
        resolve(ok)
      }
      const onState = () => {
        if (worker.state === 'installed') done(true)
        else if (worker.state === 'redundant') done(false)
      }
      const timer = setTimeout(() => done(false), ms)
      worker.addEventListener('statechange', onState)
    })
  }

  function recentAutoReloads(): number[] {
    try {
      const raw = JSON.parse(options.session?.getItem(LOOP_KEY) ?? '[]') as unknown
      const since = now() - t.loopWindowMs
      return Array.isArray(raw) ? raw.filter((at): at is number => typeof at === 'number' && at > since) : []
    } catch {
      return []
    }
  }

  /** Records an automatic reload; false when there have been too many lately (stay on this version). */
  function allowAutoReload(): boolean {
    const recent = recentAutoReloads()
    if (recent.length >= t.maxAutoReloads) return false
    try {
      options.session?.setItem(LOOP_KEY, JSON.stringify([...recent, now()]))
    } catch {
      // Storage unavailable (private mode): no loop guard, still update.
    }
    return true
  }

  async function apply(): Promise<void> {
    if (reloading) return
    reloading = true
    setState({ updating: true })
    // Let other visibility/blur handlers queue their writes first, then wait for them to be stored.
    await new Promise((resolve) => setTimeout(resolve, 0))
    await timeout(options.beforeReload(), t.saveMs, undefined)
    let reloaded = false
    const reloadOnce = () => {
      if (reloaded) return
      reloaded = true
      options.reload()
    }
    const waiting = reg?.waiting
    if (waiting && sw.controller) {
      sw.addEventListener('controllerchange', reloadOnce, { once: true })
      waiting.postMessage({ type: 'SKIP_WAITING' })
      setTimeout(reloadOnce, t.takeoverMs)
    } else {
      reloadOnce()
    }
  }

  async function autoApply(): Promise<'start' | 'reloading'> {
    if (!allowAutoReload()) {
      setState({ updating: false })
      return 'start'
    }
    await apply()
    return 'reloading'
  }

  async function runLaunch(): Promise<'start' | 'reloading'> {
    const started = now()
    const r = await timeout(register(), t.checkMs, null)
    // Not controlled: this page came from the network (first visit, hard reload), so it is current.
    if (!r || !sw.controller) return 'start'
    if (hasWaiting(r)) return autoApply()
    if (!options.isOnline()) return 'start'
    lastCheck = now()
    const remaining = Math.max(0, t.checkMs - (now() - started))
    const checked = await timeout(
      r.update().then(() => true),
      remaining,
      false,
    )
    if (!checked) return 'start'
    if (hasWaiting(r)) return autoApply()
    if (!r.installing) return 'start'
    setState({ updating: true })
    if (await installed(r, t.downloadMs)) return autoApply()
    setState({ updating: false })
    return 'start'
  }

  function launch(): Promise<'start' | 'reloading'> {
    launching ??= runLaunch()
      .catch(() => 'start' as const)
      .finally(() => {
        launching = null
      })
    return launching
  }

  function backgroundCheck() {
    if (!reg || !options.isOnline() || now() - lastCheck < 60_000) return
    lastCheck = now()
    reg.update().catch(() => {})
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    launch,
    apply,

    watch({ document, window }) {
      void register() // launch() is skipped on the sign-in return
      let hiddenAt: number | null = null
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          hiddenAt = now()
          return
        }
        const away = hiddenAt === null ? 0 : now() - hiddenAt
        hiddenAt = null
        if (away >= t.resumeMs) void launch()
        else backgroundCheck()
      })
      window.setInterval(() => {
        if (document.visibilityState === 'visible') backgroundCheck()
      }, t.checkEveryMs)
      // A lazily loaded chunk that no longer exists means this page is older than the server: reload
      // into the new version instead of showing a broken screen.
      window.addEventListener('vite:preloadError', (event) => {
        if (reloading || !allowAutoReload()) return
        event.preventDefault()
        void apply()
      })
    },

    async check() {
      const r = await register()
      if (!r || !sw.controller) return 'unavailable'
      lastCheck = now()
      try {
        await r.update()
      } catch {
        return 'failed'
      }
      refreshReady()
      if (hasWaiting(r)) return 'ready'
      return r.installing ? 'downloading' : 'current'
    },
  }
}
