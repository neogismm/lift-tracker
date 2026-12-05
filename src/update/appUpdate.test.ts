import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppUpdater, DEFAULT_TIMING, type SwContainer, type SwRegistration, type SwWorker } from './appUpdate'

class FakeWorker implements SwWorker {
  state = 'installing'
  messages: unknown[] = []
  private listeners = new Set<() => void>()
  postMessage(message: unknown) {
    this.messages.push(message)
  }
  addEventListener(_type: 'statechange', listener: () => void) {
    this.listeners.add(listener)
  }
  removeEventListener(_type: 'statechange', listener: () => void) {
    this.listeners.delete(listener)
  }
  emit() {
    this.listeners.forEach((l) => l())
  }
}

class FakeRegistration implements SwRegistration {
  installing: FakeWorker | null = null
  waiting: FakeWorker | null = null
  /** What the next update() finds: nothing, a new worker that starts installing, or a hang/failure. */
  next: 'none' | 'new' | 'hang' | 'fail' = 'none'
  updates = 0
  private found = new Set<() => void>()
  update() {
    this.updates++
    if (this.next === 'hang') return new Promise<never>(() => {})
    if (this.next === 'fail') return Promise.reject(new TypeError('Failed to fetch'))
    if (this.next === 'new') {
      this.installing = new FakeWorker()
      queueMicrotask(() => this.found.forEach((l) => l()))
    }
    return Promise.resolve(this)
  }
  addEventListener(_type: 'updatefound', listener: () => void) {
    this.found.add(listener)
  }
  /** The new worker finished downloading and now waits. */
  finishInstall() {
    const worker = this.installing!
    this.installing = null
    this.waiting = worker
    worker.state = 'installed'
    worker.emit()
  }
}

class FakeContainer implements SwContainer {
  controller: unknown = {}
  reg = new FakeRegistration()
  registered = 0
  private takeover = new Set<() => void>()
  register() {
    this.registered++
    return Promise.resolve(this.reg)
  }
  addEventListener(_type: 'controllerchange', listener: () => void) {
    this.takeover.add(listener)
  }
  /** The waiting worker took over (after SKIP_WAITING). */
  takeOver() {
    this.takeover.forEach((l) => l())
  }
}

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const map = new Map<string, string>()
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) }
}

function setup(opts: { online?: boolean } = {}) {
  const sw = new FakeContainer()
  const reload = vi.fn()
  const order: string[] = []
  const beforeReload = vi.fn(async () => {
    order.push('saved')
  })
  reload.mockImplementation(() => order.push('reload'))
  const session = memoryStorage()
  const updater = createAppUpdater({
    sw,
    scriptUrl: '/sw.js',
    reload,
    beforeReload,
    isOnline: () => opts.online ?? true,
    session,
  })
  return { sw, reg: sw.reg, reload, beforeReload, order, updater, session }
}

beforeEach(() => {
  vi.useFakeTimers()
})

/** Awaits a promise while letting fake timers run (a reload first yields a tick for pending writes). */
async function settle<T>(promise: Promise<T>): Promise<T> {
  await vi.advanceTimersByTimeAsync(1)
  return promise
}

afterEach(() => {
  vi.useRealTimers()
})

