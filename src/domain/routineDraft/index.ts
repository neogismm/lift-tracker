// Drafts a routine from logged workouts. Rules only, no AI: instant, offline and the same every time.
//  1. Days: the ones the user already repeats (ownDays.ts), or a standard split when nothing repeats.
//  2. Exercises: each lift goes on the day it's usually done, as often as they do it now.
//  3. Gaps: areas with no direct work lately get a new exercise, two per day at most, on equipment
//     they already use (standard.ts).
import { areaGroup, areaOf, areasCovered, type MuscleArea } from '../muscleAreas'
import type { Exercise, Routine, RoutineExercise, Settings, Workout } from '../types'
import { nameDays } from './names'
import { findOwnDays } from './ownDays'
import { readHistory, type Lift, type LiftVersion, type Session, type TrainingHistory } from './sessions'
import { GAPS, STANDARD_SPLITS, standardDays, standardSplitFor, type Gap, type StandardDay, type StandardSplit } from './standard'

export type { StandardSplit } from './standard'

/** Finished workouts needed before a draft means anything. */
export const MIN_WORKOUTS = 3
const MAX_PER_DAY = 8
const MAX_NEW_PER_DAY = 2
/** On a standard split a day the user has never trained still gets this many exercises. */
const MIN_STANDARD_DAY = 4
/** New exercises start light on volume. */
const NEW_SETS = 2
const MAX_SETS = 5
/** How long a lift done just once still counts. */
const ONE_OFF_DAYS = 21
/** Days within this share of the best one are a toss-up; the emptier day gets the lift. */
const TOSS_UP = 0.75
/** To be on more than one day, a lift has to show up in this share of each day's workouts. */
const REPEAT_SHARE = 0.5

export type SplitChoice = 'own' | StandardSplit

export interface DraftExercise {
  exerciseId: string
  area?: MuscleArea
  sets: number
  repMin: number
  repMax: number
  targetSeconds?: number
  /** Added to fill a gap, not something the user has logged. */
  isNew: boolean
  /** Recent workouts with this exact exercise. */
  timesDone: number
  /** Recent workouts with any version of it (Smith or barbell incline press). */
  timesAnyVersion: number
  /** Swaps: other versions the user does (with counts), or other ways to fill the gap (0). */
  alternatives: { exerciseId: string; timesDone: number }[]
}

export interface DraftDay {
  name: string
  exercises: DraftExercise[]
}

export interface RoutineDraft {
  split: SplitChoice
  /** Every split on offer, recommended first. */
  splits: SplitChoice[]
  /** Workouts the draft is based on. */
  workoutsUsed: number
  days: DraftDay[]
}

export interface DraftInput {
  workouts: readonly Workout[]
  exercisesById: Map<string, Exercise>
  settings: Pick<Settings, 'defaultSets' | 'defaultRepMin' | 'defaultRepMax'>
  /** Leave out for the recommended split. */
  split?: SplitChoice
}

/** How many more workouts are needed before `draftRoutine` returns something. 0 = ready. */
export function workoutsUntilDraft(workouts: readonly Workout[], exercisesById: Map<string, Exercise>): number {
  return Math.max(0, MIN_WORKOUTS - readHistory(workouts, exercisesById).sessions.length)
}

