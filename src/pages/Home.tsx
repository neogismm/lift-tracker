import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, Card, Page, PageHeader } from '../components/ui'
import { store, useActiveWorkout, useRoutines, useSettings, useWorkouts } from '../data/hooks'
import { nextRoutineDay } from '../domain/rotation'
import type { Routine, RoutineDay, Workout } from '../domain/types'
import { ActiveWorkoutCard } from '../features/today/ActiveWorkoutCard'
import { DayPickerSheet } from '../features/today/DayPickerSheet'
import { DiscardSheet } from '../features/today/DiscardSheet'
import { RecentWorkouts } from '../features/today/RecentWorkouts'
import { RoutineCard } from '../features/today/RoutineCard'
import { beginWorkout, emptyWorkout, workoutFromRoutineDay } from '../features/today/startWorkout'
import { greeting, pickRoutine } from '../features/today/summary'
import { useNow } from '../features/today/useNow'
import { WeekSummary } from '../features/today/WeekSummary'
import { paths } from '../paths'

/** A workout the user asked to start; built at confirm time so `startedAt` is accurate. */
interface StartRequest {
  label: string
  build: (now: number) => Workout
}

export default function Home() {
  const navigate = useNavigate()
  const settings = useSettings()
  const routines = useRoutines()
  const workouts = useWorkouts()
  const active = useActiveWorkout()
  const now = useNow(60_000)

  const liveRoutines = useMemo(() => routines.filter((r) => !r.archived), [routines])
  const routine = useMemo(() => pickRoutine(settings, routines, workouts), [settings, routines, workouts])
  const nextDay = useMemo(() => routine && nextRoutineDay(routine, workouts), [routine, workouts])
  // Featured routine first in the day picker.
  const pickerRoutines = useMemo(
    () => (routine ? [routine, ...liveRoutines.filter((r) => r.id !== routine.id)] : liveRoutines),
    [routine, liveRoutines],
  )

  const [pickingDay, setPickingDay] = useState(false)
  /** Set while the resume/discard dialog is open; `request` is undefined for a plain discard. */
  const [conflict, setConflict] = useState<{ request?: StartRequest } | null>(null)

  function requestStart(request: StartRequest) {
    setPickingDay(false)
    if (active) return setConflict({ request })
    beginWorkout(store, request.build(Date.now()), navigate)
  }

  const startDay = (r: Routine, day: RoutineDay) =>
    requestStart({ label: day.name || 'workout', build: (t) => workoutFromRoutineDay(r, day, t) })
  const startEmpty = () => requestStart({ label: 'an empty workout', build: emptyWorkout })

  const dateLabel = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(now)

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-baseline gap-2">
            Today
            <span className="truncate text-sm font-normal text-muted">
              {greeting(now)} · {dateLabel}
            </span>
          </span>
        }
      />
      <Page className="flex flex-col gap-4">
        {active && <ActiveWorkoutCard workout={active} onDiscard={() => setConflict({})} />}

        {routine ? (
          <>
            <RoutineCard
              routine={routine}
              day={nextDay}
              workouts={workouts}
              now={now}
              blocked={!!active}
              onStart={(day) => startDay(routine, day)}
              onPickDay={() => setPickingDay(true)}
            />
            <Button variant="secondary" size="lg" onClick={startEmpty}>
              Start empty workout
            </Button>
          </>
        ) : (
          <Card className="flex flex-col items-center gap-3 px-6 py-8 text-center">
            <div className="text-lg font-semibold">Set up your first routine</div>
            <p className="text-sm text-muted">
              A routine is a few days you rotate through — like Push, Pull, Legs. Today will always show the next one, ready to start in one tap.
            </p>
            <div className="mt-2 flex w-full max-w-xs flex-col gap-2">
              <Button variant="primary" size="lg" onClick={() => navigate(paths.routine('new'))}>
                Create a routine
              </Button>
              <Button variant="secondary" size="lg" onClick={startEmpty}>
                Start empty workout
              </Button>
            </div>
          </Card>
        )}

        <WeekSummary workouts={workouts} now={now} />
        <RecentWorkouts workouts={workouts} now={now} />
      </Page>

      <DayPickerSheet
        open={pickingDay}
        routines={pickerRoutines}
        workouts={workouts}
        now={now}
        onSelect={startDay}
        onClose={() => setPickingDay(false)}
      />

      {active && (
        <DiscardSheet
          key={active.id}
          open={conflict != null}
          active={active}
          startLabel={conflict?.request?.label}
          onResume={() => {
            setConflict(null)
            navigate(paths.workout(active.id))
          }}
          onConfirm={() => {
            const request = conflict?.request
            setConflict(null)
            if (request) beginWorkout(store, request.build(Date.now()), navigate, active.id)
            else store.deleteWorkout(active.id)
          }}
          onClose={() => setConflict(null)}
        />
      )}
    </>
  )
}
