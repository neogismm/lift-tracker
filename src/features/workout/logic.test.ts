import { describe, expect, it } from 'vitest'
import type { PersonalRecord, PRKind } from '../../domain/analytics'
import { defaultSettings } from '../../domain/defaults'
import { getExerciseSessions } from '../../domain/history'
import type { Suggestion } from '../../domain/progression'
import type { Exercise, ExerciseKind, Workout, WorkoutExercise, WorkoutSet } from '../../domain/types'
import { displayWeight, unitToKg } from '../../domain/units'
import { setDisplayText } from './display'
import {
  addSet,
  autoscrollSpeed,
  completeSet,
  countDoneSets,
  countUntickedWithValues,
  currentSet,
  dragIndex,
  fieldProblem,
  finalizeWorkout,
  formatPRValue,
  formatVolume,
  fromLocalInputValue,
  groupPRsByExercise,
  insertEntryAt,
  insertSetAt,
  invalidField,
  moveEntry,
  moveEntryTo,
  newEntry,
  nextUntickedSet,
  orderWithDragged,
  parseDecimal,
  parseInteger,
  parseTime,
  patchSet,
  placeholderFor,
  removeEntry,
  removeSet,
  resolveRow,
  setBadge,
  suggestionChip,
  summarizeWorkout,
  swapExercise,
  targetLine,
  toLocalDateValue,
  toLocalInputValue,
  toLocalTimeValue,
  uncompleteSet,
  undoSwap,
  withNotes,
  workoutProgress,
  workoutVolumeKg,
} from './logic'

const ex = (id: string, kind: ExerciseKind, perHand = false): Exercise => ({
  id,
  name: id,
  kind,
  equipment: perHand ? 'dumbbell' : 'barbell',
  primaryMuscles: [],
  secondaryMuscles: [],
  perHand,
  isCustom: false,
})
const BENCH = ex('lib:bench', 'weight_reps')
const DB_PRESS = ex('lib:db', 'weight_reps', true)
const PULLUP = ex('lib:pullup', 'bodyweight_reps')
const PLANK = ex('lib:plank', 'duration')
const RUN = ex('lib:run', 'distance')
const byId = new Map([BENCH, DB_PRESS, PULLUP, PLANK, RUN].map((e) => [e.id, e]))
const kindOf = (id: string) => byId.get(id)!.kind

let n = 0
const set = (p: Partial<WorkoutSet> = {}): WorkoutSet => ({ id: `s${++n}`, type: 'working', done: false, ...p })
const entry = (exerciseId: string, sets: WorkoutSet[], id = `e${++n}`): WorkoutExercise => ({ id, exerciseId, sets })
const workout = (exercises: WorkoutExercise[], p: Partial<Workout> = {}): Workout => ({
  id: 'w',
  name: 'Push',
  startedAt: 1_000_000,
  updatedAt: 1_000_000,
  exercises,
  ...p,
})
const suggestion = (sets: Suggestion['sets']): Suggestion => ({ kind: 'add_reps', sets, reason: 'test' })

