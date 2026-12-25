// Drafts a routine from logged workouts. Rules only, no AI: instant, offline and the same every time.
//  1. Days: the ones the user already repeats (ownDays.ts), or a standard split when nothing repeats.
//  2. Exercises: each lift goes on the day it's usually done, as often as they do it now.
//  3. Gaps: areas with no direct work lately get an exercise where there's room, two per day at most:
//     one they've tried, else a new one on equipment they already use (standard.ts).
import { areaGroup, areaOf, areasCovered, type MuscleArea } from '../muscleAreas'
import type { Exercise, Routine, RoutineExercise, Settings, Workout } from '../types'
import { nameDays } from './names'
import { findOwnDays } from './ownDays'
import { isDropped, readHistory, type Lift, type LiftVersion, type Session, type TrainingHistory } from './sessions'
import { GAPS, STANDARD_SPLITS, standardDays, standardSplitFor, type Gap, type StandardDay, type StandardSplit } from './standard'

export type { StandardSplit } from './standard'

/** Finished workouts needed before a draft means anything. */
export const MIN_WORKOUTS = 3
const MAX_PER_DAY = 8
/** Added for gaps per day, at most. */
const MAX_ADDED_PER_DAY = 2
/** How much longer than usual one of the user's own days may get: first for lifts that take turns, then for gaps. */
const MAX_LONGER = 2
/** A lift done in at least this share of a day's workouts takes turns with others; less is an exception. */
const TAKES_TURNS = 0.25
/** On a standard split a day the user has never trained still gets this many exercises. */
const MIN_STANDARD_DAY = 4
/** New exercises start light on volume. */
const NEW_SETS = 2
const NEW_SECONDS = 30
/** What the routine editor accepts. */
const MAX_SETS = 20
const MAX_SECONDS = 3600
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
  /** Added because no regular exercise trains its area. */
  fillsGap: boolean
  /** Not something the user has logged lately; only when it fills a gap. */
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
  settings: Pick<Settings, 'defaultRepMin' | 'defaultRepMax'>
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

  const ctx: Context = { ...input, history, lifts: regularLifts(history, own ?? []) }
  const plan = split === 'own' ? ownPlan(own!) : standardPlan(ctx, standardDays(split as StandardSplit, ctx.lifts))
  placeLifts(plan, ctx)
  for (const day of plan) day.lifts = trim(day)
  const gaps = planGaps(plan, ctx)
  const filled = plan
    .map((day, i) => ({ day, exercises: day.order([...day.lifts.map((lift) => toExercise(lift, day, ctx)), ...gaps[i]]) }))
    .filter((d) => d.exercises.length > 0)
  const names = nameDays(
    filled.map((d) => ({ exercises: d.exercises.filter((e) => !e.fillsGap), workoutNames: d.day.sessions?.map((s) => s.workout.name) ?? [] })),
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
  /** How many exercises they usually do that day. */
  size: number
  /** The most it may hold. */
  maxSize: number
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
const isTimed = (e: Exercise) => e.kind === 'duration'
const rank = (e: { area?: MuscleArea }) => (e.area ? areaOrder.get(e.area)! : areaOrder.size)

function ownPlan(days: Session[][]): PlanDay[] {
  const share = (sessions: Session[], key: string) =>
    isDropped(key, sessions)
      ? 0
      : sessions.reduce((n, s) => n + (s.lifts.has(key) ? s.weight : 0), 0) / sessions.reduce((n, s) => n + s.weight, 0)
  return days.map((sessions) => {
    const counts = sessions.map((s) => s.lifts.size).sort((a, b) => a - b)
    const usual = counts[Math.min(counts.length - 1, Math.floor(counts.length * 0.75))]
    const size = Math.max(MIN_STANDARD_DAY, Math.min(MAX_PER_DAY, usual))
    const position = (e: DraftExercise): number | undefined => {
      const at = sessions.flatMap((s) => [...s.lifts.values()].filter((l) => l.versions.has(e.exerciseId)).map((l) => l.position))
      return at.length > 0 ? at.reduce((a, b) => a + b, 0) / at.length : undefined
    }
    return {
      sessions,
      share: (lift) => share(sessions, lift.key),
      timesPerRotation: (lift) => days.reduce((n, d) => n + share(d, lift.key), 0),
      size,
      maxSize: Math.min(MAX_PER_DAY, size + MAX_LONGER),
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
  const often = (lift: Lift) =>
    droppedLately(lift, history) ? 0 : history.sessions.reduce((n, s) => n + (s.lifts.has(lift.key) ? s.weight : 0), 0) / total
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
    maxSize: MAX_PER_DAY,
    lifts: [],
    order: (exercises) => [...exercises].sort((a, b) => rank(a) - rank(b)),
  }))
}

// ---------- the user's own lifts ----------

/**
 * Everything done more than once lately. A one-off counts while its day has hardly come round yet, or if
 * it's recent and nothing else trains that area regularly.
 */
function regularLifts(history: TrainingHistory, own: readonly Session[][]): Lift[] {
  const lifts = [...history.lifts.values()]
  // Just started: too early to tell a one-off from a habit.
  if (history.sessions.length < 6) return lifts
  const early = own.filter((day) => day.length <= 3).flat()
  const covered = new Set(lifts.filter((l) => l.times >= 2).map((l) => l.area))
  return lifts.filter(
    (l) => l.times >= 2 || early.some((s) => s.lifts.has(l.key)) || (l.age <= ONE_OFF_DAYS && l.area != null && !covered.has(l.area)),
  )
}

/** Core, forearms and unknown exercises get tacked on anywhere, so they don't belong to a kind of day. */
function fitsAnyDay(lift: Lift): boolean {
  const group = lift.area && areaGroup(lift.area)
  return !group || group === 'core' || group === 'other'
}

/** Given up while the user kept training the same muscles (or training at all, if it fits any day). */
function droppedLately(lift: Lift, { sessions }: TrainingHistory): boolean {
  return isDropped(lift.key, fitsAnyDay(lift) ? sessions : sessions.filter((s) => s.groups.has(areaGroup(lift.area!))))
}

/** Puts every regular lift on its day, or on several when they do it that often. */
function placeLifts(plan: PlanDay[], { history, lifts }: Context): void {
  const choices = lifts
    .map((lift) => {
      const shares = plan.map((day) => ({ day, share: day.share(lift) }))
      const usual = shares.filter((d) => d.share > 0).sort((a, b) => b.share - a.share)
      // Core and forearm work done on its own fits any day with room. Other lifts without a day belong
      // to one the user has dropped.
      const fitsAnywhere = fitsAnyDay(lift) && !droppedLately(lift, history)
      const homeless = usual.length === 0
      const days = !homeless ? usual : fitsAnywhere ? shares.map((d) => ({ ...d, share: 0.01 })) : []
      const expected = plan[0].timesPerRotation(lift)
      const repeats = days.filter((d) => d.share >= REPEAT_SHARE).length
      const slots = Math.max(1, Math.min(repeats, Math.round(expected)))
      const close = days.filter((d) => d.share >= (days[0]?.share ?? 0) * TOSS_UP).length
      return { lift, days, slots, homeless, tossUp: slots < close }
    })
    .filter((c) => c.days.length > 0)
    // Clear cases first, so toss-ups can see which day has room.
    .sort((a, b) => Number(a.tossUp) - Number(b.tossUp) || b.days[0].share - a.days[0].share)

  const room = (d: PlanDay) => d.size - d.lifts.length
  for (const { lift, days, slots, homeless } of choices) {
    let left = days
    for (let n = 0; n < slots && left.length > 0; n++) {
      const best = left.filter((d) => d.share >= left[0].share * TOSS_UP)
      const pick = best.reduce((a, b) => (room(b.day) > room(a.day) ? b : a))
      pick.day.lifts.push(lift)
      // Comes on top of what they usually do that day.
      if (homeless) {
        pick.day.size = Math.min(MAX_PER_DAY, pick.day.size + 1)
        pick.day.maxSize = Math.min(MAX_PER_DAY, pick.day.maxSize + 1)
      }
      left = left.filter((d) => d !== pick)
    }
  }
}

/**
 * The day's lifts, the ones done most first, where a second one for the same area counts half. As many as
 * usual, and a few more if they take turns (deadlifts one week, rows the next).
 */
function trim(day: PlanDay): Lift[] {
  const left = [...day.lifts].sort((a, b) => day.share(b) - day.share(a) || b.times - a.times)
  const kept: Lift[] = []
  const value = (lift: Lift) => day.share(lift) / (1 + (lift.area ? kept.filter((l) => l.area === lift.area).length : 0))
  while (left.length > 0 && kept.length < day.maxSize) {
    const next = left.reduce((a, b) => (value(b) > value(a) ? b : a))
    left.splice(left.indexOf(next), 1)
    if (kept.length < day.size || day.share(next) >= TAKES_TURNS) kept.push(next)
  }
  return kept
}

/** With two middles: the lower one for sets, so a draft never adds work; the upper one for reps, where tired last sets pull it down. */
const lowerMedian = (values: number[]): number | undefined => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)]
const upperMedian = (values: number[]): number | undefined => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
const REP_RANGES = [[1, 3], [3, 6], [5, 8], [6, 10], [8, 12], [10, 15], [12, 20], [15, 30]] as const

