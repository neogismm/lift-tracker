// Pure helpers for the workout logger. No React here — everything is unit-tested in logic.test.ts.
import type { PersonalRecord, PRKind } from '../../domain/analytics'
import { isWorkingSet, previousSetFor, type ExerciseSession } from '../../domain/history'
import { newId } from '../../domain/ids'
import type { ProgressionTarget, Suggestion } from '../../domain/progression'
import type { Exercise, ExerciseKind, Settings, SetType, Unit, Workout, WorkoutExercise, WorkoutSet } from '../../domain/types'
import { displayWeight, formatDistance, formatDuration, formatNumber, formatWeight, formatWhole, kgToUnit, readableWeight } from '../../domain/units'

export type ValueField = 'weightKg' | 'reps' | 'seconds' | 'meters'
export type SetValues = Partial<Pick<WorkoutSet, ValueField>>

/** The two input columns of a set row, in display order. */
export const FIELDS: Record<ExerciseKind, readonly [ValueField, ValueField]> = {
  weight_reps: ['weightKg', 'reps'],
  bodyweight_reps: ['weightKg', 'reps'],
  duration: ['seconds', 'weightKg'],
  distance: ['meters', 'seconds'],
}

/** Fields a set needs before it can be ticked. */
export const REQUIRED: Record<ExerciseKind, readonly ValueField[]> = {
  weight_reps: ['weightKg', 'reps'],
  bodyweight_reps: ['reps'],
  duration: ['seconds'],
  distance: ['meters'],
}

/** Highest value a set accepts; anything above is a typing mistake. */
export const MAX_VALUE: Record<ValueField, number> = {
  weightKg: 1000,
  reps: 999,
  seconds: 24 * 3600,
  meters: 1_000_000,
}

/** The first field that is missing, zero or impossibly high, so the set can't be logged like this. */
export function invalidField(set: SetValues, kind: ExerciseKind): ValueField | undefined {
  return FIELDS[kind].find((f) => {
    const v = set[f]
    if (v == null) return REQUIRED[kind].includes(f)
    if (Math.abs(v) > MAX_VALUE[f] + 1e-6) return true
    return f !== 'weightKg' && !(v > 0)
  })
}

/** What to tell the user when `invalidField` picked `field`. */
export function fieldProblem(field: ValueField, value: number | null | undefined, unit: Unit): string {
  const tooHigh = value != null && Math.abs(value) > MAX_VALUE[field]
  switch (field) {
    case 'weightKg':
      return tooHigh ? `${formatWhole(Math.floor(displayWeight(MAX_VALUE.weightKg, unit)))} ${unit} is the most you can log` : 'Enter a weight'
    case 'reps':
      return `Enter 1 to ${MAX_VALUE.reps} reps`
    case 'seconds':
      return tooHigh ? 'A set can last 24 hours at most' : 'Enter a time'
    case 'meters':
      return tooHigh ? `${formatDistance(MAX_VALUE.meters, unit)} is the most you can log` : 'Enter a distance'
  }
}

export const SET_TYPES: SetType[] = ['warmup', 'working', 'drop', 'failure']

export const SET_TYPE_LABEL: Record<SetType, string> = {
  warmup: 'Warm-up',
  working: 'Working',
  drop: 'Drop set',
  failure: 'Failure',
}

/** Picks the value fields relevant to `kind` that are actually set. */
export function valuesOf(set: SetValues | undefined, kind: ExerciseKind): SetValues {
  const out: SetValues = {}
  if (!set) return out
  for (const f of FIELDS[kind]) if (set[f] != null) out[f] = set[f]
  return out
}

export function hasValues(set: SetValues, kind: ExerciseKind): boolean {
  return FIELDS[kind].some((f) => set[f] != null)
}

/** Position of `sets[index]` among the sets of the same type (0-based). */
export function indexWithinType(sets: WorkoutSet[], index: number): number {
  const type = sets[index]?.type
  let n = 0
  for (let i = 0; i < index; i++) if (sets[i].type === type) n++
  return n
}

