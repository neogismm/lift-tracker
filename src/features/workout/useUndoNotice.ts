import { useCallback, useRef, useState } from 'react'

interface Options<T> {
  /** Comes back after newer notices are gone. For anything deleted: losing its undo loses data. */
  keep?: boolean
  /** Whether it can still be undone (what it belongs to may be gone by now). While it can't, it isn't shown. */
  applies?: (now: T) => boolean
}

export interface UndoNotice {
  /** Changes on every new notice so the timer restarts. */
  id: number
  message: string
  restore: () => void
}

const MAX_KEPT = 3

/**
 * Undo notices, newest on top. A new one replaces the last, except `keep` ones, which wait below it.
 * `now` is the document they change, for `applies`.
 */
export function useUndoNotice<T>(now?: T) {
  const [stack, setStack] = useState<(UndoNotice & Options<T>)[]>([])
  const nextId = useRef(0)

  const show = useCallback((message: string, restore: () => void, opts?: Options<T>) => {
    nextId.current += 1
    const notice = { id: nextId.current, message, restore, ...opts }
    setStack((s) => [...s.filter((n) => n.keep).slice(-MAX_KEPT), notice])
  }, [])

  const notice = stack.findLast((n) => now === undefined || !n.applies || n.applies(now)) ?? null
  const shownId = notice?.id
  /** Drops the notice on screen. */
  const dismiss = useCallback(() => setStack((s) => s.filter((n) => n.id !== shownId)), [shownId])
  /** Drops all of them (the thing they undo is finished). */
  const clear = useCallback(() => setStack((s) => (s.length ? [] : s)), [])

  return { notice, show, dismiss, clear }
}
