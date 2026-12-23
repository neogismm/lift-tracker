// Running "best so far" per exercise, used for PR detection and all-time records.
import type { Exercise, Workout } from '../types'
import type { PersonalRecord, PRKind } from './index'
import { chronological, EPS, sessionStats, type SessionStats } from './stats'

export const PR_KIND_ORDER: PRKind[] = ['weight', 'e1rm', 'reps', 'volume', 'duration', 'distance', 'pace']
const kindRank = (k: PRKind) => PR_KIND_ORDER.indexOf(k)

/** pace is seconds per km — lower is better. */
function beats(kind: PRKind, value: number, prev: number): boolean {
  return kind === 'pace' ? value < prev - EPS : value > prev + EPS
}

interface Candidate {
  kind: PRKind
  value: number
  setId?: string
  /** weight: most reps done at it. */
  reps?: number
}

/** Values of the session that compete for a record (bodyweight "reps at weight" handled separately). */
function candidates(exercise: Exercise, st: SessionStats): Candidate[] {
  const out: Candidate[] = []
  const push = (kind: PRKind, ref: { value: number; setId?: string } | undefined, reps?: number) => {
    if (ref) out.push({ kind, value: ref.value, setId: ref.setId, reps })
  }
  switch (exercise.kind) {
    case 'weight_reps':
      push('weight', st.weight, st.weightReps)
      push('e1rm', st.e1rm)
      if (st.volume != null) push('volume', { value: st.volume })
      break
    case 'bodyweight_reps':
      push('weight', st.weight, st.weightReps)
      push('reps', st.reps)
      break
    case 'duration':
      push('duration', st.duration)
      break
    case 'distance':
      push('distance', st.distance)
      push('pace', st.pace)
      break
  }
  return out
}

export class ExerciseBests {
  /** Current all-time best per kind. Ties: the earliest wins, but the same weight for more reps takes over. */
  readonly records = new Map<PRKind, PersonalRecord>()
  /** Reps of the weight record's set. */
  private weightReps = 0
  /** bodyweight_reps: most reps ever done at each added weight. */
  private readonly repsAtWeight = new Map<number, { weightKg: number; reps: number }>()
  readonly exercise: Exercise

  constructor(exercise: Exercise) {
    this.exercise = exercise
  }

  /** PRs this session would set against everything added so far. Doesn't mutate. */
  compare(st: SessionStats): PersonalRecord[] {
    const out: PersonalRecord[] = []
    const base = { exerciseId: this.exercise.id, workoutId: st.workoutId, date: st.date }
    const isBodyweight = this.exercise.kind === 'bodyweight_reps'

    for (const c of candidates(this.exercise, st)) {
      if (isBodyweight && c.kind === 'reps') continue // weight-aware, below
      if (isBodyweight && c.kind === 'weight' && !(c.value > EPS)) continue // only real added weight
      const prev = this.records.get(c.kind)
      if (prev && beats(c.kind, c.value, prev.value)) {
        out.push({ ...base, kind: c.kind, value: c.value, previous: prev.value, setId: c.setId })
      }
    }

    if (isBodyweight && this.repsAtWeight.size > 0) {
      let best: { reps: number; weightKg: number; setId: string; previous: number } | undefined
      for (const s of st.repSets) {
        let prevBest: number | undefined
        for (const p of this.repsAtWeight.values()) {
          if (p.weightKg >= s.weightKg - EPS && (prevBest == null || p.reps > prevBest)) prevBest = p.reps
        }
        if (prevBest == null || s.reps <= prevBest) continue
        if (!best || s.reps > best.reps || (s.reps === best.reps && s.weightKg > best.weightKg + EPS)) {
          best = { reps: s.reps, weightKg: s.weightKg, setId: s.setId, previous: prevBest }
        }
      }
      if (best) out.push({ ...base, kind: 'reps', value: best.reps, previous: best.previous, setId: best.setId })
    }

    return out.sort((a, b) => kindRank(a.kind) - kindRank(b.kind))
  }

