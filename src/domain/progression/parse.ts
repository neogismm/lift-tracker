// Normalizes raw history into what the rules need: usable working sets, in the user's unit.
import { workingSets, type ExerciseSession } from '../history'
import type { ExerciseKind, Unit, WorkoutSet } from '../types'
import { displayWeight } from '../units'

export interface ParsedSet {
  /**
   * Load in the user's unit (2 dp). 0 = no load / not logged.
   * bodyweight_reps: + added weight, − assistance. Never negative for other kinds.
   */
  w: number
  /** Whole reps (> 0 for rep-based kinds). */
  reps: number
  /** Whole seconds (> 0 for duration). */
  seconds: number
  rpe?: number
  failure: boolean
}

export interface ParsedSession {
  date: number
  /** Usable working sets in logged order. Never empty. */
  sets: ParsedSet[]
  /** Heaviest working weight: "the" weight of the session. */
  top: number
}

const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

/** Weights within this distance (in the user's unit) are the same weight. */
export const sameWeight = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6

function parseSet(s: WorkoutSet, kind: ExerciseKind, unit: Unit, fallbackKg?: number): ParsedSet | null {
  const reps = isNum(s.reps) ? Math.floor(s.reps) : 0
  const seconds = isNum(s.seconds) ? Math.round(s.seconds) : 0
  // A set without the value the exercise is measured in carries no information.
  if (kind === 'duration' ? !(seconds > 0) : !(reps > 0)) return null
  const kg = isNum(s.weightKg) ? s.weightKg : fallbackKg
  let w = kg != null ? displayWeight(kg, unit) : 0
  if (kind !== 'bodyweight_reps' && w < 0) w = 0
  return {
    w: w || 0, // normalizes -0
    reps,
    seconds,
    rpe: isNum(s.rpe) && s.rpe > 0 ? s.rpe : undefined,
    failure: s.type === 'failure',
  }
}

/**
 * Sessions newest first (re-sorted defensively; ties keep input order), each reduced to its
 * usable working sets. Sessions with none (e.g. warmups only) are dropped, as if they never happened.
 *
 * weight_reps: a set with no weight logged ("60×10, then just 10, 10") takes the weight logged
 * before it in that session (or the first one after it); only a session with no weights at all is
 * load 0. For bodyweight/duration a missing weight genuinely means "no added load".
 */
export function parseHistory(history: ExerciseSession[], kind: ExerciseKind, unit: Unit): ParsedSession[] {
  const out: ParsedSession[] = []
  const sorted = [...history].sort((a, b) => b.date - a.date)
  for (const h of sorted) {
    const sets: ParsedSet[] = []
    const raws = workingSets(h.sets ?? [])
    const inherit = kind === 'weight_reps'
    let carry = inherit ? raws.find((r) => isNum(r.weightKg))?.weightKg : undefined
    for (const raw of raws) {
      if (inherit && isNum(raw.weightKg)) carry = raw.weightKg
      const p = parseSet(raw, kind, unit, carry)
      if (p) sets.push(p)
    }
    if (sets.length === 0) continue
    out.push({ date: h.date, sets, top: Math.max(...sets.map((s) => s.w)) })
  }
  return out
}

/** Sum of reps done at the session's top weight. */
export function topWeightReps(s: ParsedSession): number {
  return s.sets.reduce((sum, x) => (sameWeight(x.w, s.top) ? sum + x.reps : sum), 0)
}
