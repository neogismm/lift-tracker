import { useState, type FormEvent } from 'react'
import { Button, NumberInput, Sheet } from '../../components/ui'
import { store, useData } from '../../data/hooks'
import type { Exercise, ExerciseGoal, ExerciseMeta, Unit } from '../../domain/types'
import { displayWeight, formatWeight, unitToKg } from '../../domain/units'

/** Set/edit sheet for a weight_reps strength goal. */
export function GoalSheet({
  open,
  onClose,
  exercise,
  unit,
  goal,
}: {
  open: boolean
  onClose: () => void
  exercise: Exercise
  unit: Unit
  goal?: ExerciseGoal
}) {
  return (
    <Sheet open={open} onClose={onClose} title={goal ? 'Edit goal' : 'Set a goal'}>
      {/* Remount the form on every open so the drafts start from the stored goal. */}
      {open && <GoalForm exercise={exercise} unit={unit} goal={goal} onDone={onClose} />}
    </Sheet>
  )
}

function GoalForm({
  exercise,
  unit,
  goal,
  onDone,
}: {
  exercise: Exercise
  unit: Unit
  goal?: ExerciseGoal
  onDone: () => void
}) {
  const existing = useData().exerciseMeta[exercise.id]
  const [weight, setWeight] = useState<number | undefined>(goal ? displayWeight(goal.weightKg, unit) : undefined)
  const [reps, setReps] = useState<number | undefined>(goal?.reps ?? 1)

  const weightOk = weight != null && Number.isFinite(weight) && weight > 0
  const repsOk = reps != null && Number.isInteger(reps) && reps >= 1
  const valid = weightOk && repsOk

  const save = (e?: FormEvent) => {
    e?.preventDefault()
    if (!valid) return
    const next: ExerciseMeta = {
      ...(existing ?? {}),
      exerciseId: exercise.id,
      goal: {
        weightKg: unitToKg(weight!, unit),
        reps: reps!,
        createdAt: goal?.createdAt ?? Date.now(),
      },
      updatedAt: Date.now(),
    }
    store.saveExerciseMeta(next)
    onDone()
  }

  return (
    <form className="space-y-5 p-4" onSubmit={save}>
      <div>
        <label htmlFor="goal-weight" className="mb-1.5 block text-sm font-medium">
          Target weight
        </label>
        <div className="relative w-44">
          <NumberInput
            id="goal-weight"
            autoFocus
            enterKeyHint="next"
            value={weight}
            onValueChange={setWeight}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              // Don't submit before reps is entered: move on instead.
              e.preventDefault()
              e.currentTarget.form?.querySelector<HTMLInputElement>('#goal-reps')?.focus()
            }}
            placeholder="100"
            className="pr-12"
            aria-describedby={exercise.perHand ? 'goal-weight-hint' : undefined}
          />
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">{unit}</span>
        </div>
        {exercise.perHand && (
          <p id="goal-weight-hint" className="mt-1.5 text-xs text-muted">
            Logged per hand, the same as your sets.
          </p>
        )}
      </div>

      <div>
        <label htmlFor="goal-reps" className="mb-1.5 block text-sm font-medium">
          Reps
        </label>
        <NumberInput id="goal-reps" enterKeyHint="go" value={reps} onValueChange={setReps} placeholder="1" className="w-44" />
        <p className="mt-1.5 text-xs text-muted">
          {repsOk ? (
            <>
              Goal:{' '}
              <span className="tabular-nums text-text">
                {weightOk ? `${formatWeight(unitToKg(weight!, unit), unit)} × ${reps}` : '—'}
              </span>
              . A working set must hit the weight for at least {reps} rep{reps === 1 ? '' : 's'}.
            </>
          ) : (
            'Use a whole number of reps.'
          )}
        </p>
      </div>

      <p className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">
        Progress compares the goal’s estimated 1RM with your best recent session and projects when you’ll get there.
      </p>

      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!valid}>
        Save goal
      </Button>
    </form>
  )
}
