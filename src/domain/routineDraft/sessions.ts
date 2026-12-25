// Reads finished workouts into what the draft needs: sessions made of "lifts", where a lift is one
// movement in all its versions (Smith and barbell incline press are one slot, not two).
import { isWorkingSet } from '../history'
import { areaGroup, areaOf, isLift, type AreaGroup, type MuscleArea } from '../muscleAreas'
import type { Equipment, Exercise, Workout } from '../types'

const DAY_MS = 86_400_000
/** How far back a draft looks, in days of training: see MAX_GAP_DAYS. */
const LOOKBACK_DAYS = 56
/** A longer pause between two workouts counts as this many days, so a break doesn't erase what came before. */
const MAX_GAP_DAYS = 7
const MAX_SESSIONS = 60
/** Recent sessions weigh more: half as much every four weeks. */
const HALF_LIFE_DAYS = 28

export interface SessionLift {
  /** Versions done that day: exercise id → reps (or seconds) of each working set, 0 when not logged. */
  versions: Map<string, number[]>
  /** Place in the workout, 0 (first) to 1 (last). */
  position: number
}

export interface Session {
  workout: Workout
  /** Days of training since, 0 for the last one. */
  age: number
  weight: number
  lifts: Map<string, SessionLift>
  /** Working sets per muscle group. */
  groups: Map<AreaGroup, number>
}

export interface LiftVersion {
  exercise: Exercise
  times: number
  weight: number
}

export interface Lift {
  key: string
  area: MuscleArea | undefined
  /** Most-done first. */
  versions: LiftVersion[]
  /** Sessions it was done in. */
  times: number
  /** Age of the last session with it. */
  age: number
}

export interface TrainingHistory {
  /** Oldest first. */
  sessions: Session[]
  lifts: Map<string, Lift>
  equipment: Set<Equipment>
  /** Workouts per week over the period. */
  perWeek: number
}

/** The movement without grip, stance or equipment: "Neutral-Grip Pull-Up" → "pull-up". */
function movementName(exercise: Exercise, area: MuscleArea | undefined): string {
  const n = exercise.name.toLowerCase().replace(/\s*\([^)]*\)/g, '')
  if (area === 'back.lats' && /pull-?up|chin/.test(n)) return 'pull-up'
  if (area === 'back.lats' && /pull-?down/.test(n) && !/straight/.test(n)) return 'pulldown'
  if (area === 'back.mid' && /bent.?over.*row|pendlay/.test(n)) return 'bent-over row'
  if (area === 'chest.upper' && /press/.test(n)) return 'incline press'
  if (area === 'chest.mid' && /bench press|chest press/.test(n)) return 'chest press'
  if (area === 'chest.mid' && /fly|pec deck|crossover/.test(n)) return 'fly'
  if (area === 'shoulders.front' && /press/.test(n)) return 'overhead press'
  if (area === 'shoulders.side' && /raise/.test(n)) return 'lateral raise'
  if (area === 'triceps.outer' && /push-?down/.test(n)) return 'pushdown'
  if (area === 'triceps.long' && /overhead|standing/.test(n)) return 'overhead extension'
  if (area === 'legs.curl' && /curl/.test(n)) return 'leg curl'
  if (area === 'legs.hinge' && /romanian|stiff/.test(n)) return 'romanian deadlift'
  if (area === 'legs.calves' && /raise/.test(n)) return 'calf raise'
  if (area === 'biceps.main' || area === 'biceps.brachialis') return 'curl'
  if (area === 'other.forearms' && /wrist/.test(n)) return 'wrist curl'
  return n
}

/** Timed holds are never a version of a rep exercise ("Chin-up hold"). */
const liftKey = (exercise: Exercise, area: MuscleArea | undefined) =>
  `${area ?? '?'}|${movementName(exercise, area)}${exercise.kind === 'duration' ? '|timed' : ''}`

/** Lift key per exercise. Versions done in the same workout more often than not stay separate lifts. */
function liftKeys(lists: readonly Exercise[][]): Map<string, string> {
  const times = new Map<string, number>()
  const together = new Map<string, number>()
  const versions = new Map<string, Exercise[]>()
  const pair = (a: Exercise, b: Exercise) => (a.id < b.id ? `${a.id}\n${b.id}` : `${b.id}\n${a.id}`)
  for (const list of lists) {
    list.forEach((e, i) => {
      const key = liftKey(e, areaOf(e))
      const known = versions.get(key)
      if (!known) versions.set(key, [e])
      else if (!known.some((v) => v.id === e.id)) known.push(e)
      times.set(e.id, (times.get(e.id) ?? 0) + 1)
      for (const other of list.slice(i + 1)) together.set(pair(e, other), (together.get(pair(e, other)) ?? 0) + 1)
    })
  }
  const separate = (a: Exercise, b: Exercise) => (together.get(pair(a, b)) ?? 0) / Math.min(times.get(a.id)!, times.get(b.id)!) > 0.5

  const keys = new Map<string, string>()
  for (const [key, all] of versions) {
    // The most-done version first; each next one joins the first lift it isn't done together with.
    const lifts: Exercise[][] = []
    for (const e of all.sort((a, b) => times.get(b.id)! - times.get(a.id)! || (a.id < b.id ? -1 : 1))) {
      let at = lifts.findIndex((lift) => !lift.some((v) => separate(v, e)))
      if (at < 0) at = lifts.push([]) - 1
      lifts[at].push(e)
      keys.set(e.id, at === 0 ? key : `${key}|${at + 1}`)
    }
  }
  return keys
}

