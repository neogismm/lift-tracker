import { describe, expect, it } from 'vitest'
import { DEFAULT_STEPS } from '../defaults'
import type { ExerciseSession } from '../history'
import { EQUIPMENT, type ExerciseKind, type SetType, type Unit, type WorkoutSet } from '../types'
import { displayWeight } from '../units'
import { DAY, exercise, NOW } from './fixtures'
import { suggestNext, type SuggestInput, type Suggestion, type SuggestionKind } from './index'

/** Deterministic PRNG (mulberry32) so failures reproduce. */
function rng(seed: number) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1))
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)]
  return { next, int, pick, chance: (p: number) => next() < p }
}
type Rng = ReturnType<typeof rng>

const KINDS: ExerciseKind[] = ['weight_reps', 'bodyweight_reps', 'duration']
const SET_TYPES: SetType[] = ['working', 'working', 'working', 'working', 'failure', 'warmup', 'drop']

function randomWeightKg(r: Rng, kind: ExerciseKind): number | undefined {
  if (r.chance(0.15)) return undefined
  const unit: Unit = r.pick(['kg', 'lb'])
  const grid = r.pick([1, 2, 2.5, 5])
  const v = r.chance(0.7) ? r.int(0, 80) * grid : r.next() * 200 // on a grid, or arbitrary
  const kg = unit === 'kg' ? v : v * 0.45359237
  if (kind === 'bodyweight_reps') return r.chance(0.4) ? -kg / 4 : kg / 4
  if (kind === 'duration') return r.chance(0.5) ? undefined : kg / 4
  return kg
}

function randomSet(r: Rng, kind: ExerciseKind, i: number): WorkoutSet {
  return {
    id: `s${i}`,
    type: r.pick(SET_TYPES),
    done: r.chance(0.92),
    weightKg: randomWeightKg(r, kind),
    reps: r.chance(0.08) ? undefined : r.int(0, 25),
    seconds: r.chance(0.08) ? undefined : r.int(0, 120),
    rpe: r.chance(0.5) ? undefined : r.pick([5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10]),
  }
}

function randomInput(seed: number): SuggestInput {
  const r = rng(seed)
  const kind = r.pick(KINDS)
  const unit: Unit = r.pick(['kg', 'lb'])
  const equipment = r.pick(EQUIPMENT)
  const repMin = r.int(1, 12)
  const history: ExerciseSession[] = Array.from({ length: r.int(0, 6) }, (_, i) => {
    const sets = Array.from({ length: r.int(0, 6) }, (_, j) => randomSet(r, kind, j))
    return {
      workoutId: `w${i}`,
      date: NOW - r.int(0, 40) * DAY - r.int(0, DAY),
      entry: { id: `e${i}`, exerciseId: 'lib:x', sets },
      sets: sets.filter((s) => s.done),
    }
  })
  if (r.chance(0.7)) history.sort((a, b) => b.date - a.date)
  return {
    exercise: exercise(kind, { equipment }),
    target: {
      sets: r.int(1, 6),
      repMin,
      repMax: repMin + r.int(0, 8),
      targetSeconds: r.chance(0.3) ? undefined : r.pick([20, 30, 45, 60, 90]),
      targetRpe: r.chance(0.5) ? undefined : 8,
    },
    history,
    unit,
    step: DEFAULT_STEPS[unit][equipment],
    now: NOW,
  }
}

const ALLOWED: Record<string, SuggestionKind[]> = {
  weight_reps: ['add_reps', 'add_weight', 'repeat', 'deload', 'layoff'],
  bodyweight_reps: ['add_reps', 'add_load', 'repeat', 'deload', 'layoff'],
  duration: ['add_time', 'add_load', 'layoff'],
}

const isMultiple = (v: number, step: number) => Math.abs(v / step - Math.round(v / step)) < 1e-6

function checkInvariants(inp: SuggestInput, s: Suggestion) {
  const { kind } = inp.exercise
  expect(ALLOWED[kind]).toContain(s.kind)
  expect(s.sets).toHaveLength(inp.target.sets)
  expect(s.reason.length).toBeGreaterThan(0)
  expect(s.reason).not.toMatch(/NaN|undefined|Infinity|null/)

  const shown = s.sets.map((x) => (x.weightKg == null ? 0 : displayWeight(x.weightKg, inp.unit)))
  // One weight for all sets.
  expect(new Set(shown).size).toBeLessThanOrEqual(1)
  for (const [i, set] of s.sets.entries()) {
    if (set.weightKg != null) {
      expect(Number.isFinite(set.weightKg)).toBe(true)
      expect(set.weightKg).not.toBe(0) // "no load" is expressed by omitting it
      if (inp.step > 0) expect(isMultiple(shown[i], inp.step), `${shown[i]} ${inp.unit} vs step ${inp.step}`).toBe(true)
      if (kind !== 'bodyweight_reps') expect(set.weightKg).toBeGreaterThan(0)
    }
    if (kind === 'duration') {
      expect(set.reps).toBeUndefined()
      expect(Number.isInteger(set.seconds)).toBe(true)
      expect(set.seconds).toBeGreaterThanOrEqual(1)
    } else {
      expect(set.seconds).toBeUndefined()
      expect(Number.isInteger(set.reps)).toBe(true)
      expect(set.reps).toBeGreaterThanOrEqual(1)
    }
  }
}