function repRange(reps: number | undefined, settings: DraftInput['settings']): readonly [number, number] {
  const { defaultRepMin: min, defaultRepMax: max } = settings
  if (reps == null || (max > min && reps >= min && reps <= max)) return [min, max]
  const miss = (r: readonly [number, number]) => Math.abs((r[0] + r[1]) / 2 - reps)
  return REP_RANGES.reduce((best, r) => (miss(r) < miss(best) ? r : best))
}

/** Sets, reps and version as done on that day, so a heavy and a light day stay different. */
function toExercise(lift: Lift, day: PlanDay, { history, settings }: Context): DraftExercise {
  const there = day.sessions?.filter((s) => s.lifts.has(lift.key)) ?? []
  const sessions = there.length > 0 ? there : history.sessions
  const thatDay = (v: LiftVersion) => sessions.reduce((n, s) => n + (s.lifts.get(lift.key)?.versions.has(v.exercise.id) ? s.weight : 0), 0)
  const [main, ...others] = [...lift.versions].sort((a, b) => thatDay(b) - thatDay(a) || b.weight - a.weight)
  const done = sessions.flatMap((s) => {
    const amounts = s.lifts.get(lift.key)?.versions.get(main.exercise.id)
    return amounts ? [amounts] : []
  })
  // Per workout, so 5 × 3 one week and 3 × 10 the next don't end up as 3 × 3.
  const usual = done.map((sets) => ({ sets: sets.length, amount: upperMedian(sets.filter((n) => n > 0)) }))
  const amount = upperMedian(usual.flatMap((u) => u.amount ?? []))
  const [repMin, repMax] = isTimed(main.exercise) ? [0, 0] : repRange(amount, settings)
  const alike = isTimed(main.exercise) ? usual : usual.filter((u) => repRange(u.amount, settings)[0] === repMin)
  return {
    exerciseId: main.exercise.id,
    ...(lift.area ? { area: lift.area } : {}),
    sets: Math.min(MAX_SETS, lowerMedian(alike.map((u) => u.sets)) ?? 1),
    repMin,
    repMax,
    ...(isTimed(main.exercise) ? { targetSeconds: Math.min(MAX_SECONDS, Math.max(5, Math.round((amount ?? NEW_SECONDS) / 5) * 5)) } : {}),
    fillsGap: false,
    isNew: false,
    timesDone: main.times,
    timesAnyVersion: lift.times,
    alternatives: others.map((v) => ({ exerciseId: v.exercise.id, timesDone: v.times })),
  }
}