export function draftRoutine(input: DraftInput): RoutineDraft | null {
  const history = readHistory(input.workouts, input.exercisesById)
  if (history.sessions.length < MIN_WORKOUTS) return null

  const own = findOwnDays(history.sessions)
  const recommended = standardSplitFor(history.perWeek)
  const standard = [recommended, ...STANDARD_SPLITS.filter((s) => s !== recommended)]
  const splits: SplitChoice[] = own ? ['own', ...standard] : standard
  const split = input.split && splits.includes(input.split) ? input.split : splits[0]

  const ctx: Context = { ...input, history, lifts: regularLifts(history) }
  const plan = split === 'own' ? ownPlan(own!) : standardPlan(ctx, standardDays(split as StandardSplit, ctx.lifts))
  placeLifts(plan, ctx.lifts)
  const gaps = planGaps(plan, ctx)
  const filled = plan
    .map((day, i) => ({ day, exercises: day.order([...trim(day, gaps[i].length, ctx), ...gaps[i]]) }))
    .filter((d) => d.exercises.length > 0)
  const names = nameDays(
    filled.map((d) => ({ exercises: d.exercises.filter((e) => !e.isNew), workoutNames: d.day.sessions?.map((s) => s.workout.name) ?? [] })),
  )
  const days = filled.map(({ day, exercises }, i): DraftDay => ({ name: day.standard?.name ?? names[i], exercises }))
  return { split, splits, workoutsUsed: history.sessions.length, days }
}

// ---------- days ----------

interface Context extends DraftInput {
  history: TrainingHistory
  /** Lifts worth keeping in a routine. */
  lifts: Lift[]
}

interface PlanDay {
  /** The workouts behind one of the user's own days. */
  sessions?: Session[]
  standard?: StandardDay
  /** 0–1: how strongly a lift belongs here. */
  share: (lift: Lift) => number
  /** How many of the rotation's days this lift should be on to keep doing it as often as now. */
  timesPerRotation: (lift: Lift) => number
  /** Most exercises of the user's own it should hold. */
  size: number
  lifts: Lift[]
  order: (exercises: DraftExercise[]) => DraftExercise[]
}

const areaOrder = new Map<MuscleArea, number>(
  (
    [
      'legs.quads', 'legs.hinge', 'chest.mid', 'chest.upper', 'back.lats', 'back.mid', 'shoulders.front', 'chest.lower',
      'legs.curl', 'legs.glutes', 'shoulders.side', 'shoulders.rear', 'back.traps', 'triceps.long', 'triceps.outer',
      'biceps.main', 'biceps.brachialis', 'legs.calves', 'back.lower', 'other.hips', 'core.abs', 'core.obliques',
      'other.forearms', 'other.neck',
    ] satisfies MuscleArea[]
  ).map((a, i) => [a, i]),
)
const rank = (e: { area?: MuscleArea }) => (e.area ? areaOrder.get(e.area)! : areaOrder.size)

function ownPlan(days: Session[][]): PlanDay[] {
  const share = (sessions: Session[], key: string) =>
    sessions.reduce((n, s) => n + (s.lifts.has(key) ? s.weight : 0), 0) / sessions.reduce((n, s) => n + s.weight, 0)
  return days.map((sessions) => {
    const counts = sessions.map((s) => s.lifts.size).sort((a, b) => a - b)
    const usual = counts[Math.min(counts.length - 1, Math.floor(counts.length * 0.75))]
    const position = (e: DraftExercise): number | undefined => {
      const at = sessions.flatMap((s) => [...s.lifts.values()].filter((l) => l.exerciseIds.includes(e.exerciseId)).map((l) => l.position))
      return at.length > 0 ? at.reduce((a, b) => a + b, 0) / at.length : undefined
    }
    return {
      sessions,
      share: (lift) => share(sessions, lift.key),
      timesPerRotation: (lift) => days.reduce((n, d) => n + share(d, lift.key), 0),
      size: Math.max(MIN_STANDARD_DAY, Math.min(MAX_PER_DAY, usual)),
      lifts: [],
      // Their own order; an exercise that's new to this day follows the last one for the same muscles.
      order: (exercises) => {
        const known = exercises.filter((e) => !e.isNew && position(e) != null).sort((a, b) => position(a)! - position(b)!)
        for (const e of exercises.filter((x) => !known.includes(x)).sort((a, b) => rank(a) - rank(b))) {
          const group = e.area && areaGroup(e.area)
          const after = known.findLastIndex((k) => k.area && areaGroup(k.area) === group)
          known.splice(after >= 0 ? after + 1 : known.length, 0, e)
        }
        return known
      },
    }
  })
}

