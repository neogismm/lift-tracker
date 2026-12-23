// Export / import of all user data. Pure — no React, no store access.
//   buildExport(snapshot)  → ExportData (the JSON backup format)
//   parseImport(text)      → ExportData (validated + normalized; throws ImportError with a readable message)
//   toCsv(workouts, …)     → one row per done set, RFC 4180 quoting
import { defaultSettings } from './defaults'
import type {
  BodyweightEntry,
  Equipment,
  Exercise,
  ExerciseGoal,
  ExerciseKind,
  ExerciseMeta,
  ExportData,
  PlateConfig,
  Routine,
  RoutineDay,
  RoutineExercise,
  Settings,
  SetType,
  Unit,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from './types'
import { EQUIPMENT } from './types'
import { displayWeight, distanceUnit, metersToDisplay } from './units'

export const EXPORT_VERSION = 1 as const

/** The parts of the store snapshot that make up an export. */
export interface ExportSource {
  settings: Settings
  routines: Routine[]
  workouts: Workout[]
  customExercises: Exercise[]
  exerciseMeta: Record<string, ExerciseMeta>
  /** Optional: snapshots from before the bodyweight log simply omit it. */
  bodyweight?: BodyweightEntry[]
}

export function buildExport(snapshot: ExportSource, now: number = Date.now()): ExportData {
  return {
    version: EXPORT_VERSION,
    exportedAt: now,
    settings: snapshot.settings,
    routines: snapshot.routines,
    workouts: snapshot.workouts,
    customExercises: snapshot.customExercises,
    exerciseMeta: Object.values(snapshot.exerciseMeta).sort((a, b) => a.exerciseId.localeCompare(b.exerciseId)),
    bodyweight: [...(snapshot.bodyweight ?? [])].sort((a, b) => b.date.localeCompare(a.date)),
  }
}

/** Short human summary of an export, shown before an import replaces data. */
export interface ExportSummary {
  workouts: number
  sets: number
  routines: number
  customExercises: number
  exerciseMeta: number
  bodyweight?: number
  /** startedAt of the oldest / newest workout. */
  firstWorkoutAt?: number
  lastWorkoutAt?: number
}

export function summarizeExport(data: ExportData): ExportSummary {
  let sets = 0
  for (const w of data.workouts) for (const e of w.exercises) sets += e.sets.filter((s) => s.done).length
  const starts = data.workouts.map((w) => w.startedAt)
  return {
    workouts: data.workouts.length,
    sets,
    routines: data.routines.length,
    customExercises: data.customExercises.length,
    exerciseMeta: data.exerciseMeta.length,
    bodyweight: data.bodyweight?.length ?? 0,
    firstWorkoutAt: starts.length ? Math.min(...starts) : undefined,
    lastWorkoutAt: starts.length ? Math.max(...starts) : undefined,
  }
}

// ---------- import ----------

export class ImportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ImportError'
  }
}

type Obj = Record<string, unknown>

const KINDS: ExerciseKind[] = ['weight_reps', 'bodyweight_reps', 'duration', 'distance']
const SET_TYPES: SetType[] = ['warmup', 'working', 'drop', 'failure']

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function fail(path: string, message: string): never {
  throw new ImportError(`${path}: ${message}`)
}

function obj(v: unknown, path: string): Obj {
  if (!isObj(v)) fail(path, 'expected an object')
  return v
}

function list(v: unknown, path: string): unknown[] {
  if (v === undefined || v === null) return []
  if (!Array.isArray(v)) fail(path, 'expected a list')
  return v
}

function reqString(o: Obj, key: string, path: string): string {
  const v = o[key]
  if (typeof v !== 'string' || v === '') fail(path, `missing "${key}"`)
  return v
}

function str(o: Obj, key: string, fallback: string, path: string): string {
  const v = o[key]
  if (v === undefined || v === null) return fallback
  if (typeof v !== 'string') fail(path, `"${key}" must be text`)
  return v
}

