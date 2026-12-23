import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useActiveWorkout, useSettings } from '../../data/hooks'
import { playChime, restChime } from './chime'
import { setRest, useRest } from './restStore'

/** How long "Rest over" stays up. */
const LINGER_MS = 4000
/** Later than this (the phone was asleep), a signal would only confuse. */
const LATE_MS = 2000

function buzz() {
  try {
    navigator.vibrate?.([180, 90, 180])
  } catch {
    // not available (iOS) — ignore
  }
}

/** Signals the end of a rest on whichever screen is open: sound, vibration and a spoken message. */
export function RestAlert() {
  const workoutId = useActiveWorkout()?.id
  const rest = useRest(workoutId)
  const { restSound } = useSettings()
  const [announced, setAnnounced] = useState<number | null>(null)
  const endsAt = rest?.endsAt

  useEffect(() => {
    if (endsAt == null || !workoutId) return
    const signal = setTimeout(() => {
      if (Date.now() - endsAt > LATE_MS) return
      buzz()
      if (restSound !== false) playChime()
      setAnnounced(endsAt)
    }, Math.max(0, endsAt - Date.now()))
    const clear = setTimeout(() => setRest(workoutId, null), Math.max(0, endsAt + LINGER_MS - Date.now()))
    return () => {
      clearTimeout(signal)
      clearTimeout(clear)
    }
  }, [endsAt, workoutId, restSound])

  // The tap that starts the next rest wakes it up again.
  const resting = endsAt != null
  useEffect(() => {
    if (!resting) restChime()
  }, [resting])

  // On <body>, so it is still read out while a sheet makes the page inert.
  return createPortal(
    <div role="status" data-announcer="" className="sr-only">
      {announced != null && announced === endsAt ? 'Rest over' : ''}
    </div>,
    document.body,
  )
}