function standardPlan({ history }: Context, days: readonly StandardDay[]): PlanDay[] {
  const total = history.sessions.reduce((n, s) => n + s.weight, 0)
  const often = (lift: Lift) => history.sessions.reduce((n, s) => n + (s.lifts.has(lift.key) ? s.weight : 0), 0) / total
  return days.map((day) => ({
    standard: day,
    // The day that lists the area comes first; others of the same kind only take repeats.
    share: (lift) => {
      if (!lift.area) return 0.01
      if (day.areas.includes(lift.area)) return often(lift)
      return day.groups.includes(areaGroup(lift.area)) ? often(lift) * 0.7 : 0
    },
    timesPerRotation: (lift) => often(lift) * days.length,
    size: MAX_PER_DAY,
    lifts: [],
    order: (exercises) => [...exercises].sort((a, b) => rank(a) - rank(b)),
  }))
}

// ---------- the user's own lifts ----------

/** Everything done more than once lately. A one-off counts if it's recent and all they do for that area. */
function regularLifts(history: TrainingHistory): Lift[] {
  const lifts = [...history.lifts.values()]
  // Just started: too early to tell a one-off from a habit.
  if (history.sessions.length < 6) return lifts
  const recently = history.sessions.at(-1)!.workout.startedAt - ONE_OFF_DAYS * 86_400_000
  return lifts.filter(
    (l) => l.times >= 2 || (l.versions[0].lastAt >= recently && l.area && lifts.every((o) => o === l || o.area !== l.area)),
  )
}

/** Puts every regular lift on its day, or on several when they do it that often. */
function placeLifts(plan: PlanDay[], lifts: readonly Lift[]): void {
  const choices = lifts
    .map((lift) => {
      const shares = plan.map((day) => ({ day, share: day.share(lift) }))
      const usual = shares.filter((d) => d.share > 0).sort((a, b) => b.share - a.share)
      // Core and forearm work done on its own fits any day with room. Other lifts without a day belong
      // to one the user has dropped.
      const group = lift.area && areaGroup(lift.area)
      const fitsAnywhere = !group || group === 'core' || group === 'other'
      const days = usual.length > 0 ? usual : fitsAnywhere ? shares.map((d) => ({ ...d, share: 0.01 })) : []
      const expected = plan[0].timesPerRotation(lift)
      const repeats = days.filter((d) => d.share >= REPEAT_SHARE).length
      const slots = Math.max(1, Math.min(repeats, Math.round(expected)))
      const close = days.filter((d) => d.share >= (days[0]?.share ?? 0) * TOSS_UP).length
      return { lift, days, slots, tossUp: slots < close }
    })
    .filter((c) => c.days.length > 0)
    // Clear cases first, so toss-ups can see which day has room.
    .sort((a, b) => Number(a.tossUp) - Number(b.tossUp) || b.days[0].share - a.days[0].share)

  const room = (d: PlanDay) => d.size - d.lifts.length
  for (const { lift, days, slots } of choices) {
    let left = days
    for (let n = 0; n < slots && left.length > 0; n++) {
      const best = left.filter((d) => d.share >= left[0].share * TOSS_UP)
      const pick = best.reduce((a, b) => (room(b.day) > room(a.day) ? b : a))
      pick.day.lifts.push(lift)
      left = left.filter((d) => d !== pick)
    }
  }
}

/** The day's lifts as exercises, at most `size`: one per area first, then the most-done of the rest. */
function trim(day: PlanDay, reserved: number, ctx: Context): DraftExercise[] {
  const limit = Math.min(day.size, MAX_PER_DAY - reserved)
  const left = [...day.lifts].sort((a, b) => day.share(b) - day.share(a) || b.times - a.times)
  const kept: Lift[] = []
  const count = (area: MuscleArea | undefined) => (area ? kept.filter((l) => l.area === area).length : 0)
  while (kept.length < limit && left.length > 0) {
    const next = left.reduce((a, b) => (count(b.area) < count(a.area) ? b : a))
    kept.push(next)
    left.splice(left.indexOf(next), 1)
  }
  return kept.map((lift) => toExercise(lift, day, ctx))
}

