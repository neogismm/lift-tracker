// Reads finished workouts into what the draft needs: sessions made of "lifts", where a lift is one
// movement in all its versions (Smith and barbell incline press are one slot, not two).
import { isWorkingSet } from '../history'
import { areaGroup, areaOf, isLift, type AreaGroup, type MuscleArea } from '../muscleAreas'
import type { Equipment, Exercise, Workout } from '../types'

const DAY_MS = 86_400_000
/** How far back a draft looks, counted from the last workout so a break doesn't erase the history. */
export const LOOKBACK_DAYS = 56
/** Recent sessions weigh more: half as much every four weeks. */
const HALF_LIFE_DAYS = 28

export interface SessionLift {
  /** Versions done that day. */
  exerciseIds: string[]
  /** Working sets, all versions together. */
  sets: number
  /** Reps (or seconds) of each set. */
  amounts: number[]
  /** Place in the workout, 0 (first) to 1 (last). */
  position: number
}

export interface Session {
  workout: Workout
  weight: number
  lifts: Map<string, SessionLift>
  /** Working sets per muscle group. */
  groups: Map<AreaGroup, number>
}

export interface LiftVersion {
  exercise: Exercise
  times: number
  weight: number
  lastAt: number
}

export interface Lift {
  key: string
  area: MuscleArea | undefined
  /** Most-done first. */
  versions: LiftVersion[]
  /** Sessions it was done in. */
  times: number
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

const liftKey = (exercise: Exercise, area: MuscleArea | undefined) => `${area ?? '?'}|${movementName(exercise, area)}`

/** Lift key per exercise. Versions someone regularly does in the same workout stay separate lifts. */
function liftKeys(workouts: readonly Workout[], logged: Map<string, Exercise[]>): Map<string, string> {
  const times = new Map<string, number>()
  const together = new Map<string, number>()
  const base = new Map<string, string>()
  for (const w of workouts) {
    const list = logged.get(w.id) ?? []
    for (const e of list) {
      base.set(e.id, liftKey(e, areaOf(e)))
      times.set(e.id, (times.get(e.id) ?? 0) + 1)
      for (const other of list) {
        if (other.id > e.id && liftKey(other, areaOf(other)) === base.get(e.id)) {
          const pair = `${e.id}\n${other.id}`
          together.set(pair, (together.get(pair) ?? 0) + 1)
        }
      }
    }
  }
  const keys = new Map(base)
  for (const [pair, n] of together) {
    const [a, b] = pair.split('\n')
    if (n < 2 || n / Math.min(times.get(a)!, times.get(b)!) <= 0.5) continue
    keys.set(a, `${base.get(a)}|${a}`)
    keys.set(b, `${base.get(b)}|${b}`)
  }
  return keys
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
  const lastAt = usable.at(-1)?.startedAt ?? 0
  const recent = usable.filter((w) => w.startedAt >= lastAt - LOOKBACK_DAYS * DAY_MS)
  const keys = liftKeys(recent, logged)

  const lifts = new Map<string, Lift>()
  const equipment = new Set<Equipment>()
  const sessions = recent.map((workout): Session => {
    const weight = 0.5 ** ((lastAt - workout.startedAt) / DAY_MS / HALF_LIFE_DAYS)
    const session: Session = { workout, weight, lifts: new Map(), groups: new Map() }
    const seen = new Set<string>()
    workout.exercises.forEach((entry, i) => {
      const exercise = exercisesById.get(entry.exerciseId)
      const done = entry.sets.filter((s) => s.done && isWorkingSet(s))
      if (!exercise || !isLift(exercise) || done.length === 0) return
      const area = areaOf(exercise)
      const key = keys.get(exercise.id)!
      const inSession = session.lifts.get(key) ?? { exerciseIds: [], sets: 0, amounts: [], position: i / Math.max(1, workout.exercises.length - 1) }
      if (!inSession.exerciseIds.includes(exercise.id)) inSession.exerciseIds.push(exercise.id)
      inSession.sets += done.length
      for (const s of done) inSession.amounts.push((exercise.kind === 'duration' ? s.seconds : s.reps) ?? 0)
      const lift = lifts.get(key) ?? { key, area, versions: [], times: 0 }
      if (!session.lifts.has(key)) lift.times++
      session.lifts.set(key, inSession)
      if (!seen.has(exercise.id)) {
        seen.add(exercise.id)
        let version = lift.versions.find((v) => v.exercise.id === exercise.id)
        if (!version) lift.versions.push((version = { exercise, times: 0, weight: 0, lastAt: 0 }))
        version.times++
        version.weight += weight
        version.lastAt = workout.startedAt
      }
      lifts.set(key, lift)
      equipment.add(exercise.equipment)
      if (area) {
        const group = areaGroup(area)
        session.groups.set(group, (session.groups.get(group) ?? 0) + done.length)
      }
    })
    return session
  })
  for (const lift of lifts.values()) lift.versions.sort((a, b) => b.weight - a.weight || b.lastAt - a.lastAt)

  const weeks = sessions.length > 1 ? (lastAt - sessions[0].workout.startedAt) / DAY_MS / 7 : 0
  // n sessions span n − 1 gaps.
  const perWeek = weeks > 0 ? (sessions.length - 1) / weeks : sessions.length
  return { sessions, lifts, equipment, perWeek }
}
