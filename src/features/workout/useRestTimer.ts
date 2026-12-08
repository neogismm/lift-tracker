import { useCallback, useState } from 'react'
import { adjustRest, type RestState } from './rest'

/** A timer that ended longer ago than this is not restored on reload. */
const STALE_MS = 30_000

const keyFor = (workoutId: string) => `lift-tracker:rest:${workoutId}`

function load(workoutId: string): RestState | null {
  try {
    const raw = localStorage.getItem(keyFor(workoutId))
    if (!raw) return null
    const v = JSON.parse(raw) as Partial<RestState>
    if (typeof v.endsAt !== 'number' || typeof v.totalSeconds !== 'number') return null
    return v.endsAt > Date.now() - STALE_MS ? { endsAt: v.endsAt, totalSeconds: v.totalSeconds } : null
  } catch {
    return null
  }
}

function save(workoutId: string, rest: RestState | null) {
  try {
    if (rest) localStorage.setItem(keyFor(workoutId), JSON.stringify(rest))
    else localStorage.removeItem(keyFor(workoutId))
  } catch {
    // Private mode / storage full: the timer still works, it just won't survive a reload.
  }
}

/**
 * Wall-clock rest timer for one workout: survives backgrounding and reloads (kept per device in
 * localStorage, not synced). The countdown itself is rendered by <RestDock>.
 */
export function useRestTimer(workoutId: string) {
  const [rest, setRestState] = useState<RestState | null>(() => load(workoutId))

  const set = useCallback(
    (next: RestState | null) => {
      save(workoutId, next)
      setRestState(next)
    },
    [workoutId],
  )

  const start = useCallback(
    (seconds: number) => {
      if (!(seconds > 0)) return
      set({ endsAt: Date.now() + seconds * 1000, totalSeconds: seconds })
    },
    [set],
  )

  const adjust = useCallback(
    (deltaSeconds: number) => {
      setRestState((current) => {
        if (!current) return current
        const next = adjustRest(current, deltaSeconds, Date.now())
        save(workoutId, next)
        return next
      })
    },
    [workoutId],
  )

  const stop = useCallback(() => set(null), [set])

  return { rest, start, adjust, stop }
}