/** Badge text: 1, 2, 3 … for working sets, W / D / F otherwise. */
export function setBadge(sets: WorkoutSet[], index: number): string {
  const type = sets[index].type
  if (type === 'warmup') return 'W'
  if (type === 'drop') return 'D'
  if (type === 'failure') return 'F'
  return String(indexWithinType(sets, index) + 1)
}

/**
 * What an empty set row shows as placeholders (and copies in when ticked).
 * Working sets: the progression suggestion for that position, else the previous session's set.
 * Other set types: the previous session's set of the same type.
 *
 * For weight_reps / duration, fields the suggestion leaves out fall back to the previous values
 * (e.g. a duration suggestion that only sets seconds keeps last time's added weight).
 * For bodyweight_reps the suggestion is taken as-is: an undefined weight there means "no added weight".
 */
export function placeholderFor(args: {
  kind: ExerciseKind
  type: SetType
  indexWithinType: number
  suggestion: Suggestion | null
  previous: WorkoutSet | undefined
}): SetValues {
  const { kind, type, suggestion } = args
  const prev = valuesOf(args.previous, kind)
  if (type === 'working' && suggestion && suggestion.sets.length > 0) {
    const s = suggestion.sets[Math.min(args.indexWithinType, suggestion.sets.length - 1)]
    const sug = valuesOf(s, kind)
    if (Object.keys(sug).length === 0) return prev
    return kind === 'bodyweight_reps' ? sug : { ...prev, ...sug }
  }
  return prev
}

/** Previous set + placeholder for `sets[index]` of an entry. */
export function resolveRow(
  sets: WorkoutSet[],
  index: number,
  kind: ExerciseKind,
  session: ExerciseSession | undefined,
  suggestion: Suggestion | null,
): { previous: WorkoutSet | undefined; placeholder: SetValues } {
  const set = sets[index]
  const idx = indexWithinType(sets, index)
  const previous = previousSetFor(session, set.type, idx)
  const placeholder = placeholderFor({ kind, type: set.type, indexWithinType: idx, suggestion, previous })
  if (Object.values(placeholder).some((v) => v != null)) return { previous, placeholder }
  // No history: offer what was just logged in this exercise, so the next set is one tap too.
  const logged = sets.slice(0, index).findLast((s) => s.done && s.type === set.type)
  return { previous, placeholder: logged ? valuesOf(logged, kind) : placeholder }
}

export type CompleteResult = { set: WorkoutSet; missing?: undefined } | { set: WorkoutSet; missing: ValueField }

/**
 * Tick a set: empty fields take the placeholder values. If a field is still empty or invalid,
 * the set is returned not-done with `missing` = the field to focus.
 */
export function completeSet(set: WorkoutSet, kind: ExerciseKind, placeholder: SetValues, now: number): CompleteResult {
  const filled: WorkoutSet = { ...set }
  for (const f of FIELDS[kind]) if (filled[f] == null && placeholder[f] != null) filled[f] = placeholder[f]
  const missing = invalidField(filled, kind)
  if (missing) return { set: { ...filled, done: false }, missing }
  return { set: { ...filled, done: true, completedAt: now } }
}

/** Applies a patch; `undefined` removes the key (Firestore rejects undefined values). */
export function patchSet(set: WorkoutSet, patch: Partial<WorkoutSet>): WorkoutSet {
  const next = { ...set, ...patch } as Record<string, unknown>
  for (const k of Object.keys(patch)) if (next[k] === undefined) delete next[k]
  return next as unknown as WorkoutSet
}

export function uncompleteSet(set: WorkoutSet): WorkoutSet {
  const next: WorkoutSet = { ...set, done: false }
  delete next.completedAt
  return next
}

// ---------- finishing ----------

export type KindOf = (exerciseId: string) => ExerciseKind

