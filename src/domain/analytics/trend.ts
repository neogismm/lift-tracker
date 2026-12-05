import type { Exercise, Workout } from '../types'
import type { ExerciseTrendPoint } from './index'
import { chronological, sessionStats, type SessionStats } from './stats'

function toPoint(exercise: Exercise, st: SessionStats): ExerciseTrendPoint {
  const p: ExerciseTrendPoint = { workoutId: st.workoutId, date: st.date }
  switch (exercise.kind) {
    case 'weight_reps':
      p.e1rmKg = st.e1rm?.value
      p.topSetKg = st.weight?.value
      p.topSetReps = st.weightReps
      p.volumeKg = st.volume
      break
    case 'bodyweight_reps':
      p.bestReps = st.reps?.value
      p.topSetKg = st.weight?.value
      p.topSetReps = st.weightReps
      break
    case 'duration':
      p.bestSeconds = st.duration?.value
      break
    case 'distance':
      p.meters = st.totalMeters
      p.seconds = st.totalSeconds
      break
  }
  for (const k of Object.keys(p) as (keyof ExerciseTrendPoint)[]) if (p[k] === undefined) delete p[k]
  return p
}

/** One point per finished workout containing the exercise (entries in the same workout merged). */
export function trendPoints(workouts: Workout[], exercise: Exercise): ExerciseTrendPoint[] {
  const out: ExerciseTrendPoint[] = []
  for (const w of chronological(workouts)) {
    const st = sessionStats(w, exercise)
    if (st) out.push(toPoint(exercise, st))
  }
  return out
}
