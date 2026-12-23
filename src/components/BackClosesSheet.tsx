import { useEffect } from 'react'
import { useBlocker } from 'react-router'
import { closeTopSheet, hasOpenSheet } from './sheetStack'

/** Going back in history while a sheet is open closes the sheet and stays on the screen. */
export function BackClosesSheet() {
  const blocker = useBlocker(({ historyAction }) => historyAction === 'POP' && hasOpenSheet())
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    closeTopSheet()
    blocker.reset()
  }, [blocker])
  return null
}
