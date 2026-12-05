import { useCallback, useEffect, useRef, useState } from 'react'
import { store } from '../../data/hooks'
import type { Workout } from '../../domain/types'

const DEBOUNCE_MS = 400

export interface WorkoutDraft {
  /** Unsaved local version, or null when the store is up to date. */
  draft: Workout | null
  /**
   * Apply a change to the latest version of the workout. Saved after a short debounce
   * (while typing), or right away with `immediate` (ticks, blur, menu actions).
   */
  update: (fn: (w: Workout) => Workout, opts?: { immediate?: boolean }) => void
  /** Save pending changes now. */
  flush: () => void
  /** Drop pending changes without saving (before deleting the workout). */
  cancel: () => void
  /** Latest version (pending draft or store). */
  latest: () => Workout | undefined
}

/**
 * Local editing buffer for one workout. Edits render immediately from the draft and are written
 * with store.saveWorkout (fire-and-forget), debounced while typing and flushed on blur,
 * when the page is hidden and on unmount — so input survives reloads.
 */
export function useWorkoutDraft(id: string): WorkoutDraft {
  const [draft, setDraft] = useState<Workout | null>(null)
  const draftRef = useRef<Workout | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const latest = useCallback(
    () => draftRef.current ?? store.getSnapshot().workouts.find((w) => w.id === id),
    [id],
  )

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = undefined
    const d = draftRef.current
    if (!d) return
    draftRef.current = null
    store.saveWorkout(d)
    setDraft(null)
  }, [])

  const cancel = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = undefined
    draftRef.current = null
    setDraft(null)
  }, [])

  const update = useCallback(
    (fn: (w: Workout) => Workout, opts?: { immediate?: boolean }) => {
      const base = latest()
      if (!base) return
      const next = fn(base)
      if (next === base) return
      draftRef.current = next
      setDraft(next)
      if (opts?.immediate) {
        flush()
      } else {
        clearTimeout(timer.current)
        timer.current = setTimeout(flush, DEBOUNCE_MS)
      }
    },
    [latest, flush],
  )

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [flush])

  return { draft, update, flush, cancel, latest }
}