/** Unticked sets that have at least one value typed in (the "log or discard?" question). */
export function countUntickedWithValues(workout: Workout, kindOf: KindOf): number {
  let n = 0
  for (const e of workout.exercises) {
    const kind = kindOf(e.exerciseId)
    for (const s of e.sets) if (!s.done && hasValues(s, kind)) n++
  }
  return n
}

/** Logged sets that count (no warm-ups): the number shown for a finished workout everywhere. */
export function workingSetCount(workout: Workout): number {
  return workout.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done && s.type !== 'warmup').length, 0)
}

export function countDoneSets(workout: Workout): number {
  return workout.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0)
}

/**
 * Cleanup before finishing/saving: empty unticked sets are dropped; unticked sets with values are
 * either logged (placeholders fill their gaps, as when ticking) or dropped. Exercises left without
 * sets are removed. Does not touch startedAt/endedAt.
 */
export function finalizeWorkout(
  workout: Workout,
  opts: {
    logUnticked: boolean
    kindOf: KindOf
    placeholderOf?: (entryId: string, setId: string) => SetValues
    now: number
  },
): Workout {
  const exercises: WorkoutExercise[] = []
  for (const e of workout.exercises) {
    const kind = opts.kindOf(e.exerciseId)
    const sets: WorkoutSet[] = []
    for (const s of e.sets) {
      if (s.done) {
        sets.push(s)
        continue
      }
      if (!opts.logUnticked || !hasValues(s, kind)) continue
      const res = completeSet(s, kind, opts.placeholderOf?.(e.id, s.id) ?? {}, opts.now)
      if (!res.missing) sets.push(res.set)
    }
    if (sets.length > 0) exercises.push({ ...e, sets })
  }
  return { ...workout, exercises }
}

/** Σ weight × reps over done working/failure sets, ×2 for per-hand exercises. KG. */
export function workoutVolumeKg(workout: Workout, exercisesById: Map<string, Exercise>): number {
  let total = 0
  for (const e of workout.exercises) {
    const ex = exercisesById.get(e.exerciseId)
    if (!ex || (ex.kind !== 'weight_reps' && ex.kind !== 'bodyweight_reps')) continue
    const mult = ex.perHand ? 2 : 1
    for (const s of e.sets) {
      if (!s.done || !isWorkingSet(s)) continue
      if (!(s.weightKg != null && s.weightKg > 0) || !(s.reps != null && s.reps > 0)) continue
      total += s.weightKg * s.reps * mult
    }
  }
  return total
}

export interface WorkoutSummary {
  durationMs: number
  sets: number
  volumeKg: number
}

export function summarizeWorkout(workout: Workout, exercisesById: Map<string, Exercise>): WorkoutSummary {
  return {
    durationMs: Math.max(0, (workout.endedAt ?? workout.startedAt) - workout.startedAt),
    sets: workingSetCount(workout),
    volumeKg: workoutVolumeKg(workout, exercisesById),
  }
}

// ---------- building / editing ----------

/** Sets or clears (removes the key) a notes field. */
export function withNotes<T extends { notes?: string }>(obj: T, notes: string | undefined): T {
  const next = { ...obj }
  if (notes) next.notes = notes
  else delete next.notes
  return next
}

export function emptySet(type: SetType = 'working'): WorkoutSet {
  return { id: newId(), type, done: false }
}

export function effectiveTarget(entry: WorkoutExercise, settings: Settings, kind: ExerciseKind): ProgressionTarget {
  if (entry.target) return entry.target
  return {
    sets: kind === 'distance' ? 1 : settings.defaultSets,
    repMin: settings.defaultRepMin,
    repMax: settings.defaultRepMax,
    ...(kind === 'duration' ? { targetSeconds: 60 } : {}),
  }
}