describe('placeholders', () => {
  const prev = set({ weightKg: 60, reps: 8, done: true })

  it('uses the suggestion for working sets, by position, falling back to the last suggested set', () => {
    const sug = suggestion([
      { weightKg: 62.5, reps: 5 },
      { weightKg: 62.5, reps: 6 },
    ])
    expect(placeholderFor({ kind: 'weight_reps', type: 'working', indexWithinType: 1, suggestion: sug, previous: prev })).toEqual({
      weightKg: 62.5,
      reps: 6,
    })
    expect(placeholderFor({ kind: 'weight_reps', type: 'working', indexWithinType: 5, suggestion: sug, previous: prev })).toEqual({
      weightKg: 62.5,
      reps: 6,
    })
  })

  it('falls back to previous values when there is no suggestion (stub) or for non-working sets', () => {
    expect(placeholderFor({ kind: 'weight_reps', type: 'working', indexWithinType: 0, suggestion: null, previous: prev })).toEqual({
      weightKg: 60,
      reps: 8,
    })
    const sug = suggestion([{ weightKg: 100, reps: 5 }])
    const warm = set({ type: 'warmup', weightKg: 30, reps: 10 })
    expect(placeholderFor({ kind: 'weight_reps', type: 'warmup', indexWithinType: 0, suggestion: sug, previous: warm })).toEqual({
      weightKg: 30,
      reps: 10,
    })
    expect(placeholderFor({ kind: 'weight_reps', type: 'working', indexWithinType: 0, suggestion: null, previous: undefined })).toEqual({})
  })

  it('merges missing suggestion fields with previous for duration, not for bodyweight', () => {
    const plankPrev = set({ seconds: 50, weightKg: 10 })
    expect(placeholderFor({ kind: 'duration', type: 'working', indexWithinType: 0, suggestion: suggestion([{ seconds: 55 }]), previous: plankPrev })).toEqual({
      seconds: 55,
      weightKg: 10,
    })
    const assisted = set({ reps: 10, weightKg: -5 })
    expect(placeholderFor({ kind: 'bodyweight_reps', type: 'working', indexWithinType: 0, suggestion: suggestion([{ reps: 6 }]), previous: assisted })).toEqual({
      reps: 6,
    })
  })

  it('only exposes fields relevant to the kind', () => {
    const run = set({ meters: 5000, seconds: 1500, reps: 3 })
    expect(placeholderFor({ kind: 'distance', type: 'working', indexWithinType: 0, suggestion: null, previous: run })).toEqual({
      meters: 5000,
      seconds: 1500,
    })
  })

  it('resolves previous + placeholder by position within set type from real history', () => {
    const past: Workout = workout(
      [entry(BENCH.id, [set({ type: 'warmup', weightKg: 30, reps: 10, done: true }), set({ weightKg: 60, reps: 8, done: true }), set({ weightKg: 60, reps: 7, done: true })])],
      { id: 'past', endedAt: 2_000_000 },
    )
    const session = getExerciseSessions([past], BENCH.id)[0]
    const sets = [set({ type: 'warmup' }), set(), set(), set()]
    expect(resolveRow(sets, 0, 'weight_reps', session, null).placeholder).toEqual({ weightKg: 30, reps: 10 })
    expect(resolveRow(sets, 2, 'weight_reps', session, null).placeholder).toEqual({ weightKg: 60, reps: 7 })
    // 3rd working set: previous only had 2 → last of type
    expect(resolveRow(sets, 3, 'weight_reps', session, null).previous?.reps).toBe(7)
  })
})

describe('ticking sets', () => {
  it('copies placeholders into empty fields and marks done', () => {
    const res = completeSet(set({ reps: 9 }), 'weight_reps', { weightKg: 60, reps: 8 }, 123)
    expect(res.missing).toBeUndefined()
    expect(res.set).toMatchObject({ weightKg: 60, reps: 9, done: true, completedAt: 123 })
  })

  it('reports the first missing required field when there is nothing to copy', () => {
    expect(completeSet(set(), 'weight_reps', {}, 1)).toMatchObject({ missing: 'weightKg', set: { done: false } })
    expect(completeSet(set({ weightKg: 50 }), 'weight_reps', {}, 1).missing).toBe('reps')
    expect(completeSet(set(), 'bodyweight_reps', {}, 1).missing).toBe('reps')
    expect(completeSet(set({ reps: 8 }), 'bodyweight_reps', {}, 1).missing).toBeUndefined()
    expect(completeSet(set(), 'duration', { seconds: 45 }, 1).set).toMatchObject({ seconds: 45, done: true })
    expect(completeSet(set({ seconds: 600 }), 'distance', {}, 1).missing).toBe('meters')
  })

  it('unticks without leaving completedAt behind; patches drop undefined keys', () => {
    const s = uncompleteSet(set({ done: true, completedAt: 5, reps: 5 }))
    expect(s.done).toBe(false)
    expect('completedAt' in s).toBe(false)
    const p = patchSet(set({ weightKg: 10, reps: 5 }), { weightKg: undefined })
    expect('weightKg' in p).toBe(false)
    expect(p.reps).toBe(5)
  })
})

