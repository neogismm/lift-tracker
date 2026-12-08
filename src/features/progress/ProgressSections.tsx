import type { MuscleGroupStats, RecentPR, TopLift, WeekCount, WeekVolume } from '../../domain/analytics'
import type { StreakInfo } from '../../domain/streak'
import type { Exercise, Unit, Workout } from '../../domain/types'
import { ConsistencyCard } from './ConsistencyCard'
import { MuscleSetsCard } from './MuscleSetsCard'
import { RecentPRsCard } from './RecentPRsCard'
import { TopLiftsCard } from './TopLiftsCard'
import { VolumeCard } from './VolumeCard'

/**
 * The progress body. Lives in its own module so the Recharts chunk only loads when the
 * Progress tab is opened (same pattern as src/features/exercise-detail/ExerciseCharts.tsx).
 */
export function ProgressSections({
  weeks,
  weeksInRange,
  target,
  streak,
  muscleStats,
  volume,
  prRows,
  lifts,
  exercisesById,
  workoutsById,
  unit,
  linkExercises = true,
}: {
  weeks: WeekCount[]
  weeksInRange: number
  target: number
  streak: StreakInfo
  muscleStats: MuscleGroupStats[]
  volume: WeekVolume[]
  prRows: RecentPR[]
  lifts: TopLift[]
  exercisesById: Map<string, Exercise>
  workoutsById: Map<string, Workout>
  unit: Unit
  /** False for a friend's data: exercise rows must not link to the viewer's own exercise pages. */
  linkExercises?: boolean
}) {
  return (
    <>
      <ConsistencyCard weeks={weeks} streak={streak} target={target} />
      <MuscleSetsCard stats={muscleStats} weeks={weeksInRange} />
      <VolumeCard weeks={volume} unit={unit} />
      <RecentPRsCard
        rows={prRows}
        exercisesById={exercisesById}
        workoutsById={workoutsById}
        unit={unit}
        linkExercises={linkExercises}
      />
      <TopLiftsCard lifts={lifts} unit={unit} linkExercises={linkExercises} />
    </>
  )
}
