import { useMemo, useState } from 'react'
import { Button, Card } from '../../components/ui'
import { store, useData } from '../../data/hooks'
import { exerciseTrend } from '../../domain/analytics'
import type { Exercise, ExerciseGoal, ExerciseMeta, Unit, Workout } from '../../domain/types'
import { formatWeight } from '../../domain/units'
import { formatDate, formatMonth } from '../history/format'
import { goalStatus, projectGoalDate, type GoalProjection, type TrendSample } from './goal'
import { GoalSheet } from './GoalSheet'

/** Progress card for a weight_reps strength goal. Also hosts the set/edit sheet. */
export function GoalCard({
  exercise,
  workouts,
  unit,
  goal,
}: {
  exercise: Exercise
  workouts: Workout[]
  unit: Unit
  goal?: ExerciseGoal
}) {
  const [sheetOpen, setSheetOpen] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  // Stable "now" so the projection text doesn't shift on every render.
  const [now] = useState(() => Date.now())
  const meta = useData().exerciseMeta[exercise.id]

  const status = useMemo(() => (goal ? goalStatus(workouts, exercise.id, goal) : undefined), [workouts, exercise.id, goal])
  const samples = useMemo<TrendSample[]>(
    () => exerciseTrend(workouts, exercise).flatMap((p) => (p.e1rmKg == null ? [] : [{ date: p.date, e1rmKg: p.e1rmKg }])),
    [workouts, exercise],
  )
  const projection = useMemo(
    () => (goal && status ? projectGoalDate(samples, status.targetE1rmKg, now) : undefined),
    [goal, status, samples, now],
  )

  const clear = () => {
    const next: ExerciseMeta = { ...(meta ?? {}), exerciseId: exercise.id, updatedAt: Date.now() }
    delete next.goal
    store.saveExerciseMeta(next)
    setConfirmClear(false)
  }

  return (
    <>
      <Card className="space-y-3">
        <div className="flex min-h-10 items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold">
            <GoalIcon />
            Strength goal
          </h2>
          {goal && !confirmClear && (
            <div className="flex items-center gap-0.5">
              <Button variant="ghost" onClick={() => setSheetOpen(true)}>
                Edit
              </Button>
              <Button variant="ghost" className="text-muted" onClick={() => setConfirmClear(true)}>
                Clear
              </Button>
            </div>
          )}
        </div>

        {!goal ? (
          <>
            <p className="text-sm text-muted">
              Pick a target weight and reps. Progress compares the goal’s estimated 1RM with your best recent session and projects when you’ll
              get there.
            </p>
            <Button variant="primary" onClick={() => setSheetOpen(true)}>
              Set a goal
            </Button>
          </>
        ) : confirmClear ? (
          <div className="space-y-3">
            <p className="text-sm">Clear this goal? Your workout history is not affected.</p>
            <div className="flex gap-2">
              <Button variant="danger" className="flex-1" onClick={clear}>
                Clear goal
              </Button>
              <Button className="flex-1" onClick={() => setConfirmClear(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <>
            {status?.achieved && (
              <div className="animate-pop flex items-center gap-2.5 rounded-lg border border-success/30 bg-success/10 px-3 py-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-success/15 text-success">
                  <CheckIcon />
                </span>
                <div className="min-w-0 text-sm">
                  <div className="font-semibold text-success">Goal achieved</div>
                  <div className="text-xs text-muted">
                    {formatWeight(goal.weightKg, unit)} × {goal.reps}
                    {status.achievedAt != null && ` · first hit ${formatDate(status.achievedAt)}`}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <div className="text-xs text-muted">Target</div>
                <div className="truncate text-base font-semibold tabular-nums">
                  {formatWeight(goal.weightKg, unit)} × {goal.reps}
                </div>
                <div className="truncate text-xs tabular-nums text-muted">
                  e1RM {formatWeight(status?.targetE1rmKg ?? goal.weightKg, unit)}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-muted">Best recent</div>
                {status?.best ? (
                  <>
                    <div className="truncate text-base font-semibold tabular-nums">
                      {formatWeight(status.best.weightKg, unit)} × {status.best.reps}
                    </div>
                    <div className="truncate text-xs tabular-nums text-muted">e1RM {formatWeight(status.best.e1rmKg, unit)}</div>
                  </>
                ) : (
                  <div className="text-sm text-muted">No recent sessions</div>
                )}
              </div>
            </div>

            {exercise.perHand && <p className="text-xs text-muted">Weights are per hand.</p>}

            {status && (
              <div>
                <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
                  <span className="text-muted">Progress</span>
                  <span className="font-medium tabular-nums">{status.achieved ? 100 : status.progress}%</span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Goal progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={status.achieved ? 100 : status.progress}
                  className="h-2 overflow-hidden rounded-full bg-surface-2"
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-500 ease-out ${status.achieved ? 'bg-success' : 'bg-accent'}`}
                    style={{ width: `${status.achieved ? 100 : status.progress}%` }}
                  />
                </div>
              </div>
            )}

            {status && !status.achieved && projection && (
              <p className="text-sm text-muted">{projectionLabel(projection, now)}</p>
            )}

            {status?.achieved && (
              <Button variant="primary" className="w-full" onClick={() => setSheetOpen(true)}>
                Set a new goal
              </Button>
            )}
          </>
        )}
      </Card>

      <GoalSheet open={sheetOpen} onClose={() => setSheetOpen(false)} exercise={exercise} unit={unit} goal={goal} />
    </>
  )
}

function projectionLabel(projection: GoalProjection, now: number): string {
  switch (projection.kind) {
    case 'projected':
      return projection.date <= now ? 'Within reach at this pace.' : `Projected ${formatMonth(projection.date)} at this pace.`
    case 'not-trending':
      return 'Not trending up yet.'
    case 'too-far':
      return 'More than 2 years at this pace.'
    case 'insufficient':
      return 'Log a few more sessions to see a projection.'
  }
}

function GoalIcon() {
  return (
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-accent">
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 6L9 17l-5-5" />
    </svg>
  )
}
