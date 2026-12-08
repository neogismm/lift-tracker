import { lazy, Suspense, useMemo, useState } from 'react'
import { EmptyState, Spinner } from '../../components/ui'
import {
  muscleGroupSets,
  rangeWeeks,
  recentPRs,
  topLifts,
  weeklyVolume,
  weeklyWorkoutCounts,
  type ProgressRange,
} from '../../domain/analytics'
import { DEFAULT_WEEKLY_TARGET, weeklyStreak } from '../../domain/streak'
import type { Exercise, Unit, Workout } from '../../domain/types'
import { RangePicker } from '../progress/RangePicker'

// Recharts is heavy; load the charts only when the Progress tab is opened (same as Progress.tsx).
const ProgressSections = lazy(() =>
  import('../progress/ProgressSections').then((m) => ({ default: m.ProgressSections })),
)

/**
 * The friend's Progress tab. Same sections as the viewer's own Progress screen, but exercise rows
 * are not links (they would open the viewer's exercise page) and there is no bodyweight card.
 */
export function FriendProfileProgress({
  workouts,
  exercisesById,
  unit,
  now,
}: {
  workouts: Workout[]
  exercisesById: Map<string, Exercise>
  unit: Unit
  now: number
}) {
  const [range, setRange] = useState<ProgressRange>('12W')

  const finished = useMemo(() => workouts.filter((w) => w.endedAt != null), [workouts])
  const target = DEFAULT_WEEKLY_TARGET
  const streak = useMemo(() => weeklyStreak(workouts, target, now), [workouts, target, now])
  const weeks = useMemo(() => weeklyWorkoutCounts(workouts, range, now), [workouts, range, now])
  const muscleStats = useMemo(() => muscleGroupSets(workouts, exercisesById, range, now), [workouts, exercisesById, range, now])
  const volume = useMemo(() => weeklyVolume(workouts, exercisesById, range, now), [workouts, exercisesById, range, now])
  const lifts = useMemo(() => topLifts(workouts, exercisesById, range, now), [workouts, exercisesById, range, now])
  const prRows = useMemo(() => recentPRs(workouts, exercisesById), [workouts, exercisesById])
  const workoutsById = useMemo(() => new Map(workouts.map((w) => [w.id, w])), [workouts])

  if (finished.length === 0) {
    return <EmptyState title="No workouts yet">Finished workouts will show up here.</EmptyState>
  }

  return (
    <div className="space-y-5">
      <RangePicker value={range} onChange={setRange} />
      <Suspense fallback={<Spinner />}>
        <ProgressSections
          weeks={weeks}
          weeksInRange={rangeWeeks(range)}
          target={target}
          streak={streak}
          muscleStats={muscleStats}
          volume={volume}
          prRows={prRows}
          lifts={lifts}
          exercisesById={exercisesById}
          workoutsById={workoutsById}
          unit={unit}
          linkExercises={false}
        />
      </Suspense>
    </div>
  )
}
