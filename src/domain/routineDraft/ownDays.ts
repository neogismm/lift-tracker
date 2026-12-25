// Finds the training days someone already has: workouts that hit the same muscles are the same day.
// Nothing here knows about "push" or "leg day", so any grouping works: chest & biceps, arms, full body…
import type { AreaGroup } from '../muscleAreas'
import type { Session } from './sessions'

/** Workouts at least this alike (cosine of sets per muscle group) count as the same day. */
const SAME_DAY = 0.65
/** Lift overlap (Jaccard) that keeps two workouts in the same A/B variant. */
const SAME_VARIANT = 0.4
const MAX_DAYS = 6
/** Repeating workouts have to make up this share of all of them. */
const MOSTLY = 0.6

/** Groups that define a day. Core and forearms get tacked on anywhere, so they don't count. */
const DAY_GROUPS: readonly AreaGroup[] = ['chest', 'back', 'shoulders', 'triceps', 'biceps', 'legs']

function muscleLikeness(a: Session, b: Session): number {
  let dot = 0
  let aa = 0
  let bb = 0
  for (const g of DAY_GROUPS) {
    const x = a.groups.get(g) ?? 0
    const y = b.groups.get(g) ?? 0
    dot += x * y
    aa += x * x
    bb += y * y
  }
  return dot === 0 ? 0 : dot / Math.sqrt(aa * bb)
}

function liftOverlap(a: Session, b: Session): number {
  let shared = 0
  for (const key of a.lifts.keys()) if (b.lifts.has(key)) shared++
  return shared / (a.lifts.size + b.lifts.size - shared)
}

/** Average-linkage clustering: keep joining the two most alike groups until none reach `threshold`. */
function cluster(sessions: readonly Session[], alike: (a: Session, b: Session) => number, threshold: number): Session[][] {
  const groups = sessions.map((s) => [s])
  for (;;) {
    let best = threshold
    let pair: [number, number] | undefined
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        let sum = 0
        for (const a of groups[i]) for (const b of groups[j]) sum += alike(a, b)
        const mean = sum / (groups[i].length * groups[j].length)
        if (mean >= best) {
          best = mean
          pair = [i, j]
        }
      }
    }
    if (!pair) return groups
    groups[pair[0]].push(...groups[pair[1]])
    groups.splice(pair[1], 1)
  }
}

const latest = (sessions: readonly Session[]) => Math.max(...sessions.map((s) => s.workout.startedAt))
const oldestFirst = (sessions: readonly Session[]) => [...sessions].sort((a, b) => a.workout.startedAt - b.workout.startedAt)
/** How many of `sessions` came after the last one of `day`. */
const since = (day: readonly Session[], sessions: readonly Session[]) => sessions.filter((s) => s.workout.startedAt > latest(day)).length

/**
 * Splits "Full body" into A and B (or "Push" into two variants) when the lifts really alternate. Variants
 * that aren't done any more are left out, so a new programme replaces the old one instead of joining it.
 */
function splitVariants(day: Session[]): Session[][] {
  if (day.length < 4) return [day]
  // One odd session (another gym, a machine taken) isn't a variant.
  const variants = cluster(day, liftOverlap, SAME_VARIANT).filter((v) => v.length >= 2)
  const sorted = oldestFirst(variants.flat())
  if (variants.length < 2 || sorted.length < day.length * MOSTLY) return [day]
  const current = variants.filter((v) => {
    const runs = sorted.filter((s, i) => v.includes(s) && !v.includes(sorted[i - 1])).length
    // Done in one stretch and then no more: replaced. Otherwise it gets two rotations to come back.
    return since(v, sorted) < (runs === 1 ? 2 : 2 * variants.length)
  })
  return current.length <= 3 ? current : [day]
}

/** True when the workouts go round in a fixed order, e.g. the second week of a five-day split. */
function inRotation(typed: readonly Session[], days: readonly Session[][]): boolean {
  const n = days.length
  const dayOf = (s: Session) => days.findIndex((d) => d.includes(s))
  return n <= MAX_DAYS && typed.length > n && typed.every((s, i) => i < n || dayOf(s) === dayOf(typed[i - n]))
}

/**
 * The user's own days, longest since trained first (that's the one to do next), or null when their
 * workouts don't repeat enough to call it a split. Sessions come in and go out oldest first.
 */
export function findOwnDays(sessions: readonly Session[]): Session[][] | null {
  const typed = sessions.filter((s) => DAY_GROUPS.some((g) => s.groups.has(g)))
  if (typed.length === 0) return null
  const weight = (day: Session[]) => day.reduce((n, s) => n + s.weight, 0)

  let days = cluster(typed, muscleLikeness, SAME_DAY)
  // With only a handful of workouts every one of them is worth keeping; later, a one-off isn't a day.
  if (typed.length >= 6 && !inRotation(typed, days)) {
    const regular = days.filter((d) => d.length >= 2)
    if (regular.flat().length < typed.length * MOSTLY) return null
    days = regular
  }
  // A day skipped for two whole rotations has been dropped, e.g. after switching to another split.
  const current = days.filter((d) => since(d, typed) < Math.max(5, 2 * days.length)).map(splitVariants)
  if (current.length === 0) return null
  const split = current.flat()
  return (split.length <= MAX_DAYS ? split : current.map((variants) => variants.flat()))
    .sort((a, b) => weight(b) - weight(a))
    .slice(0, MAX_DAYS)
    .sort((a, b) => latest(a) - latest(b))
    .map(oldestFirst)
}
