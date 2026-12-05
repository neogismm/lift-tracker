import { lazy, Suspense, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { EmptyState, Page, PageHeader, Spinner } from '../components/ui'
import { useExercises, useSettings, useWorkouts } from '../data/hooks'
import {
  muscleGroupSets,
  rangeWeeks,
  recentPRs,
  topLifts,
  weeklyVolume,
  weeklyWorkoutCounts,
  type ProgressRange,
} from '../domain/analytics'
import { DEFAULT_WEEKLY_TARGET, weeklyStreak } from '../domain/streak'
import { BodyweightCard } from '../features/bodyweight/BodyweightCard'
import { RangePicker } from '../features/progress/RangePicker'
import { paths } from '../paths'

// Recharts is heavy; load the charts only when the Progress tab is opened.
const ProgressSections = lazy(() =>
  import('../features/progress/ProgressSections').then((m) => ({ default: m.ProgressSections })),
)

export default function Progress() {
  const workouts = useWorkouts()
  const { byId } = useExercises()
  const settings = useSettings()
  const [now] = useState(() => Date.now())
  const [range, setRange] = useState<ProgressRange>('12W')

  const finished = useMemo(() => workouts.filter((w) => w.endedAt != null), [workouts])
  const target = settings.weeklyTarget ?? DEFAULT_WEEKLY_TARGET
  const streak = useMemo(() => weeklyStreak(workouts, target, now), [workouts, target, now])
  const weeks = useMemo(() => weeklyWorkoutCounts(workouts, range, now), [workouts, range, now])
  const muscleStats = useMemo(() => muscleGroupSets(workouts, byId, range, now), [workouts, byId, range, now])
  const volume = useMemo(() => weeklyVolume(workouts, byId, range, now), [workouts, byId, range, now])
  const lifts = useMemo(() => topLifts(workouts, byId, range, now), [workouts, byId, range, now])
  const prRows = useMemo(() => recentPRs(workouts, byId), [workouts, byId])
  const workoutsById = useMemo(() => new Map(workouts.map((w) => [w.id, w])), [workouts])

  if (finished.length === 0) {
    return (
      <>
        <PageHeader title="Progress" />
        <Page className="space-y-5">
          <EmptyState title="No workouts yet">
            Finish a workout and your streaks, muscle-group sets and PRs show up here.{' '}
            <Link to={paths.home()} className="text-accent underline-offset-2 active:underline">
              Start one from Today
            </Link>
            .
          </EmptyState>
          <BodyweightCard />
        </Page>
      </>
    )
  }

  return (
    <>
      <PageHeader title="Progress" />
      <Page className="space-y-5">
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
            exercisesById={byId}
            workoutsById={workoutsById}
            unit={settings.unit}
          />
        </Suspense>
        <BodyweightCard />
      </Page>
    </>
  )
}
