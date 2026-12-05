import { useCallback, useRef, useState } from 'react'

export interface UndoNotice {
  /** Changes on every new notice so the timer restarts. */
  id: number
  message: string
  restore: () => void
}

/** One undoable action at a time: showing a new notice replaces (and expires) the previous one. */
export function useUndoNotice() {
  const [notice, setNotice] = useState<UndoNotice | null>(null)
  const nextId = useRef(0)

  const show = useCallback((message: string, restore: () => void) => {
    nextId.current += 1
    setNotice({ id: nextId.current, message, restore })
  }, [])

  const dismiss = useCallback(() => setNotice(null), [])

  return { notice, show, dismiss }
}