describe('finish cleanup', () => {
  const build = () =>
    workout([
      entry(BENCH.id, [set({ weightKg: 60, reps: 8, done: true }), set({ weightKg: 60 }), set()], 'bench'),
      entry(PULLUP.id, [set(), set()], 'pullup'),
      entry(PLANK.id, [set({ seconds: 40, done: true }), set({ seconds: 45 })], 'plank'),
    ])

  it('counts unticked sets with values', () => {
    expect(countUntickedWithValues(build(), kindOf)).toBe(2)
  })

  it('discard mode drops unticked sets and empty exercises', () => {
    const w = finalizeWorkout(build(), { logUnticked: false, kindOf, now: 9 })
    expect(w.exercises.map((e) => e.id)).toEqual(['bench', 'plank'])
    expect(w.exercises[0].sets).toHaveLength(1)
    expect(countDoneSets(w)).toBe(2)
  })

  it('log mode ticks sets with values, filling gaps from placeholders; incomplete ones are dropped', () => {
    const placeholderOf = (entryId: string) => (entryId === 'bench' ? { weightKg: 60, reps: 7 } : {})
    const w = finalizeWorkout(build(), { logUnticked: true, kindOf, placeholderOf, now: 9 })
    expect(w.exercises[0].sets.map((s) => [s.weightKg, s.reps, s.done])).toEqual([
      [60, 8, true],
      [60, 7, true],
    ])
    expect(w.exercises[1].sets.map((s) => [s.seconds, s.done, s.completedAt])).toEqual([
      [40, true, undefined],
      [45, true, 9],
    ])
    const noFill = finalizeWorkout(build(), { logUnticked: true, kindOf, now: 9 })
    expect(noFill.exercises[0].sets).toHaveLength(1) // 60 kg with no reps can't be logged
  })
})

describe('volume + summary', () => {
  it('sums weight × reps of done working/failure sets, ×2 per hand, ignoring warmups/drops/others; counts sets without warm-ups', () => {
    const w = workout(
      [
        entry(BENCH.id, [
          set({ type: 'warmup', weightKg: 40, reps: 10, done: true }),
          set({ weightKg: 100, reps: 5, done: true }),
          set({ type: 'failure', weightKg: 100, reps: 3, done: true }),
          set({ type: 'drop', weightKg: 60, reps: 10, done: true }),
          set({ weightKg: 100, reps: 5 }), // not done
        ]),
        entry(DB_PRESS.id, [set({ weightKg: 20, reps: 10, done: true })]),
        entry(PULLUP.id, [set({ reps: 10, done: true }), set({ weightKg: 10, reps: 5, done: true }), set({ weightKg: -10, reps: 8, done: true })]),
        entry(PLANK.id, [set({ seconds: 60, weightKg: 20, done: true })]),
        entry('lib:unknown', [set({ weightKg: 999, reps: 1, done: true })]),
      ],
      { endedAt: 1_000_000 + 3_600_000 },
    )
    expect(workoutVolumeKg(w, byId)).toBe(500 + 300 + 400 + 50)
    expect(summarizeWorkout(w, byId)).toEqual({ durationMs: 3_600_000, sets: 9, volumeKg: 1250 })
  })

  it('formats volume and PR values in the user unit', () => {
    expect(formatVolume(1250, 'kg')).toBe(`${(1250).toLocaleString()} kg`)
    expect(formatVolume(unitToKg(1000, 'lb'), 'lb')).toBe(`${(1000).toLocaleString()} lb`)
    expect(formatPRValue('weight', unitToKg(135, 'lb'), 'lb')).toBe('135 lb')
    expect(formatPRValue('reps', 12, 'kg')).toBe('12 reps')
    expect(formatPRValue('duration', 75, 'kg')).toBe('1:15')
    expect(formatPRValue('pace', 300, 'kg')).toBe('5:00 /km')
  })
})