describe('launch', () => {
  it('starts right away on a first visit (the page came from the network)', async () => {
    const { sw, reg, updater, reload } = setup()
    sw.controller = null
    await expect(updater.launch()).resolves.toBe('start')
    expect(reg.updates).toBe(0)
    expect(reload).not.toHaveBeenCalled()
  })

  it('starts when there is no new version, without showing "Updating…"', async () => {
    const { updater, reg, reload } = setup()
    const seen: boolean[] = []
    updater.subscribe(() => seen.push(updater.getState().updating))
    await expect(updater.launch()).resolves.toBe('start')
    expect(reg.updates).toBe(1)
    expect(seen).not.toContain(true)
    expect(reload).not.toHaveBeenCalled()
  })

  it('downloads a new version, stores local writes, then reloads into it', async () => {
    const { updater, reg, sw, reload, order } = setup()
    reg.next = 'new'
    const launched = updater.launch()
    await vi.advanceTimersByTimeAsync(0)
    expect(updater.getState().updating).toBe(true)
    const worker = reg.installing!

    reg.finishInstall()
    await expect(settle(launched)).resolves.toBe('reloading')
    expect(worker.messages).toEqual([{ type: 'SKIP_WAITING' }])
    expect(reload).not.toHaveBeenCalled()

    sw.takeOver()
    expect(order).toEqual(['saved', 'reload'])
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMING.takeoverMs)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('starts the current version when the download is slow, and keeps it for later', async () => {
    const { updater, reg, reload } = setup()
    reg.next = 'new'
    const launched = updater.launch()
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMING.downloadMs)
    await expect(launched).resolves.toBe('start')
    expect(updater.getState()).toEqual({ updating: false, ready: false })

    reg.finishInstall()
    expect(updater.getState().ready).toBe(true)
    expect(reload).not.toHaveBeenCalled()
  })

  it('uses a version downloaded earlier without checking again', async () => {
    const { updater, reg, sw, reload } = setup()
    reg.waiting = new FakeWorker()
    reg.waiting.state = 'installed'
    await expect(settle(updater.launch())).resolves.toBe('reloading')
    expect(reg.updates).toBe(0)
    sw.takeOver()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads anyway if the new version never reports taking over', async () => {
    const { updater, reg, reload } = setup()
    reg.waiting = new FakeWorker()
    await settle(updater.launch())
    expect(reload).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMING.takeoverMs)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not wait for the network when offline', async () => {
    const { updater, reg } = setup({ online: false })
    await expect(updater.launch()).resolves.toBe('start')
    expect(reg.updates).toBe(0)
  })

  it('gives up on a slow check after checkMs', async () => {
    const { updater, reg } = setup()
    reg.next = 'hang'
    const launched = updater.launch()
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMING.checkMs)
    await expect(launched).resolves.toBe('start')
  })

  it('starts when the check fails', async () => {
    const { updater, reg } = setup()
    reg.next = 'fail'
    await expect(updater.launch()).resolves.toBe('start')
  })

  it('stops reloading automatically after repeated attempts (no reload loop)', async () => {
    const { updater, reg, session, reload } = setup()
    session.setItem('lift-tracker-update-reloads', JSON.stringify([Date.now(), Date.now()]))
    reg.waiting = new FakeWorker()
    await expect(updater.launch()).resolves.toBe('start')
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMING.takeoverMs)
    expect(reload).not.toHaveBeenCalled()
    expect(updater.getState().updating).toBe(false)
  })
})

describe('while open', () => {
  function page() {
    const document = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState })
    const window = Object.assign(new EventTarget(), { setInterval: globalThis.setInterval })
    const setVisibility = (v: DocumentVisibilityState) => {
      document.visibilityState = v
      document.dispatchEvent(new Event('visibilitychange'))
    }
    return { document, window, setVisibility }
  }

  async function started() {
    const s = setup()
    await s.updater.launch()
    const p = page()
    s.updater.watch({ document: p.document as unknown as Document, window: p.window as unknown as Window })
    return { ...s, ...p }
  }

  it('treats coming back after a long absence as a launch', async () => {
    const { updater, reg, sw, reload, setVisibility } = await started()
    reg.waiting = new FakeWorker()
    setVisibility('hidden')
    vi.setSystemTime(Date.now() + DEFAULT_TIMING.resumeMs)
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(updater.getState().updating).toBe(true)
    sw.takeOver()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('never reloads after a short absence (file picker, share sheet), but checks in the background', async () => {
    const { reg, reload, setVisibility } = await started()
    reg.waiting = new FakeWorker()
    const before = reg.updates
    setVisibility('hidden')
    vi.setSystemTime(Date.now() + 2 * 60_000)
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMING.takeoverMs)
    expect(reload).not.toHaveBeenCalled()
    expect(reg.updates).toBe(before + 1)
  })

  it('checks periodically while visible', async () => {
    const { reg } = await started()
    const before = reg.updates
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMING.checkEveryMs)
    expect(reg.updates).toBe(before + 1)
  })

  it('reloads when a lazily loaded chunk is missing (the page is older than the server)', async () => {
    const { window, reload } = await started()
    const event = new Event('vite:preloadError', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

describe('manual check (Settings)', () => {
  it('reports a download in progress, then ready', async () => {
    const { updater, reg } = setup()
    reg.next = 'new'
    await expect(updater.check()).resolves.toBe('downloading')
    await vi.advanceTimersByTimeAsync(0)
    reg.finishInstall()
    expect(updater.getState().ready).toBe(true)
    reg.next = 'none'
    await expect(updater.check()).resolves.toBe('ready')
  })

  it('reports current, failed and unavailable', async () => {
    const a = setup()
    await expect(a.updater.check()).resolves.toBe('current')
    const b = setup()
    b.reg.next = 'fail'
    await expect(b.updater.check()).resolves.toBe('failed')
    const c = setup()
    c.sw.controller = null
    await expect(c.updater.check()).resolves.toBe('unavailable')
  })
})
