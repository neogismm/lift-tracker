// Finds the training days someone already has: workouts that hit the same muscles are the same day.
// Nothing here knows about "push" or "leg day", so any grouping works: chest & biceps, arms, full body…
import type { AreaGroup } from '../muscleAreas'
import type { Session } from './sessions'

/** Workouts at least this alike (cosine of sets per muscle group) count as the same day. */
const SAME_DAY = 0.65
/** Lift overlap (Jaccard) that keeps two workouts in the same A/B variant. */
const SAME_VARIANT = 0.4
const MAX_DAYS = 6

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

/** Splits "Full body" into A and B (or "Push" into two variants) when the lifts really alternate. */
function splitVariants(day: Session[]): Session[][] {
  if (day.length < 4) return [day]
  const variants = cluster(day, liftOverlap, SAME_VARIANT)
  return variants.length >= 2 && variants.length <= 3 && variants.every((v) => v.length >= 2) ? variants : [day]
}

/**
 * The user's own days, longest since trained first (that's the one to do next), or null when their
 * workouts don't repeat enough to call it a split.
 */
export function findOwnDays(sessions: readonly Session[]): Session[][] | null {
  const typed = sessions.filter((s) => DAY_GROUPS.some((g) => s.groups.has(g)))
  if (typed.length === 0) return null
  const latest = (day: Session[]) => Math.max(...day.map((s) => s.workout.startedAt))
  const weight = (day: Session[]) => day.reduce((n, s) => n + s.weight, 0)

  let days = cluster(typed, muscleLikeness, SAME_DAY)
  // With only a handful of workouts every one of them is worth keeping; later, a one-off isn't a day.
  if (typed.length >= 6) {
    const regular = days.filter((d) => d.length >= 2)
    if (regular.reduce((n, d) => n + d.length, 0) < typed.length * 0.6) return null
    days = regular
  }
  // A day skipped for two whole rotations has been dropped, e.g. after switching to another split.
  const since = (day: Session[]) => typed.filter((s) => s.workout.startedAt > latest(day)).length
  const current = days.filter((d) => since(d) < Math.max(5, 2 * days.length))
  if (current.length === 0) return null
  const split = current.flatMap(splitVariants)
  return (split.length <= MAX_DAYS ? split : current)
    .sort((a, b) => weight(b) - weight(a))
    .slice(0, MAX_DAYS)
    .sort((a, b) => latest(a) - latest(b))
}