describe('editing helpers', () => {
  const settings = defaultSettings()

  it('new entries get default targets and empty working sets (1 for distance)', () => {
    const e = newEntry(BENCH, settings)
    expect(e.target).toEqual({ sets: 3, repMin: 5, repMax: 10 })
    expect(e.sets).toHaveLength(3)
    expect(e.sets.every((s) => s.type === 'working' && !s.done && s.reps == null)).toBe(true)
    expect(newEntry(RUN, settings).sets).toHaveLength(1)
    expect(newEntry(PLANK, settings).target?.targetSeconds).toBe(60)
  })

  it('add set copies the last values, not done', () => {
    const e = addSet(entry(BENCH.id, [set({ weightKg: 60, reps: 8, done: true, rpe: 9, completedAt: 1 })]))
    expect(e.sets[1]).toMatchObject({ weightKg: 60, reps: 8, done: false, type: 'working' })
    expect(e.sets[1].rpe).toBeUndefined()
    expect(e.sets[1].completedAt).toBeUndefined()
    expect(e.sets[1].id).not.toBe(e.sets[0].id)
    expect(addSet(entry(BENCH.id, [])).sets).toHaveLength(1)
  })

  it('swap keeps sets; clears values only when the kind changes', () => {
    const e = entry(BENCH.id, [set({ weightKg: 60, reps: 8, done: true }), set({ type: 'warmup', weightKg: 20 })])
    const same = swapExercise(e, 'weight_reps', DB_PRESS)
    expect(same.exerciseId).toBe(DB_PRESS.id)
    expect(same.sets).toEqual(e.sets)
    const other = swapExercise(e, 'weight_reps', PLANK)
    expect(other.sets.map((s) => ({ ...s }))).toEqual([
      { id: e.sets[0].id, type: 'working', done: false },
      { id: e.sets[1].id, type: 'warmup', done: false },
    ])
  })

  it('moves entries within bounds', () => {
    const w = workout([entry(BENCH.id, [], 'a'), entry(PULLUP.id, [], 'b')])
    expect(moveEntry(w, 'b', -1).exercises.map((e) => e.id)).toEqual(['b', 'a'])
    expect(moveEntry(w, 'a', -1)).toBe(w)
  })

  it('notes: empty clears the key', () => {
    expect(withNotes({ notes: 'x' }, undefined)).toEqual({})
    expect(withNotes({}, 'hi')).toEqual({ notes: 'hi' })
  })
})

