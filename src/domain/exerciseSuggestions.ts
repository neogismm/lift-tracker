// Exercise suggestions for the logger.
//  - "add" picks what to add next during a workout: from earlier days' finished workouts and
//    from the exercises already in this workout.
//  - "swap" picks real substitutes for one exercise: same-muscle, compatible-kind exercises,
//    plus history of what the user did in that same routine slot.
//
// Add signals, strongest first:
//  - next:    came right after the exercise you're doing now (skipping ones already in this workout)
//  - routine: part of the same routine day as this workout
//  - named:   appeared in earlier workouts with the same name ("Push", "Upper body")
//  - with:    appeared in earlier workouts alongside exercises already in this workout
//  - regular: a regular across recent earlier workouts
//  - similar: library fallback - same primary muscles as the current exercise, below any history
//
// Pattern signals are weighted by recency (28-day half-life), so recent habits beat old ones.
// "Earlier" means finished workouts started on an earlier local calendar day — today's workouts
// never drive patterns, but they still mark exercises as done this week / done today and are
// ranked down. Exercises already in this workout are left out.
import { startOfWeek } from './analytics/weeks'
import { isWorkingSet } from './history'
import type { Exercise, Muscle, Workout, WorkoutExercise } from './types'
import { isAutoName } from './workoutName'

const DAY_MS = 86_400_000
/** Regular-exercise lookback window, in days before this workout. */
const REGULAR_LOOKBACK_DAYS = 56
/** Half-life for recency decay of pattern signals. */
const PATTERN_HALF_LIFE_DAYS = 28
/** Keeps every history-backed pick above library-only fallbacks. */
const HISTORY_TIER = 10

export type ExerciseSuggestionKind = 'next' | 'routine' | 'named' | 'with' | 'regular' | 'slot' | 'similar'

export interface ExerciseSuggestion {
  exerciseId: string
  kind: ExerciseSuggestionKind
  /** Short explanation for the suggestion row, e.g. "Usually after Bench Press". */
  reason: string
  /** Higher is better; only meaningful for ordering within one call. */
  score: number
}

/** A finished-workout index, reusable while only the live draft changes. */
export interface SuggestionHistorySession {
  workout: Workout
  /** Logged exercises in workout order. */
  entries: WorkoutExercise[]
  /** Distinct logged exercise ids. */
  ids: Set<string>
}

export interface SuggestionHistory {
  sessions: SuggestionHistorySession[]
}

/** Index finished workouts once; pass the result back via `history` on every suggestion call. */
export function buildSuggestionHistory(workouts: readonly Workout[]): SuggestionHistory {
  const sessions: SuggestionHistorySession[] = []
  for (const w of workouts) {
    if (w.endedAt == null) continue
    const entries: WorkoutExercise[] = []
    const ids = new Set<string>()
    for (const entry of w.exercises) {
      if (!hasLoggedWork(entry)) continue
      entries.push(entry)
      ids.add(entry.exerciseId)
    }
    if (entries.length > 0) sessions.push({ workout: w, entries, ids })
  }
  sessions.sort((a, b) => b.workout.startedAt - a.workout.startedAt)
  return { sessions }
}

export type SuggestPurpose = 'add' | 'swap'

export interface SuggestExercisesInput {
  workout: Workout
  /** All workouts; ignored when a prebuilt `history` is given (still handy for tests/simple callers). */
  workouts?: readonly Workout[]
  history?: SuggestionHistory
  exercisesById: Map<string, Exercise>
  /** Exercise currently being done (or swapped); shapes the "after" / "similar" picks. */
  focusExerciseId?: string
  purpose?: SuggestPurpose
  /** Entry being swapped (defaults to the first entry using `focusExerciseId`). */
  swapEntryId?: string
  /** Extra ids to leave out, on top of the exercises already in `workout`. */
  excludeExerciseIds?: Iterable<string>
  /** Include library-only "Similar to X" picks (default true). */
  includeSimilar?: boolean
  limit?: number
}