function num(o: Obj, key: string, fallback: number, path: string): number {
  const v = o[key]
  if (v === undefined || v === null) return fallback
  if (!isNum(v)) fail(path, `"${key}" must be a number`)
  return v
}

function reqNum(o: Obj, key: string, path: string): number {
  const v = o[key]
  if (!isNum(v)) fail(path, `missing "${key}"`)
  return v
}

function oneOf<T extends string>(o: Obj, key: string, allowed: readonly T[], fallback: T, path: string): T {
  const v = o[key]
  if (v === undefined || v === null) return fallback
  if (!allowed.includes(v as T)) fail(path, `"${key}" must be one of ${allowed.join(', ')}`)
  return v as T
}

/**
 * Keeps every field of `o` (so fields added by newer app versions survive a round trip),
 * but drops `null`s and checks the type of the known optional fields.
 */
function clean(o: Obj, path: string, optional: { numbers?: string[]; strings?: string[]; booleans?: string[] }): Obj {
  const out: Obj = {}
  for (const [k, v] of Object.entries(o)) if (v !== null && v !== undefined) out[k] = v
  for (const k of optional.numbers ?? []) if (k in out && !isNum(out[k])) fail(path, `"${k}" must be a number`)
  for (const k of optional.strings ?? []) if (k in out && typeof out[k] !== 'string') fail(path, `"${k}" must be text`)
  for (const k of optional.booleans ?? []) if (k in out && typeof out[k] !== 'boolean') fail(path, `"${k}" must be true/false`)
  return out
}

function uniqueIds<T>(items: T[], idOf: (t: T) => string, what: string): T[] {
  const seen = new Set<string>()
  for (const item of items) {
    const id = idOf(item)
    if (seen.has(id)) throw new ImportError(`Duplicate ${what} id "${id}"`)
    seen.add(id)
  }
  return items
}

function parsePlateConfig(v: unknown, path: string): PlateConfig {
  const o = clean(obj(v, path), path, {})
  for (const part of ['bar', 'plates'] as const) {
    const raw = o[part]
    if (raw === undefined) continue
    const groups = obj(raw, `${path}.${part}`)
    for (const unit of ['kg', 'lb'] as Unit[]) {
      const value = groups[unit]
      if (value === undefined) continue
      if (part === 'bar') {
        if (!isNum(value) || value < 0) fail(`${path}.bar`, `"${unit}" must be a number ≥ 0`)
      } else {
        if (!Array.isArray(value)) fail(`${path}.plates`, `"${unit}" must be a list`)
        value.forEach((plate, i) => {
          if (!isNum(plate) || plate < 0) fail(`${path}.plates.${unit}[${i}]`, 'must be a number ≥ 0')
        })
      }
    }
  }
  // Keep the object (including fields added by newer versions) once its known values check out.
  return o as unknown as PlateConfig
}

function parseSettings(v: unknown): Settings {
  const d = defaultSettings()
  if (v === undefined || v === null) return d
  const path = 'settings'
  const o = clean(obj(v, path), path, { strings: ['activeRoutineId'], numbers: ['bodyweightKg', 'bodyweightGoalKg', 'weeklyTarget', 'restSeconds'], booleans: ['restSound'] })
  if ('pastWeeklyTargets' in o) {
    o.pastWeeklyTargets = list(o.pastWeeklyTargets, `${path}.pastWeeklyTargets`).map((v, i) => {
      const p = `${path}.pastWeeklyTargets[${i}]`
      const past = clean(obj(v, p), p, {})
      return { ...past, target: reqNum(past, 'target', p), until: reqString(past, 'until', p) }
    })
  }
  if ('plateConfig' in o) o.plateConfig = parsePlateConfig(o.plateConfig, `${path}.plateConfig`)
  const stepsIn = o.steps === undefined ? {} : obj(o.steps, `${path}.steps`)
  const steps = structuredClone(d.steps)
  for (const unit of ['kg', 'lb'] as Unit[]) {
    if (stepsIn[unit] === undefined || stepsIn[unit] === null) continue
    const table = obj(stepsIn[unit], `${path}.steps.${unit}`)
    for (const eq of EQUIPMENT) {
      const s = table[eq]
      if (s === undefined || s === null) continue
      if (!isNum(s) || s < 0) fail(`${path}.steps.${unit}`, `"${eq}" must be a number ≥ 0`)
      steps[unit][eq] = s
    }
  }
  return {
    ...o,
    unit: oneOf(o, 'unit', ['kg', 'lb'], d.unit, path),
    defaultSets: num(o, 'defaultSets', d.defaultSets, path),
    defaultRepMin: num(o, 'defaultRepMin', d.defaultRepMin, path),
    defaultRepMax: num(o, 'defaultRepMax', d.defaultRepMax, path),
    steps,
    updatedAt: num(o, 'updatedAt', 0, path),
  } as Settings
}