describe('property: random messy histories', () => {
  it('always yields well-formed suggestions on the step grid', () => {
    let suggestions = 0
    for (let seed = 1; seed <= 3000; seed++) {
      const inp = randomInput(seed)
      const before = structuredClone(inp)
      const s = suggestNext(inp)
      expect(inp, `seed ${seed} mutated input`).toEqual(before)
      if (!s) continue
      suggestions++
      try {
        checkInvariants(inp, s)
      } catch (e) {
        throw new Error(`seed ${seed}: ${(e as Error).message}\n${JSON.stringify({ inp, s }, null, 1)}`)
      }
    }
    expect(suggestions).toBeGreaterThan(1000) // the generator actually exercises the engine
  }, 30_000) // 3000 random histories: slow on a busy machine

  it('returns null for distance whatever the history', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const inp = randomInput(seed)
      expect(suggestNext({ ...inp, exercise: exercise('distance') })).toBeNull()
    }
  })
})

describe('property: a lifter who follows every suggestion', () => {
  /** Do exactly what was suggested (RPE 8), every `gapDays`, for `n` sessions. Returns the suggestion trail. */
  function follow(start: WorkoutSet[], over: Partial<SuggestInput>, n: number, gapDays = 2) {
    const base = NOW - 400 * DAY
    const history: ExerciseSession[] = [{ workoutId: 'w0', date: base, entry: { id: 'e0', exerciseId: 'x', sets: start }, sets: start }]
    const trail: Suggestion[] = []
    for (let i = 1; i <= n; i++) {
      const s = suggestNext({
        exercise: exercise(),
        target: { sets: 3, repMin: 5, repMax: 10 },
        unit: 'kg',
        step: 2.5,
        ...over,
        history,
        now: base + i * gapDays * DAY,
      })
      if (!s) throw new Error('no suggestion')
      trail.push(s)
      const done = s.sets.map((x, j) => ({ id: `${i}-${j}`, type: 'working' as const, done: true, weightKg: x.weightKg, reps: x.reps, seconds: x.seconds, rpe: 8 }))
      history.unshift({ workoutId: `w${i}`, date: base + i * gapDays * DAY, entry: { id: `e${i}`, exerciseId: 'x', sets: done }, sets: done })
    }
    return trail
  }
  const w = (s: Suggestion) => s.sets[0].weightKg ?? 0

  it('barbell: +1 rep per session, +2.5 kg every 6 sessions, never a deload', () => {
    const start = Array.from({ length: 3 }, (_, i) => ({ id: `0-${i}`, type: 'working' as const, done: true, weightKg: 60, reps: 5 }))
    const trail = follow(start, {}, 30)
    expect(trail.map((s) => s.kind)).not.toContain('deload')
    for (let i = 1; i < trail.length; i++) expect(w(trail[i])).toBeGreaterThanOrEqual(w(trail[i - 1]))
    expect(w(trail[trail.length - 1])).toBe(72.5)
  })

  it('small dumbbells: reps past the top, then the jump lands in range', () => {
    const start = Array.from({ length: 3 }, (_, i) => ({ id: `0-${i}`, type: 'working' as const, done: true, weightKg: 10, reps: 8 }))
    const trail = follow(start, { step: 2, target: { sets: 3, repMin: 8, repMax: 12 }, exercise: exercise('weight_reps', { equipment: 'dumbbell', perHand: true }) }, 12)
    expect(trail.map((s) => `${s.kind}:${w(s)}x${s.sets[0].reps}`)).toEqual([
      'add_reps:10x9',
      'add_reps:10x10',
      'add_reps:10x11',
      'add_reps:10x12',
      'add_reps:10x13',
      'add_reps:10x14',
      'add_reps:10x15',
      'add_reps:10x16',
      'add_weight:12x8',
      'add_reps:12x9',
      'add_reps:12x10',
      'add_reps:12x11',
    ])
  })

  it('plank: +5 s to the target, then +5 s beyond', () => {
    const start = Array.from({ length: 3 }, (_, i) => ({ id: `0-${i}`, type: 'working' as const, done: true, seconds: 40 }))
    const trail = follow(start, { exercise: exercise('duration'), target: { sets: 3, repMin: 0, repMax: 0, targetSeconds: 60 } }, 6)
    expect(trail.map((s) => s.sets[0].seconds)).toEqual([45, 50, 55, 60, 65, 70])
  })
})