describe('formatting + parsing', () => {
  it('labels set badges', () => {
    const sets = [set({ type: 'warmup' }), set(), set({ type: 'drop' }), set(), set({ type: 'failure' })]
    expect(sets.map((_, i) => setBadge(sets, i))).toEqual(['W', '1', 'D', '2', 'F'])
  })

  it('formats set values per kind and unit', () => {
    expect(setDisplayText({ weightKg: 62.5, reps: 8 }, 'weight_reps', 'kg')).toBe('62.5 kg × 8')
    expect(setDisplayText({ weightKg: unitToKg(135, 'lb'), reps: 5 }, 'weight_reps', 'lb')).toBe('135 lb × 5')
    expect(setDisplayText({ reps: 10 }, 'bodyweight_reps', 'kg')).toBe('10 reps')
    expect(setDisplayText({ weightKg: -10, reps: 6 }, 'bodyweight_reps', 'kg')).toBe('−10 kg × 6')
    expect(setDisplayText({ seconds: 75, weightKg: 10 }, 'duration', 'kg')).toBe('1:15 · +10 kg')
    expect(setDisplayText({ meters: 5000, seconds: 1500 }, 'distance', 'kg')).toBe('5 km · 25:00')
    expect(setDisplayText({ reps: 8 }, 'weight_reps', 'kg')).toBe('– kg × 8')
  })

  it('formats target lines', () => {
    expect(targetLine({ sets: 3, repMin: 5, repMax: 10 }, 'weight_reps')).toBe('3 × 5–10')
    expect(targetLine({ sets: 5, repMin: 5, repMax: 5, targetRpe: 8 }, 'weight_reps')).toBe('5 × 5 @ RPE 8')
    expect(targetLine({ sets: 3, repMin: 0, repMax: 0, targetSeconds: 45 }, 'duration')).toBe('3 × 0:45')
    expect(targetLine({ sets: 1, repMin: 0, repMax: 0 }, 'distance')).toBe('1 set')
  })

  it('parses times typed on a number pad', () => {
    expect(parseTime('1:15')).toBe(75)
    expect(parseTime('1:02:05')).toBe(3725)
    expect(parseTime('45')).toBe(45)
    expect(parseTime('115')).toBe(75)
    expect(parseTime('2000')).toBe(1200)
    expect(parseTime('1:')).toBe(60)
    expect(parseTime('')).toBeNull()
    expect(parseTime('1.5')).toBeNull()
  })

  it('parses numbers', () => {
    expect(parseDecimal('62,5')).toBe(62.5)
    expect(parseDecimal('62.')).toBe(62)
    expect(parseDecimal('-10')).toBe(-10)
    expect(parseDecimal('-')).toBeNull()
    expect(parseDecimal('abc')).toBeNull()
    expect(parseInteger('8')).toBe(8)
    expect(parseInteger('8.5')).toBeNull()
  })

  it('lb weights survive the kg round trip', () => {
    const kg = unitToKg(135, 'lb')
    expect(displayWeight(kg, 'lb')).toBe(135)
  })

  it('round-trips datetime-local values', () => {
    const ms = new Date(2026, 10, 3, 18, 5).getTime()
    expect(toLocalInputValue(ms)).toBe('2026-11-03T18:05')
    expect(toLocalDateValue(ms)).toBe('2026-11-03')
    expect(toLocalTimeValue(ms)).toBe('18:05')
    expect(fromLocalInputValue('2026-11-03T18:05')).toBe(ms)
    expect(fromLocalInputValue('')).toBeNull()
  })
})

describe('live progress', () => {
  it('counts ticked and total sets across every exercise and set type', () => {
    const w = workout([
      entry(BENCH.id, [set({ type: 'warmup', done: true }), set({ done: true }), set()]),
      entry(PULLUP.id, [set({ done: true }), set()]),
    ])
    expect(workoutProgress(w)).toEqual({ done: 3, total: 5 })
    expect(workoutProgress(workout([]))).toEqual({ done: 0, total: 0 })
  })

  it('finds the next unticked set in the same exercise, then the next exercise', () => {
    const w = workout([
      entry(BENCH.id, [set({ done: true }), set(), set({ done: true })], 'a'),
      entry(PLANK.id, [set({ done: true }), set()], 'b'),
      entry(PULLUP.id, [set()], 'c'),
    ])
    expect(nextUntickedSet(w, 'a', w.exercises[0].sets[0].id)).toEqual({ entryId: 'a', setId: w.exercises[0].sets[1].id })
    // No unticked set after the last bench set → next exercise's first unticked set.
    expect(nextUntickedSet(w, 'a', w.exercises[0].sets[2].id)).toEqual({ entryId: 'b', setId: w.exercises[1].sets[1].id })
    expect(nextUntickedSet(w, 'c', w.exercises[2].sets[0].id)).toBeUndefined()
    expect(nextUntickedSet(w, 'missing', 'nope')).toBeUndefined()
    expect(nextUntickedSet(w, 'a', 'nope')).toBeUndefined()
  })

  it('picks the current set after the most recently logged one', () => {
    const w = workout([
      entry(BENCH.id, [set({ done: true, completedAt: 1 }), set(), set()], 'a'),
      entry(PLANK.id, [set({ done: true, completedAt: 5 }), set()], 'b'),
    ])
    // The plank set was logged last, so its next set is current (not bench set 2).
    expect(currentSet(w)).toEqual({ entryId: 'b', setId: w.exercises[1].sets[1].id })
    // Nothing logged yet → the first unticked set.
    const fresh = workout([entry(BENCH.id, [set(), set()], 'a')])
    expect(currentSet(fresh)).toEqual({ entryId: 'a', setId: fresh.exercises[0].sets[0].id })
    // Last logged set has nothing after it → wraps to the first unticked set anywhere.
    const wrap = workout([entry(BENCH.id, [set(), set({ done: true, completedAt: 9 })], 'a')])
    expect(currentSet(wrap)).toEqual({ entryId: 'a', setId: wrap.exercises[0].sets[0].id })
    expect(currentSet(workout([entry(BENCH.id, [set({ done: true })], 'a')]))).toBeUndefined()
  })
})