/** With two middles: the lower one for sets, so a draft never adds work; the upper one for reps, where tired last sets pull it down. */
const lowerMedian = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)] ?? 0
const upperMedian = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0
const REP_RANGES = [[3, 6], [5, 8], [6, 10], [8, 12], [10, 15], [12, 20], [15, 30]] as const

function repRange(reps: number, settings: DraftInput['settings']): readonly [number, number] {
  const { defaultRepMin: min, defaultRepMax: max } = settings
  if (max > min && reps >= min && reps <= max) return [min, max]
  const miss = (r: readonly [number, number]) => Math.abs((r[0] + r[1]) / 2 - reps)
  return REP_RANGES.reduce((best, r) => (miss(r) < miss(best) ? r : best))
}

/** Sets, reps and version as done on that day, so a heavy and a light day stay different. */
function toExercise(lift: Lift, day: PlanDay, { history, settings }: Context): DraftExercise {
  const there = day.sessions?.filter((s) => s.lifts.has(lift.key)) ?? []
  const sessions = there.length > 0 ? there : history.sessions
  const done = sessions.flatMap((s) => s.lifts.get(lift.key) ?? [])
  const thatDay = (id: string) => sessions.reduce((n, s) => n + (s.lifts.get(lift.key)?.exerciseIds.includes(id) ? s.weight : 0), 0)
  const score = (v: LiftVersion) => 2 * thatDay(v.exercise.id) + v.weight
  const [main, ...others] = [...lift.versions].sort((a, b) => score(b) - score(a) || b.lastAt - a.lastAt)
  const amount = upperMedian(done.flatMap((d) => d.amounts))
  const timed = main.exercise.kind === 'duration'
  const [repMin, repMax] = timed ? [0, 0] : repRange(amount, settings)
  return {
    exerciseId: main.exercise.id,
    ...(lift.area ? { area: lift.area } : {}),
    sets: Math.min(MAX_SETS, Math.max(Math.min(2, settings.defaultSets), lowerMedian(done.map((d) => d.sets)))),
    repMin,
    repMax,
    ...(timed ? { targetSeconds: Math.max(5, Math.round(amount / 5) * 5) } : {}),
    isNew: false,
    timesDone: main.times,
    timesAnyVersion: lift.times,
    alternatives: others.map((v) => ({ exerciseId: v.exercise.id, timesDone: v.times })),
  }
}

// ---------- gaps ----------

/** Extra exercises per day for areas none of the user's regular lifts train: one they've tried, or a new one. */
function planGaps(plan: PlanDay[], ctx: Context): DraftExercise[][] {
  const { history } = ctx
  const out: DraftExercise[][] = plan.map(() => [])
  for (const gap of GAPS) {
    if (plan.some((d) => d.lifts.some((l) => l.area === gap.area))) continue
    const i = plan[0].standard ? plan.findIndex((d) => d.standard!.areas.includes(gap.area)) : hostDay(plan, gap)
    if (i < 0) continue
    const short = plan[i].standard && plan[i].lifts.length + out[i].length < MIN_STANDARD_DAY
    if (out[i].length >= MAX_NEW_PER_DAY && !short) continue
    const tried = [...history.lifts.values()].filter((l) => l.area === gap.area)
    if (tried.length > 0) {
      out[i].push(toExercise(tried.reduce((a, b) => (b.versions[0].lastAt > a.versions[0].lastAt ? b : a)), plan[i], ctx))
      continue
    }
    const options = gap.exerciseIds.filter((id) => {
      const e = ctx.exercisesById.get(id)
      return e && history.equipment.has(e.equipment)
    })
    if (options.length === 0) continue
    const exercise = ctx.exercisesById.get(options[0])!
    const small = exercise.secondaryMuscles.length === 0 || ['shoulders.rear', 'shoulders.side', 'legs.calves'].includes(gap.area)
    const timed = exercise.kind === 'duration'
    out[i].push({
      exerciseId: exercise.id,
      area: gap.area,
      sets: NEW_SETS,
      repMin: timed ? 0 : small ? 10 : 8,
      repMax: timed ? 0 : small ? 15 : 12,
      ...(timed ? { targetSeconds: 30 } : {}),
      isNew: true,
      timesDone: 0,
      timesAnyVersion: 0,
      alternatives: options.slice(1).map((id) => ({ exerciseId: id, timesDone: 0 })),
    })
  }
  return out
}