/** The latest workouts with their age, newest first. */
function recentWorkouts(sorted: readonly Workout[]): { workout: Workout; age: number }[] {
  const recent: { workout: Workout; age: number }[] = []
  let age = 0
  for (let i = sorted.length - 1; i >= 0 && recent.length < MAX_SESSIONS; i--) {
    if (i < sorted.length - 1) age += Math.min(MAX_GAP_DAYS, (sorted[i + 1].startedAt - sorted[i].startedAt) / DAY_MS)
    if (age > LOOKBACK_DAYS) break
    recent.push({ workout: sorted[i], age })
  }
  return recent
}

export function readHistory(workouts: readonly Workout[], exercisesById: Map<string, Exercise>): TrainingHistory {
  const logged = new Map<string, Exercise[]>()
  const usable = workouts
    .filter((w) => w.endedAt != null)
    .filter((w) => {
      const list = new Map<string, Exercise>()
      for (const entry of w.exercises) {
        const e = exercisesById.get(entry.exerciseId)
        if (e && isLift(e) && entry.sets.some((s) => s.done && isWorkingSet(s))) list.set(e.id, e)
      }
      logged.set(w.id, [...list.values()])
      return list.size > 0
    })
    .sort((a, b) => a.startedAt - b.startedAt)
  const recent = recentWorkouts(usable).reverse()
  const keys = liftKeys(recent.map(({ workout }) => logged.get(workout.id)!))

  const lifts = new Map<string, Lift>()
  const equipment = new Set<Equipment>()
  const sessions = recent.map(({ workout, age }): Session => {
    const weight = 0.5 ** (age / HALF_LIFE_DAYS)
    const session: Session = { workout, age, weight, lifts: new Map(), groups: new Map() }
    workout.exercises.forEach((entry, i) => {
      const exercise = exercisesById.get(entry.exerciseId)
      const done = entry.sets.filter((s) => s.done && isWorkingSet(s))
      if (!exercise || !isLift(exercise) || done.length === 0) return
      const area = areaOf(exercise)
      const key = keys.get(exercise.id)!
      const lift: Lift = lifts.get(key) ?? { key, area, versions: [], times: 0, age }
      lifts.set(key, lift)
      if (!session.lifts.has(key)) {
        lift.times++
        lift.age = age
        session.lifts.set(key, { versions: new Map(), position: i / Math.max(1, workout.exercises.length - 1) })
      }
      const inSession = session.lifts.get(key)!.versions
      if (!inSession.has(exercise.id)) {
        let version = lift.versions.find((v) => v.exercise.id === exercise.id)
        if (!version) lift.versions.push((version = { exercise, times: 0, weight: 0 }))
        version.times++
        version.weight += weight
      }
      const amounts = done.map((s) => (exercise.kind === 'duration' ? s.seconds : s.reps) ?? 0)
      inSession.set(exercise.id, [...(inSession.get(exercise.id) ?? []), ...amounts])
      equipment.add(exercise.equipment)
      if (area) {
        const group = areaGroup(area)
        session.groups.set(group, (session.groups.get(group) ?? 0) + done.length)
      }
    })
    return session
  })
  for (const lift of lifts.values()) lift.versions.sort((a, b) => b.weight - a.weight)

  const weeks = (sessions[0]?.age ?? 0) / 7
  // n sessions span n − 1 gaps.
  const perWeek = weeks > 0 ? (sessions.length - 1) / weeks : sessions.length
  return { sessions, lifts, equipment, perWeek }
}

/** Whether a lift was given up: missing from the last few `sessions` (oldest first), more than its usual gap. */
export function isDropped(key: string, sessions: readonly Session[]): boolean {
  const done = sessions.flatMap((s, i) => (s.lifts.has(key) ? [i] : []))
  if (done.length === 0) return false
  const usualGap = (done.at(-1)! - done[0] + 1) / done.length
  return sessions.length - 1 - done.at(-1)! >= Math.max(3, 2 * usualGap)
}
