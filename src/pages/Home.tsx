import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { RestLeft } from '../components/ActiveWorkoutBar'
import { Button, Card, Page, PageHeader } from '../components/ui'
import { store, useActiveWorkout, useRoutines, useSettings, useWorkouts } from '../data/hooks'
import { nextRoutineDay } from '../domain/rotation'
import { changeWeeklyTarget } from '../domain/streak'
import type { Routine, RoutineDay, Workout } from '../domain/types'
import { BodyweightTodayRow } from '../features/bodyweight/BodyweightCard'
import { CoverageCard } from '../features/today/CoverageCard'
import { DayPickerSheet } from '../features/today/DayPickerSheet'
import { DiscardSheet } from '../features/today/DiscardSheet'
import { RecentWorkouts } from '../features/today/RecentWorkouts'
import { RoutineCard } from '../features/today/RoutineCard'
import { beginWorkout, emptyWorkout, workoutFromRoutineDay } from '../features/today/startWorkout'
import { doneSetCount, greeting, pickRoutine, weeklyTargetOf } from '../features/today/summary'
import { useNow } from '../features/today/useNow'
import { WeeklyCard } from '../features/today/WeeklyCard'
import { WeeklyTargetSheet } from '../features/today/WeeklyTargetSheet'
import { setRest } from '../features/workout/restStore'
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
  const weeklyTarget = weeklyTargetOf(settings)
  // No workouts yet (not even one in progress): the week's stats would all be zero.
  const firstRun = workouts.length === 0

  const [pickingDay, setPickingDay] = useState(false)
  const [targetOpen, setTargetOpen] = useState(false)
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
  const resumeActive = () => active && navigate(paths.workout(active.id))

  const dateLabel = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(now)

  const logged = active ? doneSetCount(active) : 0
  const alternatives = (
    <div className="mt-2 grid grid-cols-2 gap-2">
      {liveRoutines.some((r) => r.days.length > 0) ? (
        <Button size="sm" onClick={() => setPickingDay(true)} aria-label="Pick a different day">
          Other day
        </Button>
      ) : (
        <Button size="sm" className="px-1" onClick={() => navigate(paths.routine(routine?.id ?? 'new'))}>
          {routine ? 'Edit routine' : 'Create a routine'}
        </Button>
      )}
      <Button size="sm" onClick={startEmpty}>Empty workout</Button>
    </div>
  )

  return (
    <>
      <PageHeader
        pageTitle="Today"
        title={
          <span className="flex items-baseline gap-2">
            Today
            <span className="truncate text-sm font-normal text-muted">
              {greeting(now)} · {dateLabel}
            </span>
          </span>
        }
        actions={
          <Link to={paths.settings()} aria-label="Settings" className="-mr-2.5 flex h-11 w-11 items-center justify-center rounded-lg text-muted active:bg-surface-2">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
            </svg>
          </Link>
        }
      />
      <Page className="flex flex-col gap-4">
        {/* What to train now comes first; the week's stats follow. */}
        {active ? (
          <Card>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm font-medium">
                <span className="size-2 rounded-full bg-accent" />
                In progress
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="-my-2 -mr-3 text-muted active:text-danger"
                aria-label={`Discard in-progress workout ${active.name}`}
                onClick={() => setConflict({})}
              >
                Discard
              </Button>
            </div>
            <p className="mt-1 flex justify-between gap-2 text-sm text-muted tabular-nums">
              <span>{logged} {logged === 1 ? 'set' : 'sets'} logged · started at {new Date(active.startedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</span>
              <RestLeft workoutId={active.id} />
            </p>
            <Button variant="primary" size="lg" className="mt-4 w-full" onClick={resumeActive}>
              <span className="truncate">Resume {active.name}</span>
            </Button>
          </Card>
        ) : routine ? (
          <RoutineCard
            routine={routine}
            day={nextDay}
            workouts={workouts}
            now={now}
            onStart={(day) => startDay(routine, day)}
          >
            {nextDay ? alternatives : (
              <Button variant="primary" size="lg" onClick={startEmpty}>Start empty workout</Button>
            )}
          </RoutineCard>
        ) : (
          <Card>
            <h2 className="text-lg font-semibold">{firstRun ? 'Log your first workout' : 'Train what you need'}</h2>
            <p className="mt-1 text-sm text-muted">
              {firstRun ? 'Add exercises as you go.' : 'Pick muscles you haven’t trained this week.'}
            </p>
            <Button variant="primary" size="lg" className="mt-4 w-full" onClick={startEmpty}>
              Start workout
            </Button>
            <Button className="mt-2 w-full" onClick={() => navigate(paths.routine('new'))}>
              Create a routine
            </Button>
          </Card>
        )}

        {firstRun ? (
          <p className="px-4 text-sm text-muted">
            After your first workout, track your weekly streak and muscle coverage here.
          </p>
        ) : (
          <>
            <WeeklyCard
              workouts={workouts}
              now={now}
              target={weeklyTarget}
              pastTargets={settings.pastWeeklyTargets}
              onOpen={() => setTargetOpen(true)}
            />
            <CoverageCard />
          </>
        )}

        <BodyweightTodayRow now={now} />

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

      <WeeklyTargetSheet
        open={targetOpen}
        target={weeklyTarget}
        onSelect={(n) => {
          setTargetOpen(false)
          store.updateSettings(changeWeeklyTarget(settings, n, Date.now()))
        }}
        onClose={() => setTargetOpen(false)}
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
            else {
              setRest(active.id, null)
              store.deleteWorkout(active.id)
            }
          }}
          onClose={() => setConflict(null)}
        />
      )}
    </>
  )
}