/** The day that already does most work for the gap's muscles, or −1. */
function hostDay(plan: PlanDay[], gap: Gap): number {
  for (const group of gap.hosts) {
    const counts = plan.map((d) => d.lifts.filter((l) => l.area && areaGroup(l.area) === group).length)
    const most = Math.max(...counts)
    if (most > 0) return counts.indexOf(most)
  }
  return -1
}

// ---------- after the draft ----------

export type AreaStatus = 'yours' | 'new' | 'none'

/** Which areas the drafted days cover: with the user's own exercises, only with new ones, or not at all. */
export function draftCoverage(days: readonly DraftDay[], exercisesById: Map<string, Exercise>): (areas: readonly MuscleArea[]) => AreaStatus {
  const status = new Map<MuscleArea, AreaStatus>()
  for (const e of days.flatMap((d) => d.exercises)) {
    const exercise = exercisesById.get(e.exerciseId)
    for (const area of exercise ? areasCovered(exercise) : []) {
      if (status.get(area) !== 'yours') status.set(area, e.isNew ? 'new' : 'yours')
    }
  }
  return (areas) => {
    const all = areas.map((a) => status.get(a))
    return all.includes('yours') ? 'yours' : all.includes('new') ? 'new' : 'none'
  }
}

/** The same slot with another exercise: sets and reps stay, and the old one becomes a swap. */
export function swapDraftExercise(e: DraftExercise, exerciseId: string, exercisesById: Map<string, Exercise>): DraftExercise {
  const chosen = e.alternatives.find((a) => a.exerciseId === exerciseId)
  if (!chosen) return e
  const exercise = exercisesById.get(exerciseId)
  const area = exercise && areaOf(exercise)
  return {
    ...e,
    ...chosen,
    ...(area ? { area } : {}),
    alternatives: [{ exerciseId: e.exerciseId, timesDone: e.timesDone }, ...e.alternatives.filter((a) => a !== chosen)],
  }
}

export function draftToRoutine(draft: Pick<RoutineDraft, 'split' | 'days'>, newId: () => string, now: number): Routine {
  const days = draft.days.filter((d) => d.exercises.length > 0)
  return {
    id: newId(),
    name: routineName(draft.split, days.length),
    days: days.map((d) => ({
      id: newId(),
      name: d.name,
      exercises: d.exercises.map(
        (e): RoutineExercise => ({
          id: newId(),
          exerciseId: e.exerciseId,
          sets: e.sets,
          repMin: e.repMin,
          repMax: e.repMax,
          ...(e.targetSeconds != null ? { targetSeconds: e.targetSeconds } : {}),
        }),
      ),
    })),
    createdAt: now,
    updatedAt: now,
  }
}

export function routineName(split: SplitChoice, days: number): string {
  switch (split) {
    case 'own':
      return days === 1 ? 'My workout' : `My ${days}-day split`
    case 'full-body':
      return 'Full Body'
    case 'upper-lower':
      return 'Upper Lower'
    case 'push-pull-legs':
      return 'Push Pull Legs'
  }
}