/** New entry from "Add exercise": settings defaults, N empty working sets (1 for distance). */
export function newEntry(exercise: Exercise, settings: Settings): WorkoutExercise {
  const sets = exercise.kind === 'distance' ? 1 : Math.max(1, settings.defaultSets)
  return {
    id: newId(),
    exerciseId: exercise.id,
    target: {
      sets,
      repMin: settings.defaultRepMin,
      repMax: settings.defaultRepMax,
      ...(exercise.kind === 'duration' ? { targetSeconds: 60 } : {}),
    },
    sets: Array.from({ length: sets }, () => emptySet()),
  }
}

/** "+ Add set": copies the last set's values (not done). */
export function addSet(entry: WorkoutExercise): WorkoutExercise {
  const last = entry.sets[entry.sets.length - 1]
  const next: WorkoutSet = last
    ? {
        id: newId(),
        type: last.type === 'failure' ? 'working' : last.type,
        done: false,
        ...(last.weightKg != null ? { weightKg: last.weightKg } : {}),
        ...(last.reps != null ? { reps: last.reps } : {}),
        ...(last.seconds != null ? { seconds: last.seconds } : {}),
        ...(last.meters != null ? { meters: last.meters } : {}),
      }
    : emptySet()
  return { ...entry, sets: [...entry.sets, next] }
}

/** Swap the exercise; keep the sets, but clear their values if the kind changed. */
export function swapExercise(entry: WorkoutExercise, from: ExerciseKind, to: Exercise): WorkoutExercise {
  const sets = from === to.kind ? entry.sets : entry.sets.map((s) => ({ id: s.id, type: s.type, done: false }))
  return { ...entry, exerciseId: to.id, sets }
}

/**
 * Puts the exercise from before a swap back, without losing what was logged or noted since: sets of the same kind
 * stay as they are now, and if the swap had cleared them and new ones were logged, both exercises are kept.
 */
export function undoSwap(workout: Workout, before: WorkoutExercise, sameKind: boolean): Workout {
  const index = workout.exercises.findIndex((e) => e.id === before.id)
  if (index < 0) return workout
  const now = workout.exercises[index]
  if (sameKind) return mapEntry(workout, before.id, (e) => ({ ...e, exerciseId: before.exerciseId }))
  if (!now.sets.some((s) => s.done)) return mapEntry(workout, before.id, (e) => ({ ...e, exerciseId: before.exerciseId, sets: before.sets }))
  if (!before.sets.some((s) => s.done)) return workout
  return insertEntryAt(workout, index, { ...before, id: newId(), sets: before.sets.map((s) => ({ ...s, id: newId() })) })
}

export function moveEntry(workout: Workout, entryId: string, dir: -1 | 1): Workout {
  const i = workout.exercises.findIndex((e) => e.id === entryId)
  const j = i + dir
  if (i < 0 || j < 0 || j >= workout.exercises.length) return workout
  const exercises = [...workout.exercises]
  ;[exercises[i], exercises[j]] = [exercises[j], exercises[i]]
  return { ...workout, exercises }
}

export function mapEntry(workout: Workout, entryId: string, fn: (e: WorkoutExercise) => WorkoutExercise): Workout {
  return { ...workout, exercises: workout.exercises.map((e) => (e.id === entryId ? fn(e) : e)) }
}

export function mapSet(workout: Workout, entryId: string, setId: string, fn: (s: WorkoutSet) => WorkoutSet): Workout {
  return mapEntry(workout, entryId, (e) => ({ ...e, sets: e.sets.map((s) => (s.id === setId ? fn(s) : s)) }))
}

export function removeEntry(workout: Workout, entryId: string): Workout {
  return { ...workout, exercises: workout.exercises.filter((e) => e.id !== entryId) }
}

export function removeSet(workout: Workout, entryId: string, setId: string): Workout {
  return mapEntry(workout, entryId, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) }))
}

// ---------- live logger ----------

export interface WorkoutProgress {
  done: number
  total: number
}

/** Ticked / total sets in the workout (every set type). */
export function workoutProgress(workout: Workout): WorkoutProgress {
  let done = 0
  let total = 0
  for (const entry of workout.exercises) {
    for (const set of entry.sets) {
      total++
      if (set.done) done++
    }
  }
  return { done, total }
}

