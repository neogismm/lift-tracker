// Pure helpers + reducer for the routine editor (no React).
import { newId } from '../../domain/ids'
import type { Exercise, ExerciseKind, ExerciseMeta, Routine, RoutineDay, RoutineExercise, Settings, Unit } from '../../domain/types'

// ---------- limits ----------

export const MAX_SETS = 20
export const MAX_REPS = 100
export const MAX_SECONDS = 3600
export const DEFAULT_TARGET_SECONDS = 60

// ---------- templates ----------

export interface RoutineTemplate {
  id: string
  label: string
  routineName: string
  days: string[]
}

export const TEMPLATES: RoutineTemplate[] = [
  { id: 'ppl', label: 'Push/Pull/Legs', routineName: 'Push Pull Legs', days: ['Push', 'Pull', 'Legs'] },
  { id: 'upper-lower', label: 'Upper/Lower', routineName: 'Upper Lower', days: ['Upper', 'Lower'] },
  { id: 'full-body', label: 'Full body A/B', routineName: 'Full Body', days: ['Full body A', 'Full body B'] },
  { id: 'blank', label: 'Blank', routineName: 'New routine', days: ['Day 1'] },
]

// ---------- constructors ----------

export function createRoutine(name: string, dayNames: string[], now = Date.now()): Routine {
  return {
    id: newId(),
    name: name.trim() || 'New routine',
    days: dayNames.map((n) => ({ id: newId(), name: n, exercises: [] })),
    createdAt: now,
    updatedAt: now,
  }
}

export function routineFromTemplate(template: RoutineTemplate, name?: string, now = Date.now()): Routine {
  return createRoutine(name?.trim() || template.routineName, template.days, now)
}

/** Deep copy with fresh ids everywhere; never archived. */
export function duplicateRoutine(routine: Routine, now = Date.now()): Routine {
  const { archived: _archived, ...rest } = routine
  return {
    ...rest,
    id: newId(),
    name: `${routine.name} (copy)`,
    days: routine.days.map((d) => ({
      ...d,
      id: newId(),
      exercises: d.exercises.map((e) => ({ ...e, id: newId() })),
    })),
    createdAt: now,
    updatedAt: now,
  }
}

/** A routine row for `exercise` with the user's default prescription. */
export function newRoutineExercise(exercise: Pick<Exercise, 'id' | 'kind'> | { id: string; kind?: ExerciseKind }, settings: Settings): RoutineExercise {
  const kind = exercise.kind ?? 'weight_reps'
  const base = { id: newId(), exerciseId: exercise.id }
  switch (kind) {
    case 'duration':
      return { ...base, sets: settings.defaultSets, repMin: 0, repMax: 0, targetSeconds: DEFAULT_TARGET_SECONDS }
    case 'distance':
      return { ...base, sets: 1, repMin: 0, repMax: 0 }
    default:
      return { ...base, sets: settings.defaultSets, repMin: settings.defaultRepMin, repMax: settings.defaultRepMax }
  }
}

// ---------- summaries ----------

export function exerciseCount(routine: Routine): number {
  return routine.days.reduce((n, d) => n + d.exercises.length, 0)
}

/** "3 × 5–10", "3 × 60 s", "1 set". */
export function prescriptionLabel(rx: RoutineExercise, kind: ExerciseKind): string {
  const sets = `${rx.sets} ×`
  let out: string
  if (kind === 'distance') out = rx.sets === 1 ? '1 set' : `${rx.sets} sets`
  else if (kind === 'duration') out = `${sets} ${rx.targetSeconds ?? DEFAULT_TARGET_SECONDS} s`
  else out = rx.repMin === rx.repMax ? `${sets} ${rx.repMin}` : `${sets} ${rx.repMin}–${rx.repMax}`
  if (rx.targetRpe != null) out += ` @ RPE ${rx.targetRpe}`
  return out
}

// ---------- validation ----------

export interface ExerciseErrors {
  sets?: string
  reps?: string
  targetSeconds?: string
  targetRpe?: string
}