  /** Fold the session into the running bests. */
  add(st: SessionStats): void {
    for (const c of candidates(this.exercise, st)) {
      const prev = this.records.get(c.kind)
      const better = !prev || beats(c.kind, c.value, prev.value)
      const moreReps =
        c.kind === 'weight' && prev != null && Math.abs(c.value - prev.value) <= EPS && (c.reps ?? 0) > this.weightReps
      if (better || moreReps) {
        if (c.kind === 'weight') this.weightReps = c.reps ?? 0
        this.records.set(c.kind, {
          exerciseId: this.exercise.id,
          kind: c.kind,
          value: moreReps ? prev.value : c.value,
          previous: moreReps ? prev.previous : prev?.value,
          workoutId: st.workoutId,
          setId: c.setId,
          date: st.date,
        })
      }
    }
    for (const s of st.repSets) {
      const key = Math.round(s.weightKg * 1e4)
      const cur = this.repsAtWeight.get(key)
      if (!cur || s.reps > cur.reps) this.repsAtWeight.set(key, { weightKg: s.weightKg, reps: s.reps })
    }
  }

  /** All-time records worth showing, in a stable order. */
  current(): PersonalRecord[] {
    return [...this.records.values()]
      .filter((r) => !(this.exercise.kind === 'bodyweight_reps' && r.kind === 'weight' && !(r.value > EPS)))
      .sort((a, b) => kindRank(a.kind) - kindRank(b.kind))
  }
}

function uniqueExerciseIds(w: Workout): string[] {
  return [...new Set(w.exercises.map((e) => e.exerciseId))]
}

/** PRs set in `workout` vs every finished workout that started strictly before it. */
export function detectWorkoutPRs(
  workout: Workout,
  allWorkouts: Workout[],
  exercisesById: Map<string, Exercise>,
): PersonalRecord[] {
  const trackers: ExerciseBests[] = []
  for (const id of uniqueExerciseIds(workout)) {
    const ex = exercisesById.get(id)
    if (ex) trackers.push(new ExerciseBests(ex))
  }
  if (trackers.length === 0) return []
  for (const w of chronological(allWorkouts)) {
    if (w.startedAt >= workout.startedAt) break
    if (w.id === workout.id) continue
    for (const t of trackers) {
      const st = sessionStats(w, t.exercise)
      if (st) t.add(st)
    }
  }
  const out: PersonalRecord[] = []
  for (const t of trackers) {
    const st = sessionStats(workout, t.exercise)
    if (st) out.push(...t.compare(st))
  }
  return out
}

/**
 * PRs for every finished workout in one chronological pass — same result as calling
 * detectPRs on each, but O(n). Keyed by workout id.
 */
export function detectAllPRs(workouts: Workout[], exercisesById: Map<string, Exercise>): Map<string, PersonalRecord[]> {
  const trackers = new Map<string, ExerciseBests>()
  const out = new Map<string, PersonalRecord[]>()
  const list = chronological(workouts)
  for (let i = 0; i < list.length; ) {
    // Workouts starting at the same instant don't count as "earlier" than each other.
    let j = i
    while (j < list.length && list[j].startedAt === list[i].startedAt) j++
    const pending: [ExerciseBests, SessionStats][] = []
    for (const w of list.slice(i, j)) {
      const prs: PersonalRecord[] = []
      for (const id of uniqueExerciseIds(w)) {
        const ex = exercisesById.get(id)
        if (!ex) continue
        let t = trackers.get(id)
        if (!t) trackers.set(id, (t = new ExerciseBests(ex)))
        const st = sessionStats(w, ex)
        if (!st) continue
        prs.push(...t.compare(st))
        pending.push([t, st])
      }
      out.set(w.id, prs)
    }
    for (const [t, st] of pending) t.add(st)
    i = j
  }
  return out
}

export function currentRecords(workouts: Workout[], exercise: Exercise): PersonalRecord[] {
  const t = new ExerciseBests(exercise)
  for (const w of chronological(workouts)) {
    const st = sessionStats(w, exercise)
    if (st) t.add(st)
  }
  return t.current()
}