export interface SetRef {
  entryId: string
  setId: string
}

/**
 * The next set to tick after `setId`: the next unticked set of the same exercise, else the first
 * unticked set of a following exercise. Undefined when everything after it is done.
 */
export function nextUntickedSet(workout: Workout, entryId: string, setId: string): SetRef | undefined {
  const ei = workout.exercises.findIndex((e) => e.id === entryId)
  if (ei < 0) return undefined
  const entry = workout.exercises[ei]
  const si = entry.sets.findIndex((s) => s.id === setId)
  if (si < 0) return undefined
  for (let i = si + 1; i < entry.sets.length; i++) {
    if (!entry.sets[i].done) return { entryId, setId: entry.sets[i].id }
  }
  for (let j = ei + 1; j < workout.exercises.length; j++) {
    const next = workout.exercises[j].sets.find((s) => !s.done)
    if (next) return { entryId: workout.exercises[j].id, setId: next.id }
  }
  return undefined
}

/**
 * The set the user is most likely about to do: the next unticked set after the most recently
 * completed one, else the first unticked set. Undefined when everything is done.
 */
export function currentSet(workout: Workout): SetRef | undefined {
  let last: SetRef | undefined
  let lastAt = -Infinity
  for (const entry of workout.exercises) {
    for (const set of entry.sets) {
      if (set.done && set.completedAt != null && set.completedAt > lastAt) {
        lastAt = set.completedAt
        last = { entryId: entry.id, setId: set.id }
      }
    }
  }
  const next = last ? nextUntickedSet(workout, last.entryId, last.setId) : undefined
  if (next) return next
  for (const entry of workout.exercises) {
    const set = entry.sets.find((s) => !s.done)
    if (set) return { entryId: entry.id, setId: set.id }
  }
  return undefined
}

export interface SuggestionChip {
  /** Short label, e.g. "↑ +1 rep" or "↓ Deload". */
  label: string
  tone: 'up' | 'down' | 'same'
}

/**
 * Compact label for a progression suggestion. Values are derived from the suggested sets compared
 * with the previous session's first working set; `step` is the fallback when no delta can be read.
 */
export function suggestionChip(
  suggestion: Suggestion,
  opts: { unit: Unit; step?: number; previous?: WorkoutSet },
): SuggestionChip {
  const { unit, previous } = opts
  const first = suggestion.sets[0]
  switch (suggestion.kind) {
    case 'add_reps': {
      const delta = first?.reps != null && previous?.reps != null ? first.reps - previous.reps : 1
      const n = Math.max(1, delta)
      return { label: `↑ +${n} ${n === 1 ? 'rep' : 'reps'}`, tone: 'up' }
    }
    case 'add_weight':
    case 'add_load': {
      // Assisted set moving to unassisted bodyweight (the suggested weight is omitted when it is 0).
      if (suggestion.kind === 'add_load' && first?.weightKg == null && previous?.weightKg != null && previous.weightKg < 0) {
        return { label: '↑ BW', tone: 'up' }
      }
      const deltaKg = first?.weightKg != null && previous?.weightKg != null ? first.weightKg - previous.weightKg : first?.weightKg
      const delta = deltaKg != null ? displayWeight(deltaKg, unit) : undefined
      if (delta != null && Math.abs(delta) > 0.001) {
        const sign = delta > 0 ? '+' : MINUS
        return { label: `↑ ${sign}${formatNumber(Math.abs(delta))} ${unit}`, tone: 'up' }
      }
      if (opts.step != null && opts.step > 0) return { label: `↑ +${formatNumber(opts.step)} ${unit}`, tone: 'up' }
      return { label: '↑ Load', tone: 'up' }
    }
    case 'add_time': {
      const delta = first?.seconds != null && previous?.seconds != null ? first.seconds - previous.seconds : 5
      const n = Math.max(1, Math.round(delta))
      return { label: `↑ +${n} s`, tone: 'up' }
    }
    case 'deload':
      return { label: '↓ Deload', tone: 'down' }
    case 'layoff':
      return { label: '↓ Back off', tone: 'down' }
    case 'repeat':
      return { label: '= Repeat', tone: 'same' }
  }
}