function parseRoutineExercise(v: unknown, path: string, s: Settings): RoutineExercise {
  const o = clean(obj(v, path), path, { numbers: ['targetSeconds', 'targetRpe'], strings: ['notes'] })
  return {
    ...o,
    id: reqString(o, 'id', path),
    exerciseId: reqString(o, 'exerciseId', path),
    sets: num(o, 'sets', s.defaultSets, path),
    repMin: num(o, 'repMin', s.defaultRepMin, path),
    repMax: num(o, 'repMax', s.defaultRepMax, path),
  } as RoutineExercise
}

function parseRoutine(v: unknown, path: string, s: Settings): Routine {
  const o = clean(obj(v, path), path, { booleans: ['archived'] })
  const days = list(o.days, `${path}.days`).map((dv, i): RoutineDay => {
    const dp = `${path}.days[${i}]`
    const d = clean(obj(dv, dp), dp, {})
    return {
      ...d,
      id: reqString(d, 'id', dp),
      name: str(d, 'name', '', dp),
      exercises: list(d.exercises, `${dp}.exercises`).map((ev, j) => parseRoutineExercise(ev, `${dp}.exercises[${j}]`, s)),
    } as RoutineDay
  })
  return {
    ...o,
    id: reqString(o, 'id', path),
    name: str(o, 'name', '', path),
    days,
    createdAt: num(o, 'createdAt', 0, path),
    updatedAt: num(o, 'updatedAt', 0, path),
  } as Routine
}

function parseSet(v: unknown, path: string): WorkoutSet {
  const o = clean(obj(v, path), path, {
    numbers: ['weightKg', 'reps', 'seconds', 'meters', 'rpe', 'completedAt'],
  })
  return {
    ...o,
    id: reqString(o, 'id', path),
    type: oneOf(o, 'type', SET_TYPES, 'working', path),
    done: typeof o.done === 'boolean' ? o.done : false,
  } as WorkoutSet
}

function parseWorkoutExercise(v: unknown, path: string): WorkoutExercise {
  const o = clean(obj(v, path), path, { strings: ['routineExerciseId', 'notes'] })
  if ('target' in o) {
    const tp = `${path}.target`
    const t = clean(obj(o.target, tp), tp, { numbers: ['sets', 'repMin', 'repMax', 'targetSeconds', 'targetRpe'] })
    o.target = t
  }
  return {
    ...o,
    id: reqString(o, 'id', path),
    exerciseId: reqString(o, 'exerciseId', path),
    sets: list(o.sets, `${path}.sets`).map((sv, i) => parseSet(sv, `${path}.sets[${i}]`)),
  } as WorkoutExercise
}

function parseWorkout(v: unknown, path: string): Workout {
  const o = clean(obj(v, path), path, { strings: ['routineId', 'routineDayId', 'notes'], numbers: ['endedAt'] })
  const startedAt = o.startedAt
  if (!isNum(startedAt)) fail(path, 'missing "startedAt"')
  return {
    ...o,
    id: reqString(o, 'id', path),
    name: str(o, 'name', '', path),
    startedAt,
    exercises: list(o.exercises, `${path}.exercises`).map((ev, i) => parseWorkoutExercise(ev, `${path}.exercises[${i}]`)),
    updatedAt: num(o, 'updatedAt', startedAt, path),
  } as Workout
}