export interface PrescriptionDraft {
  sets?: number
  repMin?: number
  repMax?: number
  targetSeconds?: number
  targetRpe?: number
}

const isInt = (n: number | undefined): n is number => n != null && Number.isInteger(n)

/** Field errors for a (possibly incomplete) prescription. Empty object = valid. */
export function validatePrescription(d: PrescriptionDraft, kind: ExerciseKind): ExerciseErrors {
  const errors: ExerciseErrors = {}
  if (!isInt(d.sets) || d.sets < 1 || d.sets > MAX_SETS) errors.sets = `Sets: 1–${MAX_SETS}`
  if (kind === 'weight_reps' || kind === 'bodyweight_reps') {
    if (!isInt(d.repMin) || !isInt(d.repMax) || d.repMin < 1 || d.repMax > MAX_REPS) {
      errors.reps = `Reps: whole numbers 1–${MAX_REPS}`
    } else if (d.repMin > d.repMax) {
      errors.reps = 'Min reps must be ≤ max reps'
    }
  }
  if (kind === 'duration' && (!isInt(d.targetSeconds) || d.targetSeconds < 1 || d.targetSeconds > MAX_SECONDS)) {
    errors.targetSeconds = `Target: 1–${MAX_SECONDS} s`
  }
  if (d.targetRpe != null && (d.targetRpe < 1 || d.targetRpe > 10 || (d.targetRpe * 2) % 1 !== 0)) {
    errors.targetRpe = 'RPE: 1–10 in 0.5 steps'
  }
  return errors
}

export const hasErrors = (e: ExerciseErrors) => Object.keys(e).length > 0

// ---------- reducer ----------

export type ExercisePatch = Partial<Omit<RoutineExercise, 'id' | 'exerciseId'>>

export type RoutineAction =
  | { type: 'rename'; name: string }
  | { type: 'addDay'; day: RoutineDay }
  | { type: 'renameDay'; dayId: string; name: string }
  | { type: 'removeDay'; dayId: string }
  | { type: 'moveDay'; dayId: string; delta: number }
  /** At the end, or at `index` (undoing a removal). */
  | { type: 'addExercise'; dayId: string; exercise: RoutineExercise; index?: number }
  | { type: 'removeExercise'; dayId: string; rowId: string }
  | { type: 'moveExercise'; dayId: string; rowId: string; delta: number }
  | { type: 'updateExercise'; dayId: string; rowId: string; patch: ExercisePatch }

/** Moves the item at `from` by `delta` positions (clamped). Returns the same array if nothing moves. */
export function moveItem<T>(list: T[], from: number, delta: number): T[] {
  const to = Math.max(0, Math.min(list.length - 1, from + delta))
  if (from < 0 || from >= list.length || to === from) return list
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

const clampInt = (n: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(n)))

/** Enforces the stored invariants: 1 ≤ sets ≤ MAX_SETS, 0 ≤ repMin ≤ repMax, no undefined keys. */
export function normalizeExercise(rx: RoutineExercise): RoutineExercise {
  const out: RoutineExercise = { ...rx }
  out.sets = clampInt(Number.isFinite(rx.sets) ? rx.sets : 1, 1, MAX_SETS)
  out.repMin = clampInt(Number.isFinite(rx.repMin) ? rx.repMin : 0, 0, MAX_REPS)
  out.repMax = Math.max(out.repMin, clampInt(Number.isFinite(rx.repMax) ? rx.repMax : 0, 0, MAX_REPS))
  if (out.targetSeconds != null) out.targetSeconds = clampInt(out.targetSeconds, 1, MAX_SECONDS)
  if (out.targetRpe != null) out.targetRpe = Math.max(1, Math.min(10, Math.round(out.targetRpe * 2) / 2))
  if (out.notes != null && out.notes === '') delete out.notes
  // Firestore rejects undefined values — drop them instead.
  for (const k of Object.keys(out) as (keyof RoutineExercise)[]) if (out[k] === undefined) delete out[k]
  return out
}