// ---------- undo ----------

/** Put a deleted set back at its old position (undo). */
export function insertSetAt(workout: Workout, entryId: string, index: number, set: WorkoutSet): Workout {
  return mapEntry(workout, entryId, (e) => {
    const sets = [...e.sets]
    sets.splice(Math.max(0, Math.min(index, sets.length)), 0, set)
    return { ...e, sets }
  })
}

/** Put a removed exercise back at its old position (undo). */
export function insertEntryAt(workout: Workout, index: number, entry: WorkoutExercise): Workout {
  const exercises = [...workout.exercises]
  exercises.splice(Math.max(0, Math.min(index, exercises.length)), 0, entry)
  return { ...workout, exercises }
}

// ---------- drag reorder ----------

/** Move an entry to `index` (its final position in the full list). */
export function moveEntryTo(workout: Workout, entryId: string, index: number): Workout {
  const from = workout.exercises.findIndex((e) => e.id === entryId)
  if (from < 0) return workout
  const to = Math.max(0, Math.min(index, workout.exercises.length - 1))
  if (to === from) return workout
  const exercises = [...workout.exercises]
  const [item] = exercises.splice(from, 1)
  exercises.splice(to, 0, item)
  return { ...workout, exercises }
}

/** `items` with `id` moved to `index`, for rendering the list live while dragging. */
export function orderWithDragged<T extends { id: string }>(items: T[], id: string, index: number): T[] {
  const dragged = items.find((i) => i.id === id)
  if (!dragged) return items
  const others = items.filter((i) => i.id !== id)
  others.splice(Math.max(0, Math.min(index, others.length)), 0, dragged)
  return others
}

/** Insertion index for a drag: how many other cards' midpoints are above the pointer. */
export function dragIndex(rects: { top: number; height: number }[], pointerY: number): number {
  let n = 0
  for (const r of rects) if (pointerY > r.top + r.height / 2) n++
  return n
}

/** Pixels per frame to autoscroll while dragging near a viewport edge (negative = up). */
export function autoscrollSpeed(pointerY: number, viewportHeight: number, edge = 96, max = 16): number {
  if (pointerY < edge) return -Math.max(1, Math.round(max * (1 - Math.max(0, pointerY) / edge)))
  if (pointerY > viewportHeight - edge) {
    return Math.max(1, Math.round(max * (1 - Math.max(0, viewportHeight - pointerY) / edge)))
  }
  return 0
}

// ---------- summary ----------

export interface PRGroup {
  exerciseId: string
  prs: PersonalRecord[]
}

/** One group per exercise, preserving the order PRs were detected in. */
export function groupPRsByExercise(prs: PersonalRecord[]): PRGroup[] {
  const groups: PRGroup[] = []
  const byExercise = new Map<string, PRGroup>()
  for (const pr of prs) {
    let group = byExercise.get(pr.exerciseId)
    if (!group) {
      group = { exerciseId: pr.exerciseId, prs: [] }
      byExercise.set(pr.exerciseId, group)
      groups.push(group)
    }
    group.prs.push(pr)
  }
  return groups
}

// ---------- formatting / parsing ----------

const MINUS = '−'

export function fmtWeight(kg: number, unit: Unit): string {
  const v = readableWeight(kg, unit)
  return v < 0 ? `${MINUS}${formatNumber(-v)}` : formatNumber(v)
}

/** Signed weight for bodyweight exercises: "+10", "−10", "BW". */
export function fmtAddedWeight(kg: number | undefined, unit: Unit): string {
  if (kg == null || displayWeight(kg, unit) === 0) return 'BW'
  return kg > 0 ? `+${fmtWeight(kg, unit)}` : fmtWeight(kg, unit)
}