function parseCustomExercise(v: unknown, path: string): Exercise {
  const o = clean(obj(v, path), path, { numbers: ['createdAt', 'updatedAt'] })
  const muscles = (key: string) =>
    list(o[key], `${path}.${key}`).map((m) => (typeof m === 'string' ? m : fail(`${path}.${key}`, 'expected text')))
  return {
    ...o,
    id: reqString(o, 'id', path),
    name: reqString(o, 'name', path),
    kind: oneOf(o, 'kind', KINDS, 'weight_reps', path),
    equipment: oneOf<Equipment>(o, 'equipment', EQUIPMENT, 'other', path),
    primaryMuscles: muscles('primaryMuscles'),
    secondaryMuscles: muscles('secondaryMuscles'),
    perHand: typeof o.perHand === 'boolean' ? o.perHand : false,
    isCustom: true,
  } as Exercise
}

function parseMeta(v: unknown, path: string): ExerciseMeta {
  const o = clean(obj(v, path), path, { strings: ['notes'], numbers: ['restSeconds'] })
  if ('step' in o) {
    const sp = `${path}.step`
    const step = clean(obj(o.step, sp), sp, { numbers: ['kg', 'lb'] })
    o.step = step
  }
  if ('goal' in o) {
    const gp = `${path}.goal`
    const goal = clean(obj(o.goal, gp), gp, {})
    for (const key of ['weightKg', 'reps', 'createdAt']) {
      if (!isNum(goal[key])) fail(gp, `"${key}" must be a number`)
    }
    o.goal = goal as unknown as ExerciseGoal
  }
  return { ...o, exerciseId: reqString(o, 'exerciseId', path), updatedAt: num(o, 'updatedAt', 0, path) } as ExerciseMeta
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/

function parseBodyweight(v: unknown, path: string): BodyweightEntry {
  const o = clean(obj(v, path), path, { numbers: ['weightKg', 'updatedAt'] })
  const date = reqString(o, 'date', path)
  if (!DATE_KEY.test(date)) fail(path, '"date" must be YYYY-MM-DD')
  const [y, m, day] = date.split('-').map(Number)
  const parsed = new Date(y, m - 1, day)
  if (parsed.getFullYear() !== y || parsed.getMonth() !== m - 1 || parsed.getDate() !== day) {
    fail(path, `"date" is not a real calendar day: ${date}`)
  }
  const weightKg = reqNum(o, 'weightKg', path)
  if (weightKg <= 0) fail(path, '"weightKg" must be greater than 0')
  // One entry per day: the id is derived from the date (see data/store.ts bodyweightIdFor).
  return { ...o, id: `bw-${date}`, date, weightKg, updatedAt: num(o, 'updatedAt', 0, path) } as BodyweightEntry
}

/** One entry per date (the newest updatedAt wins), newest first. */
function mergeBodyweight(entries: BodyweightEntry[]): BodyweightEntry[] {
  const byDate = new Map<string, BodyweightEntry>()
  for (const entry of entries) {
    const current = byDate.get(entry.date)
    if (!current || entry.updatedAt >= current.updatedAt) byDate.set(entry.date, entry)
  }
  return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date))
}

/**
 * Parses a JSON backup made by `buildExport`. Missing optional fields and missing collections are
 * tolerated (defaults are filled in); anything malformed throws an `ImportError` naming the bad spot,
 * e.g. `workouts[3].exercises[0]: missing "exerciseId"`.
 */
