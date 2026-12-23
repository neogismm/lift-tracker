import { useMemo } from 'react'
import { prepareChime } from './chime'
import { adjustRest } from './rest'
import { getRest, setRest, useRest } from './restStore'

/**
 * Wall-clock rest timer for one workout: survives backgrounding and reloads. The countdown is rendered
 * by <RestDock>; <RestAlert> signals the end on every screen and then clears it.
 */
export function useRestTimer(workoutId: string) {
  const rest = useRest(workoutId)
  const actions = useMemo(
    () => ({
      start(seconds: number) {
        if (!(seconds > 0)) return
        prepareChime()
        setRest(workoutId, { endsAt: Date.now() + seconds * 1000, totalSeconds: seconds })
      },
      adjust(deltaSeconds: number) {
        const current = getRest(workoutId)
        if (!current) return
        prepareChime()
        setRest(workoutId, adjustRest(current, deltaSeconds, Date.now()))
      },
      stop() {
        if (getRest(workoutId)) setRest(workoutId, null)
      },
    }),
    [workoutId],
  )
  return { rest, ...actions }
}
