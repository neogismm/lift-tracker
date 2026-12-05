import { useEffect } from 'react'

interface Sentinel {
  release(): Promise<void>
}
type WakeLockNavigator = Navigator & { wakeLock?: { request(type: 'screen'): Promise<Sentinel> } }

/** Keeps the screen on while `enabled` (Wake Lock API). Silently does nothing where unsupported. */
export function useWakeLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined') return
    const wakeLock = (navigator as WakeLockNavigator).wakeLock
    if (!wakeLock) return
    let sentinel: Sentinel | null = null
    let cancelled = false

    const acquire = async () => {
      if (cancelled || document.visibilityState !== 'visible') return
      try {
        const s = await wakeLock.request('screen')
        if (cancelled) void s.release().catch(() => {})
        else sentinel = s
      } catch {
        // denied / low battery / not allowed — ignore
      }
    }
    // The lock is dropped when the tab is hidden; take it again when we come back.
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void acquire()
    }

    void acquire()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisibility)
      void sentinel?.release().catch(() => {})
      sentinel = null
    }
  }, [enabled])
}
