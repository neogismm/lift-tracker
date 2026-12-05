import { lazy, Suspense, useMemo } from 'react'
import { Link, useParams } from 'react-router'
import { EmptyState, Page, PageHeader, Skeleton } from '../components/ui'
import { useData, useExercise, useSettings, useWorkouts } from '../data/hooks'
import { exerciseRecords, exerciseTrend } from '../domain/analytics'
import type { Exercise } from '../domain/types'
import { ExerciseInfo } from '../features/exercise-detail/ExerciseInfo'
import { ExerciseSettingsCard } from '../features/exercise-detail/ExerciseSettingsCard'
import { GoalCard } from '../features/exercise-detail/GoalCard'
import { RecordsCard } from '../features/exercise-detail/RecordsCard'
import { SessionList } from '../features/exercise-detail/SessionList'
import { paths } from '../paths'

// Recharts is heavy; load it only when an exercise page is opened.
const ExerciseCharts = lazy(() => import('../features/exercise-detail/ExerciseCharts').then((m) => ({ default: m.ExerciseCharts })))

export default function ExerciseDetail() {
  const { id } = useParams()
  const exercise = useExercise(id)

  if (!exercise) {
    return (
      <>
        <PageHeader title="Exercise" back />
        <Page>
          <EmptyState title="Exercise not found">
            It may have been deleted.{' '}
            <Link to={paths.exercises()} className="text-accent underline-offset-2 active:underline">
              Browse exercises
            </Link>
          </EmptyState>
        </Page>
      </>
    )
  }
  return <ExerciseDetailView key={exercise.id} exercise={exercise} />
}

function ExerciseDetailView({ exercise }: { exercise: Exercise }) {
  const workouts = useWorkouts()
  const { unit } = useSettings()
  const meta = useData().exerciseMeta[exercise.id]
  const trend = useMemo(() => exerciseTrend(workouts, exercise), [workouts, exercise])
  const records = useMemo(() => exerciseRecords(workouts, exercise), [workouts, exercise])
  const goal = exercise.kind === 'weight_reps' ? meta?.goal : undefined

  return (
    <>
      <PageHeader title={exercise.name} back />
      <Page className="space-y-5">
        <ExerciseInfo exercise={exercise} />
        {exercise.kind === 'weight_reps' && <GoalCard exercise={exercise} workouts={workouts} unit={unit} goal={goal} />}
        <Suspense fallback={<Skeleton className="h-80 w-full" rounded="xl" />}>
          <ExerciseCharts exercise={exercise} unit={unit} points={trend} goal={goal} />
        </Suspense>
        <RecordsCard records={records} workouts={workouts} unit={unit} kind={exercise.kind} />
        <SessionList exercise={exercise} workouts={workouts} unit={unit} />
        <ExerciseSettingsCard exercise={exercise} />
      </Page>
    </>
  )
}