export function parseImport(text: string): ExportData {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new ImportError('This file is not valid JSON.')
  }
  if (!isObj(raw)) throw new ImportError('This file is not a Lift Tracker export.')
  const known = ['settings', 'routines', 'workouts', 'customExercises', 'exerciseMeta', 'bodyweight']
  if (raw.version === undefined && !known.some((k) => k in raw)) {
    throw new ImportError('This file is not a Lift Tracker export.')
  }
  if (raw.version !== undefined && raw.version !== EXPORT_VERSION) {
    throw new ImportError(`Unsupported export version ${JSON.stringify(raw.version)} (this app reads version ${EXPORT_VERSION}).`)
  }

  const settings = parseSettings(raw.settings)
  const routines = list(raw.routines, 'routines').map((v, i) => parseRoutine(v, `routines[${i}]`, settings))
  const workouts = list(raw.workouts, 'workouts').map((v, i) => parseWorkout(v, `workouts[${i}]`))
  const customExercises = list(raw.customExercises, 'customExercises').map((v, i) =>
    parseCustomExercise(v, `customExercises[${i}]`),
  )
  // Also accept the in-memory Record form ({ [exerciseId]: meta }).
  const metaIn = isObj(raw.exerciseMeta) ? Object.values(raw.exerciseMeta) : list(raw.exerciseMeta, 'exerciseMeta')
  const exerciseMeta = metaIn.map((v, i) => parseMeta(v, `exerciseMeta[${i}]`))
  const bodyweight = mergeBodyweight(list(raw.bodyweight, 'bodyweight').map((v, i) => parseBodyweight(v, `bodyweight[${i}]`)))

  return {
    version: EXPORT_VERSION,
    exportedAt: isNum(raw.exportedAt) ? raw.exportedAt : 0,
    settings,
    routines: uniqueIds(routines, (r) => r.id, 'routine'),
    workouts: uniqueIds(workouts, (w) => w.id, 'workout'),
    customExercises: uniqueIds(customExercises, (e) => e.id, 'custom exercise'),
    exerciseMeta: uniqueIds(exerciseMeta, (m) => m.exerciseId, 'exercise note'),
    bodyweight,
  }
}

// ---------- CSV ----------

/** RFC 4180: quote when the field contains a comma, quote, newline or edge whitespace; double inner quotes. */
export function csvField(value: string | number | undefined): string {
  if (value === undefined) return ''
  const s = String(value)
  return /[",\r\n]|^\s|\s$/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

/** Local date-time as "YYYY-MM-DD HH:MM" — spreadsheets parse this as a date. */
export function formatCsvDate(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/**
 * One row per **done** set, oldest workout first. Weights and distances are in the user's unit;
 * per-hand weights are flagged in their own column so the weight column stays numeric.
 * Set numbers count the done sets of that exercise entry (1, 2, 3 …).
 */
export function toCsv(workouts: Workout[], exercisesById: ReadonlyMap<string, Exercise>, unit: Unit): string {
  const header = [
    'Date',
    'Workout',
    'Exercise',
    'Set',
    'Type',
    `Weight (${unit})`,
    'Per hand',
    'Reps',
    'RPE',
    'Seconds',
    `Distance (${distanceUnit(unit)})`,
    'Notes',
    'Workout notes',
  ]
  const rows: string[] = [header.map(csvField).join(',')]
  const ordered = [...workouts].sort((a, b) => a.startedAt - b.startedAt)
  for (const w of ordered) {
    for (const we of w.exercises) {
      const ex = exercisesById.get(we.exerciseId)
      let n = 0
      for (const s of we.sets) {
        if (!s.done) continue
        n++
        const row = [
          formatCsvDate(w.startedAt),
          w.name,
          ex?.name ?? we.exerciseId,
          n,
          s.type,
          s.weightKg === undefined ? undefined : displayWeight(s.weightKg, unit),
          s.weightKg !== undefined && ex?.perHand ? 'yes' : undefined,
          s.reps,
          s.rpe,
          s.seconds,
          s.meters === undefined ? undefined : metersToDisplay(s.meters, unit),
          we.notes,
          w.notes,
        ]
        rows.push(row.map(csvField).join(','))
      }
    }
  }
  return rows.join('\r\n') + '\r\n'
}

/** `lift-tracker-2026-12-05.json` */
export function exportFileName(ext: 'json' | 'csv', now: number = Date.now()): string {
  return `lift-tracker-${formatCsvDate(now).slice(0, 10)}.${ext}`
}
