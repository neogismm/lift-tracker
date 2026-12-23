// The running rest of a workout, kept per device in localStorage (not synced), so it survives reloads
// and every screen shows the same countdown.
import { useCallback, useSyncExternalStore } from 'react'
import type { RestState } from './rest'

/** A timer that ended longer ago than this is not restored on reload. */
const STALE_MS = 30_000

const keyFor = (workoutId: string) => `lift-tracker:rest:${workoutId}`

/** Last value read or written per workout, with the stored text it belongs to. */
const cache = new Map<string, { raw: string | null; rest: RestState | null }>()
const listeners = new Set<() => void>()

function parse(raw: string | null): RestState | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Partial<RestState>
    if (typeof v.endsAt !== 'number' || typeof v.totalSeconds !== 'number') return null
    return v.endsAt > Date.now() - STALE_MS ? { endsAt: v.endsAt, totalSeconds: v.totalSeconds } : null
  } catch {
    return null
  }
}

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** The running rest, or null. The same object until it changes. */
export function getRest(workoutId: string): RestState | null {
  const key = keyFor(workoutId)
  const raw = stored(key)
  const known = cache.get(key)
  if (known && known.raw === raw) return known.rest
  const rest = parse(raw)
  cache.set(key, { raw, rest })
  return rest
}

export function setRest(workoutId: string, rest: RestState | null) {
  const key = keyFor(workoutId)
  try {
    if (rest) localStorage.setItem(key, JSON.stringify(rest))
    else localStorage.removeItem(key)
  } catch {
    // Private mode / storage full: the timer still works, it just won't survive a reload.
  }
  cache.set(key, { raw: stored(key), rest })
  for (const fn of listeners) fn()
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  // Another tab changed it.
  window.addEventListener('storage', fn)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('storage', fn)
  }
}

export function useRest(workoutId: string | undefined): RestState | null {
  return useSyncExternalStore(
    subscribe,
    useCallback(() => (workoutId ? getRest(workoutId) : null), [workoutId]),
  )
}