// ---------- gaps ----------

/** Where someone starts with an exercise they haven't done. */
function startingTarget(exercise: Exercise, area: MuscleArea | undefined): Pick<DraftExercise, 'repMin' | 'repMax' | 'targetSeconds'> {
  if (isTimed(exercise)) return { repMin: 0, repMax: 0, targetSeconds: NEW_SECONDS }
  const small =
    exercise.secondaryMuscles.length === 0 ||
    (area && (areaGroup(area) === 'core' || ['shoulders.rear', 'shoulders.side', 'legs.calves'].includes(area)))
  return small ? { repMin: 10, repMax: 15 } : { repMin: 8, repMax: 12 }
}

/** Extra exercises per day for areas none of the drafted lifts train: one they've tried, or a new one. */
function planGaps(plan: PlanDay[], ctx: Context): DraftExercise[][] {
  const { history } = ctx
  const out: DraftExercise[][] = plan.map(() => [])
  const hasRoom = (i: number) => {
    const size = plan[i].lifts.length + out[i].length
    return size < plan[i].maxSize && (out[i].length < MAX_ADDED_PER_DAY || (plan[i].standard != null && size < MIN_STANDARD_DAY))
  }
  for (const gap of GAPS) {
    if (plan.some((d) => d.lifts.some((l) => l.area === gap.area))) continue
    const i = hostDays(plan, gap, out).find(hasRoom)
    if (i == null) continue
    const tried = [...history.lifts.values()].filter((l) => l.area === gap.area)
    if (tried.length > 0) {
      out[i].push({ ...toExercise(tried.reduce((a, b) => (b.age < a.age ? b : a)), plan[i], ctx), fillsGap: true })
      continue
    }
    const options = gap.exerciseIds.flatMap((id) => {
      const e = ctx.exercisesById.get(id)
      return e && history.equipment.has(e.equipment) ? [e] : []
    })
    if (options.length === 0) continue
    out[i].push({
      exerciseId: options[0].id,
      area: gap.area,
      sets: NEW_SETS,
      ...startingTarget(options[0], gap.area),
      fillsGap: true,
      isNew: true,
      timesDone: 0,
      timesAnyVersion: 0,
      alternatives: options.slice(1).map((e) => ({ exerciseId: e.id, timesDone: 0 })),
    })
  }
  return out
}