describe('suggestion chip', () => {
  const prev = set({ weightKg: 60, reps: 8, seconds: 55 })
  const chip = (k: Suggestion['kind'], sets: Suggestion['sets'], previous = prev, step = 2.5) =>
    suggestionChip({ kind: k, sets, reason: '' }, { unit: 'kg', step, previous })

  it('derives rep, weight and time deltas from the suggested sets', () => {
    expect(chip('add_reps', [{ weightKg: 60, reps: 9 }])).toEqual({ label: '↑ +1 rep', tone: 'up' })
    expect(chip('add_reps', [{ weightKg: 60, reps: 10 }])).toEqual({ label: '↑ +2 reps', tone: 'up' })
    expect(chip('add_weight', [{ weightKg: 62.5, reps: 5 }])).toEqual({ label: '↑ +2.5 kg', tone: 'up' })
    expect(chip('add_time', [{ seconds: 60 }])).toEqual({ label: '↑ +5 s', tone: 'up' })
  })

  it('handles bodyweight added load and assistance', () => {
    expect(chip('add_load', [{ reps: 6 }], set({ reps: 6 }))).toEqual({ label: '↑ +2.5 kg', tone: 'up' })
    expect(chip('add_load', [{ weightKg: 5, reps: 6 }], set({ reps: 6 }))).toEqual({ label: '↑ +5 kg', tone: 'up' })
    expect(chip('add_load', [{ weightKg: -5, reps: 6 }], set({ weightKg: -10, reps: 6 }))).toEqual({ label: '↑ +5 kg', tone: 'up' })
    expect(chip('add_load', [{ reps: 8 }], set({ weightKg: -5, reps: 8 }))).toEqual({ label: '↑ BW', tone: 'up' })
  })

  it('falls back to the step and covers deload, layoff and repeat', () => {
    expect(chip('add_weight', [{ reps: 5 }])).toEqual({ label: '↑ +2.5 kg', tone: 'up' })
    expect(chip('add_weight', [{ reps: 5 }], undefined, 0)).toEqual({ label: '↑ Load', tone: 'up' })
    expect(chip('deload', [{ weightKg: 55, reps: 5 }])).toEqual({ label: '↓ Deload', tone: 'down' })
    expect(chip('layoff', [{ weightKg: 55, reps: 8 }])).toEqual({ label: '↓ Back off', tone: 'down' })
    expect(chip('repeat', [{ weightKg: 60, reps: 8 }])).toEqual({ label: '= Repeat', tone: 'same' })
  })

  it('formats deltas in the user unit', () => {
    const lb = suggestionChip({ kind: 'add_weight', sets: [{ weightKg: unitToKg(140, 'lb') }], reason: '' }, {
      unit: 'lb',
      step: 5,
      previous: { id: 'p', type: 'working', done: true, weightKg: unitToKg(135, 'lb') },
    })
    expect(lb.label).toBe('↑ +5 lb')
  })
})

