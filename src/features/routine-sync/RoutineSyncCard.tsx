import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Button, Card } from '../../components/ui'
import { store, useExercises, useRoutines, useSettings } from '../../data/hooks'
import type { Workout } from '../../domain/types'
import { paths } from '../../paths'
import { needsActiveRoutine } from '../routines/routineModel'
import {
  applyRoutineChanges,
  describeChange,
  diffRoutineDay,
  doneWorkingSetCount,
  findSyncTarget,
  isShrinkChange,
  linkToRoutine,
  offeredChanges,
  routineFromWorkout,
} from './sync'

/**
 * Shown on the workout summary: offer to bring the routine day in line with what was actually
 * done, or turn an ad-hoc workout into a new routine. Reads through hooks, writes once on click.
 */
export function RoutineSyncCard({
  workout,
  onUpdateWorkout,
}: {
  workout: Workout
  /** Changes the saved workout (it links to the routine made from it). */
  onUpdateWorkout: (fn: (w: Workout) => Workout) => void
}) {
  const routines = useRoutines()
  const settings = useSettings()
  const { byId } = useExercises()
  const [saved, setSaved] = useState<{ routineId: string; message: string } | null>(null)

  const target = useMemo(() => findSyncTarget(workout, routines), [workout, routines])
  const changes = useMemo(() => (target ? offeredChanges(diffRoutineDay(workout, target.day)) : []), [workout, target])
  // Dropping exercises or sets starts unticked: one tap must not strip a routine after a short session.
  const [deselected, setDeselected] = useState<ReadonlySet<string>>(() => new Set(changes.filter(isShrinkChange).map((c) => c.id)))
  const nameOf = (exerciseId: string) => byId.get(exerciseId)?.name ?? 'Unknown exercise'
  const selected = new Set(changes.filter((c) => !deselected.has(c.id)).map((c) => c.id))

  function toggle(changeId: string, checked: boolean) {
    setDeselected((prev) => {
      const next = new Set(prev)
      if (checked) next.delete(changeId)
      else next.add(changeId)
      return next
    })
  }

  function updateRoutine() {
    if (!target) return
    // Re-read the routine from the store: the summary can sit open while another tab edits it.
    const routine = routines.find((r) => r.id === target.routine.id)
    const day = routine?.days.find((d) => d.id === target.day.id)
    if (!routine || !day) return
    const updated = applyRoutineChanges({
      workout,
      routine,
      day,
      changes,
      selected,
      settings,
      kindOf: (exerciseId) => byId.get(exerciseId)?.kind,
    })
    setSaved({ routineId: routine.id, message: 'Routine updated' })
    store.saveRoutine(updated)
  }

  function saveAsRoutine() {
    const routine = routineFromWorkout({
      workout,
      settings,
      kindOf: (exerciseId) => byId.get(exerciseId)?.kind,
    })
    if (!routine) return
    setSaved({ routineId: routine.id, message: 'Routine saved' })
    store.saveRoutine(routine)
    onUpdateWorkout((w) => linkToRoutine(w, routine, routines))
  }

  if (saved) {
    return (
      <Card className="animate-rise ring-1 ring-accent/30">
        <div role="status" className="font-semibold">
          {saved.message}
        </div>
        <p className="mt-1 text-sm text-muted">
          {saved.message === 'Routine updated'
            ? 'The next time you start it, it will match this workout.'
            : 'Find it under Routines whenever you want to repeat it.'}
        </p>
        <Link to={paths.routine(saved.routineId)} className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-accent underline">
          View routine
        </Link>
      </Card>
    )
  }

  if (target) {
    if (changes.length === 0) return null
    const dayName = target.day.name.trim() || 'day'
    return (
      <Card className="animate-rise flex flex-col gap-3">
        <div>
          <div className="font-semibold">Update {dayName}?</div>
          <p className="mt-1 text-sm text-muted">This workout differed from the routine. Choose what to keep.</p>
        </div>
        <ul className="flex flex-col gap-1">
          {changes.map((change) => (
            <li key={change.id}>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5">
                <input
                  type="checkbox"
                  className="mt-0.5 h-5 w-5 shrink-0 accent-accent"
                  checked={!deselected.has(change.id)}
                  onChange={(e) => toggle(change.id, e.target.checked)}
                />
                <span className="text-sm leading-5">{describeChange(change, nameOf)}</span>
              </label>
            </li>
          ))}
        </ul>
        <Button variant="secondary" className="w-full" disabled={selected.size === 0} onClick={updateRoutine}>
          Update routine
        </Button>
      </Card>
    )
  }

  // Ad-hoc workout: offer to keep it as a repeatable routine (without touching the active one).
  if (!workout.exercises.some((e) => doneWorkingSetCount(e) > 0)) return null
  return (
    <Card className="animate-rise flex flex-col gap-3">
      <div>
        <div className="font-semibold">Save as routine</div>
        <p className="mt-1 text-sm text-muted">
          Turn this workout into a routine you can repeat.{!needsActiveRoutine(settings, routines) && ' Your active routine stays the same.'}
        </p>
      </div>
      <Button variant="secondary" className="w-full" onClick={saveAsRoutine}>
        Save as routine
      </Button>
    </Card>
  )
}
