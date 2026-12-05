import { useCallback, useEffect, useRef, useState } from 'react'

export type SaveStatus = 'saved' | 'saving'

/**
 * Debounced autosave. Calls `save(value)` `delay` ms after the last change, and flushes
 * immediately when the page is hidden or the component unmounts (navigating away).
 * `value` must be immutable (a new object per change) — identity is the change signal.
 */
export function useAutosave<T>(value: T, save: (value: T) => void, delay = 400): SaveStatus {
  const [savedValue, setSavedValue] = useState(value)
  const savedRef = useRef(value)
  const latestRef = useRef(value)
  const saveRef = useRef(save)

  useEffect(() => {
    saveRef.current = save
  }, [save])

  const flush = useCallback(() => {
    const latest = latestRef.current
    if (latest === savedRef.current) return
    savedRef.current = latest
    saveRef.current(latest)
    setSavedValue(latest)
  }, [])

  useEffect(() => {
    latestRef.current = value
    if (value === savedRef.current) return
    const t = setTimeout(flush, delay)
    return () => clearTimeout(t)
  }, [value, delay, flush])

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

  return value === savedValue ? 'saved' : 'saving'
}