describe('drag reorder', () => {
  const a = entry(BENCH.id, [], 'a')
  const b = entry(PULLUP.id, [], 'b')
  const c = entry(PLANK.id, [], 'c')
  const w = workout([a, b, c])

  it('moves an entry to a final index and clamps', () => {
    expect(moveEntryTo(w, 'a', 2).exercises.map((e) => e.id)).toEqual(['b', 'c', 'a'])
    expect(moveEntryTo(w, 'c', 0).exercises.map((e) => e.id)).toEqual(['c', 'a', 'b'])
    expect(moveEntryTo(w, 'b', 1)).toBe(w)
    expect(moveEntryTo(w, 'b', 99).exercises.map((e) => e.id)).toEqual(['a', 'c', 'b'])
    expect(moveEntryTo(w, 'nope', 0)).toBe(w)
  })

  it('renders a live order with the dragged item inserted at the target', () => {
    expect(orderWithDragged([a, b, c], 'a', 2).map((e) => e.id)).toEqual(['b', 'c', 'a'])
    expect(orderWithDragged([a, b, c], 'c', 0).map((e) => e.id)).toEqual(['c', 'a', 'b'])
    expect(orderWithDragged([a, b, c], 'nope', 0)).toEqual([a, b, c])
    expect(orderWithDragged([a, b, c], 'b', 99).map((e) => e.id)).toEqual(['a', 'c', 'b'])
  })

  it('derives the insertion index from card midpoints', () => {
    const rects = [
      { top: 0, height: 100 },
      { top: 110, height: 100 },
      { top: 220, height: 100 },
    ]
    expect(dragIndex(rects, 10)).toBe(0)
    expect(dragIndex(rects, 60)).toBe(1)
    expect(dragIndex(rects, 170)).toBe(2)
    expect(dragIndex(rects, 999)).toBe(3)
    expect(dragIndex([], 100)).toBe(0)
  })

  it('autoscrolls only near the top and bottom edges', () => {
    expect(autoscrollSpeed(600, 800)).toBe(0)
    expect(autoscrollSpeed(0, 800)).toBe(-16)
    expect(autoscrollSpeed(48, 800)).toBe(-8)
    expect(autoscrollSpeed(96, 800)).toBe(0)
    expect(autoscrollSpeed(752, 800)).toBe(8)
    expect(autoscrollSpeed(800, 800)).toBe(16)
  })
})

describe('undo', () => {
  it('puts a deleted set back exactly where it was', () => {
    const logged = set({ weightKg: 62.5, reps: 8, rpe: 9, done: true, completedAt: 42 })
    const w = workout([entry(BENCH.id, [set({ done: true }), logged, set()], 'a')])
    const removed = removeSet(w, 'a', logged.id)
    expect(removed.exercises[0].sets).toHaveLength(2)
    const restored = insertSetAt(removed, 'a', 1, logged)
    expect(restored.exercises[0].sets).toEqual(w.exercises[0].sets)
    expect(insertSetAt(removed, 'a', 99, logged).exercises[0].sets[2]).toBe(logged)
    expect(insertSetAt(removed, 'missing', 0, logged)).toEqual(removed)
  })

  it('puts a removed exercise back at its old position', () => {
    const w = workout([
      entry(BENCH.id, [set({ done: true })], 'a'),
      entry(PULLUP.id, [set({ done: true })], 'b'),
      entry(PLANK.id, [set()], 'c'),
    ])
    const removed = removeEntry(w, 'b')
    expect(removed.exercises.map((e) => e.id)).toEqual(['a', 'c'])
    expect(insertEntryAt(removed, 1, w.exercises[1])).toEqual(w)
    expect(insertEntryAt(removed, 99, w.exercises[1]).exercises.map((e) => e.id)).toEqual(['a', 'c', 'b'])
  })
})