function mapDay(routine: Routine, dayId: string, fn: (d: RoutineDay) => RoutineDay): Routine {
  let changed = false
  const days = routine.days.map((d) => {
    if (d.id !== dayId) return d
    const next = fn(d)
    if (next !== d) changed = true
    return next
  })
  return changed ? { ...routine, days } : routine
}

export function routineReducer(state: Routine, action: RoutineAction): Routine {
  switch (action.type) {
    case 'rename':
      return action.name === state.name ? state : { ...state, name: action.name }
    case 'addDay':
      return { ...state, days: [...state.days, action.day] }
    case 'renameDay':
      return mapDay(state, action.dayId, (d) => (d.name === action.name ? d : { ...d, name: action.name }))
    case 'removeDay': {
      const days = state.days.filter((d) => d.id !== action.dayId)
      return days.length === state.days.length ? state : { ...state, days }
    }
    case 'moveDay': {
      const days = moveItem(state.days, state.days.findIndex((d) => d.id === action.dayId), action.delta)
      return days === state.days ? state : { ...state, days }
    }
    case 'addExercise':
      return mapDay(state, action.dayId, (d) => ({
        ...d,
        exercises: d.exercises.toSpliced(action.index ?? d.exercises.length, 0, normalizeExercise(action.exercise)),
      }))
    case 'removeExercise':
      return mapDay(state, action.dayId, (d) => {
        const exercises = d.exercises.filter((e) => e.id !== action.rowId)
        return exercises.length === d.exercises.length ? d : { ...d, exercises }
      })
    case 'moveExercise':
      return mapDay(state, action.dayId, (d) => {
        const exercises = moveItem(d.exercises, d.exercises.findIndex((e) => e.id === action.rowId), action.delta)
        return exercises === d.exercises ? d : { ...d, exercises }
      })
    case 'updateExercise':
      return mapDay(state, action.dayId, (d) => {
        let changed = false
        const exercises = d.exercises.map((e) => {
          if (e.id !== action.rowId) return e
          const next = normalizeExercise({ ...e, ...action.patch })
          if (shallowEqual(next, e)) return e
          changed = true
          return next
        })
        return changed ? { ...d, exercises } : d
      })
  }
}

function shallowEqual(a: object, b: object): boolean {
  const ka = Object.keys(a) as (keyof typeof a)[]
  const kb = Object.keys(b)
  return ka.length === kb.length && ka.every((k) => a[k] === b[k])
}

/** Cleans up what gets written: trimmed names with sensible fallbacks. */
export function sanitizeRoutine(routine: Routine): Routine {
  return {
    ...routine,
    name: routine.name.trim() || 'Untitled routine',
    days: routine.days.map((d, i) => ({ ...d, name: d.name.trim() || `Day ${i + 1}` })),
  }
}

/** Name for a newly added day: "Day N" with the first free N. */
export function nextDayName(routine: Routine): string {
  const names = new Set(routine.days.map((d) => d.name.trim().toLowerCase()))
  let n = routine.days.length + 1
  while (names.has(`day ${n}`)) n++
  return `Day ${n}`
}

// ---------- weight step override (ExerciseMeta) ----------

/** Valid step: > 0 and at most 2 decimals. `undefined` = use the default. */
export function isValidStep(step: number | undefined): boolean {
  return step === undefined || (step > 0 && step <= 100 && Math.abs(step * 100 - Math.round(step * 100)) < 1e-9)
}

export function withStepOverride(
  meta: ExerciseMeta | undefined,
  exerciseId: string,
  unit: Unit,
  step: number | undefined,
  now = Date.now(),
): ExerciseMeta {
  const steps: Partial<Record<Unit, number>> = { ...meta?.step }
  if (step === undefined) delete steps[unit]
  else steps[unit] = step
  const next: ExerciseMeta = { ...meta, exerciseId, updatedAt: now }
  if (Object.keys(steps).length > 0) next.step = steps
  else delete next.step
  return next
}

// ---------- activation ----------

/** True when there is no usable active routine, so a newly created one should become active. */
export function needsActiveRoutine(settings: Settings, routines: Routine[]): boolean {
  const active = routines.find((r) => r.id === settings.activeRoutineId)
  return !active || !!active.archived
}
