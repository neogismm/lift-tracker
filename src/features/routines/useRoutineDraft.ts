import { useMemo } from 'react'
import { useData, useExercises } from '../../data/hooks'
import { draftRoutine, workoutsUntilDraft, type RoutineDraft } from '../../domain/routineDraft'

/** The routine drafted from this user's workouts, or how many more it takes. Skipped unless `needed`. */
export function useRoutineDraft(needed: boolean): { draft: RoutineDraft | null; workoutsLeft: number } {
  const { workouts, settings } = useData()
  const { byId } = useExercises()
  return useMemo(() => {
    const draft = needed ? draftRoutine({ workouts, exercisesById: byId, settings }) : null
    return { draft, workoutsLeft: needed && !draft ? workoutsUntilDraft(workouts, byId) : 0 }
  }, [needed, workouts, byId, settings])
}