/** "3 × 5–10", "3 × 0:45", "1 set". */
export function targetLine(target: ProgressionTarget, kind: ExerciseKind): string {
  const rpe = target.targetRpe != null ? ` @ RPE ${target.targetRpe}` : ''
  if (kind === 'distance') return `${target.sets} ${target.sets === 1 ? 'set' : 'sets'}`
  if (kind === 'duration') return `${target.sets} × ${formatDuration(target.targetSeconds ?? 60)}${rpe}`
  const reps = target.repMin === target.repMax ? `${target.repMin}` : `${target.repMin}–${target.repMax}`
  return `${target.sets} × ${reps}${rpe}`
}

/**
 * Parses a time typed on a number pad. "1:15" → 75, "1:02:05" → 3725.
 * Digits only work like a timer: the last two digits are seconds ("115" → 75, "45" → 45, "2000" → 1200).
 * Returns null for text that isn't a time (yet).
 */
export function parseTime(text: string): number | null {
  const t = text.trim()
  if (t === '') return null
  if (t.includes(':')) {
    const parts = t.split(':')
    if (parts.length > 3 || parts.some((p) => !/^\d*$/.test(p))) return null
    return parts.reduce((acc, p) => acc * 60 + (p === '' ? 0 : Number(p)), 0)
  }
  if (!/^\d+$/.test(t)) return null
  if (t.length <= 2) return Number(t)
  return Number(t.slice(0, -2)) * 60 + Number(t.slice(-2))
}

/** Decimal number typed by the user ("62,5" ok). Null while incomplete/invalid ("-", "1.2.3"). */
export function parseDecimal(text: string): number | null {
  const t = text.trim().replace(',', '.').replace(MINUS, '-')
  if (t === '' || t === '-' || t === '.' || t === '-.') return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

export function parseInteger(text: string): number | null {
  const t = text.trim()
  return /^\d+$/.test(t) ? Number(t) : null
}

// ---------- summary ----------

export const PR_LABEL: Record<PRKind, string> = {
  weight: 'Heaviest weight',
  e1rm: 'Best est. 1RM',
  reps: 'Most reps',
  volume: 'Most volume',
  duration: 'Longest hold',
  distance: 'Longest distance',
  pace: 'Fastest pace',
}

const SEC_PER_KM_TO_PER_MI = 1.609344

export function formatPRValue(kind: PRKind, value: number, unit: Unit): string {
  switch (kind) {
    case 'weight':
      return formatWeight(value, unit)
    case 'e1rm':
      return `${formatNumber(kgToUnit(value, unit), 1)} ${unit}`
    case 'volume':
      return formatVolume(value, unit)
    case 'reps':
      return `${value} reps`
    case 'duration':
      return formatDuration(value)
    case 'distance':
      return formatDistance(value, unit)
    case 'pace':
      return unit === 'kg' ? `${formatDuration(value)} /km` : `${formatDuration(value * SEC_PER_KM_TO_PER_MI)} /mi`
  }
}

/** "45 min", "1h 5m". */
export function formatMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  if (m < 60) return `${m} min`
  return m % 60 === 0 ? `${m / 60}h` : `${Math.floor(m / 60)}h ${m % 60}m`
}

export function formatVolume(kg: number, unit: Unit): string {
  return `${formatWhole(displayWeight(kg, unit))} ${unit}`
}

// ---------- dates (edit mode) ----------

/** ms → value for <input type="datetime-local"> in local time. */
export function toLocalInputValue(ms: number): string {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** ms → value for <input type="date"> in local time. */
export function toLocalDateValue(ms: number): string {
  return toLocalInputValue(ms).slice(0, 10)
}

/** ms → value for <input type="time"> in local time. */
export function toLocalTimeValue(ms: number): string {
  return toLocalInputValue(ms).slice(11, 16)
}

export function fromLocalInputValue(value: string): number | null {
  if (!value) return null
  const ms = new Date(value).getTime()
  return Number.isNaN(ms) ? null : ms
}