/** Days the gap's exercise suits, best first: the ones that do the most for the same muscles. */
function hostDays(plan: PlanDay[], gap: Gap, added: readonly DraftExercise[][]): number[] {
  const all = plan.map((_, i) => i)
  if (plan[0].standard) {
    const group = areaGroup(gap.area)
    const own = all.filter((i) => plan[i].standard!.areas.includes(gap.area))
    return [...own, ...all.filter((i) => !own.includes(i) && plan[i].standard!.groups.includes(group))]
  }
  const days = gap.hosts.flatMap((group) => {
    const counts = plan.map((d) => d.lifts.filter((l) => l.area && areaGroup(l.area) === group).length)
    const most = Math.max(...counts)
    return all
      .filter((i) => counts[i] > 0 && counts[i] >= most / 2)
      .sort((a, b) => counts[b] - counts[a] || added[a].length - added[b].length)
  })
  return [...new Set(days)]
}

// ---------- after the draft ----------

export type AreaStatus = 'yours' | 'added' | 'none'

/** Which areas the drafted days cover: with what the user does, only with what the draft adds, or not at all. */
export function draftCoverage(days: readonly DraftDay[], exercisesById: Map<string, Exercise>): (areas: readonly MuscleArea[]) => AreaStatus {
  const status = new Map<MuscleArea, AreaStatus>()
  for (const e of days.flatMap((d) => d.exercises)) {
    const exercise = exercisesById.get(e.exerciseId)
    for (const area of exercise ? areasCovered(exercise) : []) {
      if (status.get(area) !== 'yours') status.set(area, e.fillsGap ? 'added' : 'yours')
    }
  }
  return (areas) => {
    const all = areas.map((a) => status.get(a))
    return all.includes('yours') ? 'yours' : all.includes('added') ? 'added' : 'none'
  }
}

/** The same slot with another exercise: sets and reps stay (unless one is timed), and the old one becomes a swap. */
export function swapDraftExercise(e: DraftExercise, exerciseId: string, exercisesById: Map<string, Exercise>): DraftExercise {
  const chosen = e.alternatives.find((a) => a.exerciseId === exerciseId)
  if (!chosen) return e
  const exercise = exercisesById.get(exerciseId)
  const area = exercise && areaOf(exercise)
  const { targetSeconds, ...rest } = e
  const sameKind = !exercise || isTimed(exercise) === (targetSeconds != null)
  return {
    ...(sameKind ? e : { ...rest, ...startingTarget(exercise, area) }),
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
