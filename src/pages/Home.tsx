import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, Card, Page, PageHeader } from '../components/ui'
import { store, useActiveWorkout, useRoutines, useSettings, useWorkouts } from '../data/hooks'
import { nextRoutineDay } from '../domain/rotation'
import type { Routine, RoutineDay, Workout } from '../domain/types'
import { BodyweightTodayRow } from '../features/bodyweight/BodyweightCard'
import { CoverageCard } from '../features/today/CoverageCard'
import { DayPickerSheet } from '../features/today/DayPickerSheet'
import { DiscardSheet } from '../features/today/DiscardSheet'
import { RecentWorkouts } from '../features/today/RecentWorkouts'
import { RoutineCard } from '../features/today/RoutineCard'
import { beginWorkout, emptyWorkout, workoutFromRoutineDay } from '../features/today/startWorkout'
import { greeting, pickRoutine, weeklyTargetOf } from '../features/today/summary'
import { useNow } from '../features/today/useNow'
import { WeeklyCard } from '../features/today/WeeklyCard'
import { WeeklyTargetSheet } from '../features/today/WeeklyTargetSheet'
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
        actions={
          <Link to={paths.settings()} aria-label="Settings" className="-mr-2 flex h-10 w-10 items-center justify-center rounded-lg text-muted active:bg-surface-2">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
            </svg>
          </Link>
        }
      />
      <Page className="flex flex-col gap-4">
        <WeeklyCard workouts={workouts} now={now} target={weeklyTarget} onOpen={() => setTargetOpen(true)} />

        <CoverageCard />

        {routine ? (
          <RoutineCard
            routine={routine}
            day={nextDay}
            workouts={workouts}
            now={now}
            active={active}
            onStart={(day) => startDay(routine, day)}
            onPickDay={() => setPickingDay(true)}
            onResume={resumeActive}
            onDiscard={() => setConflict({})}
          />
        ) : (
          <Card className="flex flex-col items-center gap-3 px-6 py-8 text-center">
            <div className="text-lg font-semibold">Train what you need</div>
            <p className="text-sm text-muted">
              Start a workout and pick from the muscles you haven’t hit this week. Prefer a fixed split? Set up a routine instead.
            </p>
            {active && (
              <div className="mt-2 flex w-full max-w-xs flex-col gap-2">
                <Button variant="primary" size="lg" className="w-full" onClick={resumeActive}>
                  <span className="truncate">Resume {active.name}</span>
                </Button>
                <button
                  type="button"
                  onClick={() => setConflict({})}
                  className="min-h-10 rounded-lg text-sm text-muted transition-colors active:bg-surface-2 active:text-danger"
                >
                  Discard workout
                </button>
              </div>
            )}
            <div className={`${active ? '' : 'mt-2'} flex w-full max-w-xs flex-col gap-2`}>
              <Button variant={active ? 'secondary' : 'primary'} size="lg" onClick={startEmpty}>
                Start workout
              </Button>
              <button
                type="button"
                onClick={() => navigate(paths.routine('new'))}
                className="min-h-11 w-full rounded-lg text-sm text-muted transition-colors active:text-text"
              >
                Create a routine
              </button>
            </div>
          </Card>
        )}

        {routine && (
          <button
            type="button"
            onClick={startEmpty}
            className="-mt-1 min-h-11 self-center px-4 text-sm text-muted transition-colors active:text-text"
          >
            Start empty workout
          </button>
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
          store.updateSettings({ weeklyTarget: n })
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
            else store.deleteWorkout(active.id)
          }}
          onClose={() => setConflict(null)}
        />
      )}
    </>
  )
}