describe('summary PR grouping', () => {
  it('groups PRs by exercise, preserving detection order', () => {
    const pr = (exerciseId: string, kind: PRKind): PersonalRecord => ({
      exerciseId,
      kind,
      value: 1,
      workoutId: 'w',
      date: 0,
    })
    expect(groupPRsByExercise([pr('bench', 'weight'), pr('squat', 'e1rm'), pr('bench', 'e1rm')])).toEqual([
      { exerciseId: 'bench', prs: [pr('bench', 'weight'), pr('bench', 'e1rm')] },
      { exerciseId: 'squat', prs: [pr('squat', 'e1rm')] },
    ])
    expect(groupPRsByExercise([])).toEqual([])
  })
})

describe('undoing a swap', () => {
  const before = entry(BENCH.id, [set({ weightKg: 100, reps: 5, done: true }), set({})])

  it('keeps sets logged since when the kind is the same', () => {
    const swapped = swapExercise(before, 'weight_reps', DB_PRESS)
    const later = { ...swapped, sets: swapped.sets.map((s) => ({ ...s, weightKg: 30, reps: 9, done: true })) }
    const [undone] = undoSwap(workout([later]), before, true).exercises
    expect(undone).toEqual({ ...later, exerciseId: BENCH.id })
  })

  it('brings cleared sets back, beside the new exercise if that has logged sets', () => {
    const swapped = swapExercise(before, 'weight_reps', PLANK)
    expect(swapped.sets.every((s) => !s.done)).toBe(true)
    expect(undoSwap(workout([swapped]), before, false).exercises).toEqual([before])

    const noted = { ...swapped, notes: 'left shoulder' }
    expect(undoSwap(workout([noted]), before, false).exercises).toEqual([{ ...before, notes: 'left shoulder' }])

    const later = { ...swapped, sets: [{ ...swapped.sets[0], seconds: 60, done: true }] }
    const both = undoSwap(workout([later]), before, false).exercises
    expect(both.map((e) => e.exerciseId)).toEqual([BENCH.id, PLANK.id])
    expect(both[1]).toEqual(later)
    expect(new Set(both.flatMap((e) => [e.id, ...e.sets.map((s) => s.id)])).size).toBe(5)
  })
})

describe('values a set can hold', () => {
  it('rejects zero, missing and impossibly high values', () => {
    expect(invalidField({ weightKg: 60, reps: 8 }, 'weight_reps')).toBeUndefined()
    expect(invalidField({ weightKg: 60, reps: 0 }, 'weight_reps')).toBe('reps')
    expect(invalidField({ weightKg: 9999, reps: 8 }, 'weight_reps')).toBe('weightKg')
    expect(invalidField({ weightKg: 1000, reps: 999 }, 'weight_reps')).toBeUndefined()
    expect(invalidField({ reps: 8 }, 'weight_reps')).toBe('weightKg')
    expect(invalidField({ seconds: 0 }, 'duration')).toBe('seconds')
  })

  it('allows an empty bar, bodyweight only and assistance', () => {
    expect(invalidField({ weightKg: 0, reps: 8 }, 'weight_reps')).toBeUndefined()
    expect(invalidField({ reps: 8 }, 'bodyweight_reps')).toBeUndefined()
    expect(invalidField({ weightKg: -20, reps: 8 }, 'bodyweight_reps')).toBeUndefined()
  })

  it('says what is wrong', () => {
    expect(fieldProblem('reps', 0, 'kg')).toBe('Enter 1 to 999 reps')
    expect(fieldProblem('weightKg', 9999, 'kg')).toBe('1,000 kg is the most you can log')
    expect(fieldProblem('weightKg', undefined, 'kg')).toBe('Enter a weight')
    // 1000 kg is 2204.6 lb: the limit it names has to be accepted.
    expect(fieldProblem('weightKg', 5000, 'lb')).toBe('2,204 lb is the most you can log')
    expect(invalidField({ weightKg: unitToKg(2204, 'lb'), reps: 1 }, 'weight_reps')).toBeUndefined()
  })
})
