// Pure helpers behind the Today routine preview: "last time → suggested next time".
import { getExerciseSessions, workingSets, type ExerciseSession } from '../../domain/history'
import { suggestNext, type ProgressionTarget, type Suggestion, type SuggestInput } from '../../domain/progression'
import { deltaLabel } from '../../domain/progression/format'
import type { Exercise, ExerciseKind, ExerciseMeta, RoutineDay, RoutineExercise, Settings, Unit, Workout } from '../../domain/types'
import { displayWeight, formatDistance, formatDuration, formatNumber, formatWeight, readableWeight, stepFor } from '../../domain/units'
import { targetLabel } from './summary'

export interface ExercisePreview {
  /** Last session's working sets, e.g. "62.5 × 7·7·6". */
  last?: string
  /** Today's compact suggestion, e.g. "8·8·7", "+2.5 kg" or the first-time target "3 × 5–10". */
  next?: string
}

/** A routine exercise's prescription in the shape the progression engine expects. */
export function targetFromRoutineExercise(re: RoutineExercise): ProgressionTarget {
  return {
    sets: Math.max(1, Math.floor(re.sets) || 1),
    repMin: re.repMin,
    repMax: re.repMax,
    ...(re.targetSeconds != null ? { targetSeconds: re.targetSeconds } : {}),
    ...(re.targetRpe != null ? { targetRpe: re.targetRpe } : {}),
  }
}

// A bug in the progression engine must never take Today down.
function safeSuggestNext(input: SuggestInput): Suggestion | null {
  try {
    return suggestNext(input)
  } catch (err) {
    console.error('suggestNext failed', err)
    return null
  }
}

const num = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v)

function valuesLabel(values: number[]): string {
  return values.join('·')
}

/** The load part of a preview: "62.5", "BW", "+5 kg", "10 kg", or null when unloaded. */
function loadPrefix(weightKg: number, kind: ExerciseKind, unit: Unit): string | null {
  const w = readableWeight(weightKg, unit)
  if (kind === 'bodyweight_reps') {
    if (w === 0) return 'BW'
    return w > 0 ? `+${formatNumber(w)} ${unit}` : `−${formatNumber(-w)} ${unit}`
  }
  if (kind === 'duration') return w ? `${formatNumber(w)} ${unit}` : null
  return w ? formatNumber(w) : null
}

function previewSets(session: ExerciseSession) {
  const working = workingSets(session.sets)
  return working.length > 0 ? working : session.sets
}

function lastLabel(session: ExerciseSession, kind: ExerciseKind, unit: Unit): string | undefined {
  const sets = previewSets(session)

  if (kind === 'distance') {
    const meters = sets.reduce((n, s) => n + (s.meters ?? 0), 0)
    if (meters <= 0) return undefined
    const seconds = sets.reduce((n, s) => n + (s.seconds ?? 0), 0)
    return `${formatDistance(meters, unit)}${seconds > 0 ? ` · ${formatDuration(seconds)}` : ''}`
  }

  const values = sets.map((s) => (kind === 'duration' ? s.seconds : s.reps)).filter(num)
  if (values.length === 0) return undefined
  const top = Math.max(...sets.map((s) => s.weightKg ?? 0))
  const load = loadPrefix(top, kind, unit)
  const body = `${valuesLabel(values)}${kind === 'duration' ? ' s' : ''}`
  return load ? `${load} × ${body}` : body
}

function nextLabel(suggestion: Suggestion, lastTopKg: number, kind: ExerciseKind, unit: Unit, step: number): string | undefined {
  if (suggestion.sets.length === 0) return undefined
  const suggestedTop = Math.max(...suggestion.sets.map((s) => s.weightKg ?? 0))
  const last = displayWeight(lastTopKg, unit)
  const next = displayWeight(suggestedTop, unit)
  // Under half a step is only unit rounding (137.8 → 140 lb), not a change of load.
  if (Math.abs(next - last) >= Math.max(0.005, step / 2)) {
    // A delta only makes sense when last time sat on the step grid; otherwise show the new weight
    // (e.g. right after a kg ↔ lb switch), matching how the logger phrases it.
    const onGrid = step > 0 && Math.abs(last / step - Math.round(last / step)) < 0.01
    return onGrid ? deltaLabel(next - last, unit) : formatWeight(suggestedTop, unit)
  }

  const values = suggestion.sets.map((s) => (kind === 'duration' ? s.seconds : s.reps)).filter(num)
  if (values.length === 0) return undefined
  return `${valuesLabel(values)}${kind === 'duration' ? ' s' : ''}`
}

/** Last session + today's suggestion for one routine exercise. */
export function exercisePreview({
  re,
  exercise,
  history,
  unit,
  step,
  now,
}: {
  re: RoutineExercise
  exercise: Exercise
  /** Past sessions, most recent first (see getExerciseSessions). */
  history: ExerciseSession[]
  unit: Unit
  step: number
  now: number
}): ExercisePreview {
  const session = history[0]
  if (!session) return { next: targetLabel(re) }

  const last = lastLabel(session, exercise.kind, unit)
  if (exercise.kind === 'distance') return { last }

  const target = targetFromRoutineExercise(re)
  const suggestion = safeSuggestNext({ exercise, target, history, unit, step, now })
  if (!suggestion) return { last }

  const sets = previewSets(session)
  const lastTopKg = Math.max(...sets.map((s) => s.weightKg ?? 0))
  return { last, next: nextLabel(suggestion, lastTopKg, exercise.kind, unit, step) }
}

/** All exercise previews for one routine day, keyed by RoutineExercise.id. */
export function previewsForDay({
  day,
  exercisesById,
  workouts,
  settings,
  exerciseMeta,
  now,
}: {
  day: RoutineDay
  exercisesById: Map<string, Exercise>
  workouts: Workout[]
  settings: Settings
  exerciseMeta: Record<string, ExerciseMeta>
  now: number
}): Map<string, ExercisePreview> {
  const map = new Map<string, ExercisePreview>()
  for (const re of day.exercises) {
    const exercise = exercisesById.get(re.exerciseId)
    if (!exercise) continue
    map.set(
      re.id,
      exercisePreview({
        re,
        exercise,
        history: getExerciseSessions(workouts, exercise.id, { limit: 4 }),
        unit: settings.unit,
        step: stepFor(exercise, settings, exerciseMeta[exercise.id]),
        now,
      }),
    )
  }
  return map
}