interface WeightedSession {
  session: SuggestionHistorySession
  weight: number
}

interface PairStats {
  w: number
  n: number
}

interface Stats {
  nextW: number
  nextN: number
  routineW: number
  routineN: number
  nameW: number
  nameN: number
  with: Map<string, PairStats>
  sessionsW: number
  sessionsN: number
}

/** "Bench Press (Barbell)" → "Bench Press" — keeps reasons compact in tight rows. */
function shortName(name: string): string {
  return name.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim() || name
}

function localDay(ms: number): number {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

function recencyWeight(workoutStartedAt: number, sessionStartedAt: number): number {
  const ageDays = Math.max(0, (workoutStartedAt - sessionStartedAt) / DAY_MS)
  return 0.5 ** (ageDays / PATTERN_HALF_LIFE_DAYS)
}

function hasLoggedWork(entry: WorkoutExercise): boolean {
  return entry.sets.some((s) => s.done && isWorkingSet(s))
}

function isRepKind(kind: Exercise['kind']): boolean {
  return kind === 'weight_reps' || kind === 'bodyweight_reps'
}

function compatibleKinds(a: Exercise['kind'], b: Exercise['kind']): boolean {
  return a === b || (isRepKind(a) && isRepKind(b))
}

function musclesOf(exercise: Exercise): Muscle[] {
  return [...exercise.primaryMuscles, ...exercise.secondaryMuscles]
}

function popularityBonus(exercise: Exercise): number {
  // Curated library entries with aliases act as a popularity proxy; custom exercises are equally
  // likely to be familiar to the user.
  return exercise.isCustom || exercise.aliases?.length ? 0.25 : 0
}

/**
 * Up to `limit` (default 5) exercises worth adding (or swapping into) `workout`, best first.
 * Never throws on missing exercises: unknown ids are skipped.
 */
export function suggestExercises(input: SuggestExercisesInput): ExerciseSuggestion[] {
  const { workout, exercisesById, focusExerciseId } = input
  const limit = Math.max(0, input.limit ?? 5)
  if (limit === 0) return []

  const purpose = input.purpose ?? 'add'
  const history = input.history ?? buildSuggestionHistory(input.workouts ?? [])

  const startedDay = localDay(workout.startedAt)
  const weekStart = startOfWeek(workout.startedAt)
  const pastSessions: WeightedSession[] = []
  const todaySessions: SuggestionHistorySession[] = []
  for (const session of history.sessions) {
    const w = session.workout
    if (w.id === workout.id || w.endedAt == null || w.startedAt >= workout.startedAt) continue
    const day = localDay(w.startedAt)
    if (day < startedDay) {
      pastSessions.push({ session, weight: recencyWeight(workout.startedAt, w.startedAt) })
    } else if (day === startedDay) {
      todaySessions.push(session)
    }
  }
  // pastSessions keeps history's newest-first order.

  const currentIds = new Set(workout.exercises.map((e) => e.exerciseId))
  const excluded = new Set<string>(currentIds)
  if (focusExerciseId) excluded.add(focusExerciseId)
  for (const id of input.excludeExerciseIds ?? []) excluded.add(id)

  const focus = focusExerciseId ? exercisesById.get(focusExerciseId) : undefined

  const doneTodayIds = new Set<string>()
  for (const session of todaySessions) for (const id of session.ids) doneTodayIds.add(id)
  const doneThisWeekIds = new Set<string>(doneTodayIds)
  for (const { session } of pastSessions) {
    if (session.workout.startedAt >= weekStart) for (const id of session.ids) doneThisWeekIds.add(id)
  }
  const hasThisWeekHistory = doneThisWeekIds.size > 0

  const lastSeen = new Map<string, number>()
  for (const { session } of pastSessions) {
    for (const id of session.ids) {
      if (excluded.has(id) || !exercisesById.has(id)) continue
      lastSeen.set(id, Math.max(lastSeen.get(id) ?? 0, session.workout.startedAt))
    }
  }

  if (purpose === 'swap') {
    const swappedEntry =
      (input.swapEntryId ? workout.exercises.find((e) => e.id === input.swapEntryId) : undefined) ??
      workout.exercises.find((e) => e.exerciseId === focusExerciseId)
    const source = focus ?? (swappedEntry ? exercisesById.get(swappedEntry.exerciseId) : undefined)
    if (!source) return []
    return suggestSwaps({ source, swappedEntry, workout, pastSessions, excluded, exercisesById, lastSeen, limit })
  }

  const stats = new Map<string, Stats>()
  const getStats = (id: string): Stats => {
    let s = stats.get(id)
    if (!s) {
      s = {
        nextW: 0,
        nextN: 0,
        routineW: 0,
        routineN: 0,
        nameW: 0,
        nameN: 0,
        with: new Map(),
        sessionsW: 0,
        sessionsN: 0,
      }
      stats.set(id, s)
    }
    return s
  }

  // 1. Next logged exercise after the focus, skipping ones already in this workout.
  let focusTotalW = 0
  if (focus) {
    for (const { session, weight } of pastSessions) {
      if (!session.ids.has(focus.id)) continue
      focusTotalW += weight
      const i = session.entries.findIndex((e) => e.exerciseId === focus.id)
      if (i < 0) continue
      for (let j = i + 1; j < session.entries.length; j++) {
        const nextId = session.entries[j].exerciseId
        if (excluded.has(nextId) || !exercisesById.has(nextId)) continue
        const s = getStats(nextId)
        s.nextW += weight
        s.nextN++
        break
      }
    }
  }

  // 2. Same routine day / same workout name.
  const routineDayId = workout.routineDayId
  const routineId = workout.routineId
  const matchesRoutineDay = (w: Workout) =>
    routineDayId != null && w.routineDayId === routineDayId && (routineId == null || w.routineId === routineId)
  const currentName = workout.name.trim()
  const hasUsefulName = !isAutoName(workout.name) && currentName !== ''
  const normalName = currentName.toLowerCase()
  const matchesName = (w: Workout) =>
    hasUsefulName && !isAutoName(w.name) && w.name.trim().toLowerCase() === normalName
  const routineLabel =
    (hasUsefulName ? currentName : undefined) ??
    pastSessions.find(({ session }) => matchesRoutineDay(session.workout) && !isAutoName(session.workout.name))?.session
      .workout.name.trim()

  let routineTotalW = 0
  let nameTotalW = 0
  for (const { session, weight } of pastSessions) {
    const byRoutine = matchesRoutineDay(session.workout)
    const byName = !byRoutine && matchesName(session.workout)
    if (!byRoutine && !byName) continue
    if (byRoutine) routineTotalW += weight
    else nameTotalW += weight
    for (const id of session.ids) {
      if (excluded.has(id) || !exercisesById.has(id)) continue
      const s = getStats(id)
      if (byRoutine) {
        s.routineW += weight
        s.routineN++
      } else {
        s.nameW += weight
        s.nameN++
      }
    }
  }

  // 3. Co-occurrence with exercises already in this workout.
  const contextIds = [...currentIds].filter((id) => exercisesById.has(id))
  const partnerTotalW = new Map<string, number>()
  for (const { session, weight } of pastSessions) {
    for (const partnerId of contextIds) {
      if (!session.ids.has(partnerId)) continue
      partnerTotalW.set(partnerId, (partnerTotalW.get(partnerId) ?? 0) + weight)
      for (const candidateId of session.ids) {
        if (candidateId === partnerId || excluded.has(candidateId) || !exercisesById.has(candidateId)) continue
        const s = getStats(candidateId)
        const pair = s.with.get(partnerId) ?? { w: 0, n: 0 }
        pair.w += weight
        pair.n++
        s.with.set(partnerId, pair)
      }
    }
  }

  // 4. Regulars in the recent lookback window; weighted sessions keep old habits from dominating.
  const regularFrom = workout.startedAt - REGULAR_LOOKBACK_DAYS * DAY_MS
  for (const { session, weight } of pastSessions) {
    if (session.workout.startedAt < regularFrom) continue
    for (const id of session.ids) {
      if (excluded.has(id) || !exercisesById.has(id)) continue
      const s = getStats(id)
      s.sessionsW += weight
      s.sessionsN++
    }
  }

  // 5. Rank history-backed picks (every one gets HISTORY_TIER, keeping them above library fallbacks).
  const currentMuscles = new Set<Muscle>()
  for (const entry of workout.exercises) {
    const ex = exercisesById.get(entry.exerciseId)
    if (ex) for (const m of musclesOf(ex)) currentMuscles.add(m)
  }
  const hasCurrent = currentIds.size > 0

  const ranked: (ExerciseSuggestion & { lastAt: number; name: string })[] = []
  const historyIds = new Set<string>()
  for (const [exerciseId, s] of stats) {
    if (excluded.has(exerciseId)) continue
    const exercise = exercisesById.get(exerciseId)
    if (!exercise) continue

    let historyScore = 0
    if (s.nextW > 0 && focusTotalW > 0) {
      historyScore +=
        Math.min(s.nextW, 8) * 3 + (s.nextW / focusTotalW) * Math.min(focusTotalW, 1.5) * 4
    }
    if (s.routineW > 0 && routineTotalW > 0) {
      historyScore +=
        Math.min(s.routineW, 8) * 2.5 + (s.routineW / routineTotalW) * Math.min(routineTotalW, 1.5) * 4
    }
    if (s.nameW > 0 && nameTotalW > 0) {
      historyScore +=
        Math.min(s.nameW, 8) * 1.5 + (s.nameW / nameTotalW) * Math.min(nameTotalW, 1.5) * 3
    }
    let bestPartner: { id: string; w: number; n: number; ratio: number } | undefined
    for (const [partnerId, pair] of s.with) {
      const totalW = partnerTotalW.get(partnerId) ?? pair.w
      const ratio = totalW > 0 ? pair.w / totalW : 0
      historyScore += Math.min(pair.w, 6) * 1.2 + ratio * Math.min(totalW, 1.5) * 2.5
      if (
        !bestPartner ||
        pair.w > bestPartner.w ||
        (pair.w === bestPartner.w && ratio > bestPartner.ratio)
      ) {
        bestPartner = { id: partnerId, w: pair.w, n: pair.n, ratio }
      }
    }

    const relevantRegular =
      s.sessionsN > 0 &&
      (!hasCurrent ||
        currentMuscles.size === 0 ||
        exercise.primaryMuscles.some((m) => currentMuscles.has(m)))
    const dueRegular =
      relevantRegular && s.sessionsN >= 2 && !doneThisWeekIds.has(exerciseId) && hasThisWeekHistory
    const regularScore = relevantRegular
      ? Math.min(s.sessionsW, 6) * 0.35 + (dueRegular ? 1.2 : 0)
      : 0
    const hasHistory = historyScore > 0 || regularScore > 0
    if (!hasHistory) continue

    const doneToday = doneTodayIds.has(exerciseId)
    let score = HISTORY_TIER + historyScore + regularScore
    if (doneToday) score -= 3

    let kind: ExerciseSuggestionKind
    let reason: string
    if (s.nextW > 0 && focus) {
      kind = 'next'
      reason = `${s.nextW >= 1.2 ? 'Usually after' : 'After'} ${shortName(focus.name)}`
    } else if (s.routineW > 0) {
      kind = 'routine'
      reason = routineLabel ? `In your ${routineLabel} routine` : 'On this routine day'
    } else if (s.nameW > 0) {
      kind = 'named'
      reason = `Often in ${currentName}`
    } else if (bestPartner) {
      kind = 'with'
      const partnerName = exercisesById.get(bestPartner.id)?.name ?? 'this workout'
      reason = `${bestPartner.w >= 1.2 ? 'Usually with' : 'With'} ${shortName(partnerName)}`
    } else if (regularScore > 0) {
      kind = 'regular'
      reason = doneToday
        ? 'Done today'
        : dueRegular
          ? 'Not done this week'
          : s.sessionsN >= 2
            ? 'Usually in your workouts'
            : 'Done before'
    } else {
      continue
    }

    ranked.push({
      exerciseId,
      kind,
      reason,
      score,
      lastAt: lastSeen.get(exerciseId) ?? 0,
      name: exercise.name,
    })
    historyIds.add(exerciseId)
  }

  // 6. Library similarity only fills remaining slots, always below history-backed picks.
  if ((input.includeSimilar ?? true) && ranked.length < limit) {
    const sources: Exercise[] = []
    if (focus) {
      sources.push(focus)
    } else {
      for (const entry of workout.exercises) {
        const ex = exercisesById.get(entry.exerciseId)
        if (ex && !sources.some((s) => s.id === ex.id)) sources.push(ex)
      }
    }
    const sourceInfo = sources
      .filter((ex) => ex.primaryMuscles.length > 0)
      .map((ex) => ({ ex, muscles: new Set<Muscle>([...ex.primaryMuscles, ...ex.secondaryMuscles]) }))
    if (sourceInfo.length > 0) {
      for (const candidate of exercisesById.values()) {
        if (excluded.has(candidate.id) || historyIds.has(candidate.id) || candidate.primaryMuscles.length === 0) {
          continue
        }
        let bestScore = 0
        let bestSource: Exercise | undefined
        for (const { ex: source, muscles: sourceMuscles } of sourceInfo) {
          if (!compatibleKinds(candidate.kind, source.kind)) continue
          const shared = candidate.primaryMuscles.filter((m) => source.primaryMuscles.includes(m)).length
          if (shared === 0) continue
          const secondaryShared = candidate.secondaryMuscles.filter((m) => sourceMuscles.has(m)).length
          const score =
            shared * 0.35 +
            (candidate.kind === source.kind ? 0.3 : 0) +
            (candidate.equipment === source.equipment ? 0.15 : 0) +
            popularityBonus(candidate) +
            Math.min(secondaryShared, 3) * 0.05
          if (score > bestScore) {
            bestScore = score
            bestSource = source
          }
        }
        if (!bestSource) continue
        if (doneTodayIds.has(candidate.id)) bestScore -= 1
        if (bestScore <= 0) continue
        ranked.push({
          exerciseId: candidate.id,
          kind: 'similar',
          reason: `Similar to ${shortName(bestSource.name)}`,
          score: bestScore,
          lastAt: 0,
          name: candidate.name,
        })
      }
    }
  }

  ranked.sort((a, b) => b.score - a.score || b.lastAt - a.lastAt || a.name.localeCompare(b.name))
  return ranked.slice(0, limit).map(({ exerciseId, kind, reason, score }) => ({
    exerciseId,
    kind,
    reason,
    score,
  }))
}

// ---------- swap ranking ----------

function suggestSwaps({
  source,
  swappedEntry,
  workout,
  pastSessions,
  excluded,
  exercisesById,
  lastSeen,
  limit,
}: {
  source: Exercise
  swappedEntry: WorkoutExercise | undefined
  workout: Workout
  pastSessions: readonly WeightedSession[]
  excluded: Set<string>
  exercisesById: Map<string, Exercise>
  lastSeen: Map<string, number>
  limit: number
}): ExerciseSuggestion[] {
  const slotRoutineExerciseId = swappedEntry?.routineExerciseId
  const slotIndex = swappedEntry ? workout.exercises.findIndex((e) => e.id === swappedEntry.id) : -1
  const slotDayId = workout.routineDayId
  const slotRoutineId = workout.routineId
  const matchesSlotRoutine = (w: Workout) =>
    slotDayId != null && w.routineDayId === slotDayId && (slotRoutineId == null || w.routineId === slotRoutineId)

  // What the user put in this same routine slot before.
  const slotStats = new Map<string, PairStats>()
  let slotTotalW = 0
  for (const { session, weight } of pastSessions) {
    let slotEntry: WorkoutExercise | undefined
    if (slotRoutineExerciseId) {
      slotEntry = session.workout.exercises.find(
        (e) => e.routineExerciseId === slotRoutineExerciseId && hasLoggedWork(e),
      )
    } else if (matchesSlotRoutine(session.workout) && slotIndex >= 0) {
      const candidateEntry = session.workout.exercises[slotIndex]
      if (candidateEntry && hasLoggedWork(candidateEntry)) slotEntry = candidateEntry
    }
    if (!slotEntry) continue
    const id = slotEntry.exerciseId
    if (!exercisesById.has(id)) continue
    slotTotalW += weight
    if (excluded.has(id)) continue
    const slot = slotStats.get(id) ?? { w: 0, n: 0 }
    slot.w += weight
    slot.n++
    slotStats.set(id, slot)
  }

  // Favour exercises the user already knows, within the regular lookback window.
  const regularFrom = workout.startedAt - REGULAR_LOOKBACK_DAYS * DAY_MS
  const familiar = new Map<string, number>()
  for (const { session, weight } of pastSessions) {
    if (session.workout.startedAt < regularFrom) continue
    for (const id of session.ids) {
      if (excluded.has(id) || !exercisesById.has(id)) continue
      familiar.set(id, (familiar.get(id) ?? 0) + weight)
    }
  }

  const sourceMuscles = new Set<Muscle>([...source.primaryMuscles, ...source.secondaryMuscles])
  const ranked: (ExerciseSuggestion & { lastAt: number; name: string })[] = []

  for (const candidate of exercisesById.values()) {
    if (excluded.has(candidate.id) || candidate.primaryMuscles.length === 0) continue
    if (!compatibleKinds(candidate.kind, source.kind)) continue
    const shared = candidate.primaryMuscles.filter((m) => source.primaryMuscles.includes(m)).length
    if (shared === 0) continue
    const secondaryShared = candidate.secondaryMuscles.filter((m) => sourceMuscles.has(m)).length

    const similarity =
      0.5 +
      shared * 0.35 +
      (candidate.kind === source.kind ? 0.35 : 0) +
      // Swaps often happen because the usual equipment is unavailable; prefer a different setup.
      (candidate.equipment !== source.equipment ? 0.35 : 0) +
      popularityBonus(candidate) +
      Math.min(secondaryShared, 3) * 0.05

    const slot = slotStats.get(candidate.id)
    const slotScore = slot
      ? Math.min(slot.w, 6) * 3 + (slotTotalW > 0 ? (slot.w / slotTotalW) * Math.min(slotTotalW, 1.5) * 4 : 0)
      : 0
    const familiarScore = Math.min(familiar.get(candidate.id) ?? 0, 6) * 0.25
    const score = similarity + slotScore + familiarScore

    ranked.push({
      exerciseId: candidate.id,
      kind: slot ? 'slot' : 'similar',
      reason: slot
        ? slot.w >= 1.2
          ? 'Usually in this spot'
          : 'Used here before'
        : `Similar to ${shortName(source.name)}`,
      score,
      lastAt: lastSeen.get(candidate.id) ?? 0,
      name: candidate.name,
    })
  }

  ranked.sort((a, b) => b.score - a.score || b.lastAt - a.lastAt || a.name.localeCompare(b.name))
  return ranked.slice(0, limit).map(({ exerciseId, kind, reason, score }) => ({
    exerciseId,
    kind,
    reason,
    score,
  }))
}
