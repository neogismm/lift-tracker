import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { CheckIcon, ChevronIcon } from '../../components/icons'
import { Button, Card, EmptyState, Page, PageHeader, Sheet } from '../../components/ui'
import { store, useData, useExercises } from '../../data/hooks'
import { newId } from '../../domain/ids'
import {
  draftRoutine,
  draftToRoutine,
  swapDraftExercise,
  type DraftDay,
  type DraftExercise,
  type SplitChoice,
} from '../../domain/routineDraft'
import { paths } from '../../paths'
import { exerciseName } from '../today/exerciseName'
import { UndoToast } from '../workout/UndoToast'
import { useUndoNotice } from '../workout/useUndoNotice'
import { Badge } from './bits'
import { DraftCoverage } from './DraftCoverage'
import { draftPrescription, draftReason, draftSource, SPLIT_LABEL } from './draftText'
import { exerciseCount, needsActiveRoutine } from './routineModel'

const SPLIT_HINT: Record<Exclude<SplitChoice, 'own'>, string> = {
  'full-body': 'Everything each time. Suits 2 or 3 days a week.',
  'upper-lower': 'Upper days and leg days. Suits about 4 days a week.',
  'push-pull-legs': 'Three days in rotation. Suits 5 or 6 days a week.',
}

/** `/routines/suggested`: review the drafted routine, change it, then save it as a normal one. */
export function SuggestedRoutine() {
  const navigate = useNavigate()
  const { workouts, settings, routines } = useData()
  const { byId } = useExercises()
  const [split, setSplit] = useState<SplitChoice>()
  /** The user's changes; until then the draft follows the data (more may still be syncing in). */
  const [edited, setEdited] = useState<DraftDay[] | null>(null)
  const [choosingSplit, setChoosingSplit] = useState(false)
  const [picked, setPicked] = useState<{ day: number; exercise: DraftExercise } | null>(null)
  const undo = useUndoNotice()

  const draft = useMemo(
    () => draftRoutine({ workouts, exercisesById: byId, settings, split }),
    [workouts, byId, settings, split],
  )
  const ownDays = useMemo(() => {
    const own = draftRoutine({ workouts, exercisesById: byId, settings, split: 'own' })
    return own?.split === 'own' ? own.days.map((d) => d.name).join(', ') : ''
  }, [workouts, byId, settings])

  if (!draft) {
    return (
      <>
        <PageHeader title="Suggested routine" back />
        <Page>
          <EmptyState title="Not enough workouts yet">Log a few more, and the app drafts a routine from the exercises you do.</EmptyState>
        </Page>
      </>
    )
  }

  const days = edited ?? draft.days

  function change(day: number, exercise: DraftExercise, next: DraftExercise | null) {
    setEdited(
      days.map((d, i) =>
        i === day ? { ...d, exercises: d.exercises.flatMap((e) => (e === exercise ? (next ? [next] : []) : [e])) } : d,
      ),
    )
  }

  function remove({ day, exercise }: { day: number; exercise: DraftExercise }) {
    const before = edited
    change(day, exercise, null)
    setPicked(null)
    undo.show(`${exerciseName(byId, exercise.exerciseId)} removed`, () => setEdited(before))
  }

  function chooseSplit(next: SplitChoice) {
    setChoosingSplit(false)
    if (next === draft!.split) return
    undo.clear()
    setEdited(null)
    setSplit(next)
  }

  function use() {
    const routine = draftToRoutine({ split: draft!.split, days }, newId, Date.now())
    store.saveRoutine(routine)
    // An active routine without exercises (an untouched template) is nothing to train with.
    const active = routines.find((r) => r.id === settings.activeRoutineId)
    if (needsActiveRoutine(settings, routines) || (active && exerciseCount(active) === 0)) {
      store.updateSettings({ activeRoutineId: routine.id })
    }
    navigate(paths.routine(routine.id), { replace: true })
  }

  return (
    <>
      <PageHeader title="Suggested routine" back />
      <Page className="flex flex-col gap-4">
        <button
          type="button"
          onClick={() => setChoosingSplit(true)}
          className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-border/60 bg-surface px-4 py-2 text-left transition-colors active:bg-surface-2"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-muted">Split</span>
            <span className="block font-semibold">{SPLIT_LABEL[draft.split]}</span>
          </span>
          <span className="shrink-0 text-sm font-semibold text-accent">Change</span>
        </button>

        <DraftCoverage days={days} byId={byId} />

        {days.map((day, i) =>
          day.exercises.length === 0 ? null : (
            <Card key={`${draft.split}-${i}`} className="px-4 py-2">
              <div className="flex min-h-11 items-center justify-between gap-3">
                <h2 className="min-w-0 truncate text-[0.9375rem] font-semibold">{day.name}</h2>
                <span className="shrink-0 text-[0.8125rem] text-muted">
                  {day.exercises.length} {day.exercises.length === 1 ? 'exercise' : 'exercises'}
                </span>
              </div>
              <ul className="divide-y divide-border/40 border-t border-border/40">
                {day.exercises.map((e) => (
                  <li key={e.exerciseId}>
                    <button
                      type="button"
                      onClick={() => setPicked({ day: i, exercise: e })}
                      className="-mx-2 flex min-h-13 w-[calc(100%+1rem)] items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors active:bg-surface-2"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-sm leading-snug">{exerciseName(byId, e.exerciseId)}</span>
                        <span className="mt-0.5 block text-xs text-muted tabular-nums">
                          {draftPrescription(e, byId.get(e.exerciseId)?.kind)} · {draftSource(e)}
                        </span>
                      </span>
                      {e.isNew && <Badge>New</Badge>}
                      <ChevronIcon className="shrink-0 text-muted" />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          ),
        )}
      </Page>

      <div className="above-tab-bar glass sticky z-10 border-t border-border/60">
        <div className="mx-auto max-w-2xl px-4 py-3">
          <Button variant="primary" size="lg" className="w-full" disabled={days.every((d) => d.exercises.length === 0)} onClick={use}>
            Use this routine
          </Button>
        </div>
      </div>

      <Sheet open={choosingSplit} onClose={() => setChoosingSplit(false)} title="Split">
        <ul className="py-1">
          {draft.splits.map((s) => (
            <li key={s}>
              <button
                type="button"
                aria-current={s === draft.split}
                onClick={() => chooseSplit(s)}
                className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left active:bg-surface-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{SPLIT_LABEL[s]}</span>
                  <span className="block text-[0.8125rem] text-muted">{s === 'own' ? ownDays : SPLIT_HINT[s]}</span>
                </span>
                {s === draft.split && <CheckIcon className="h-4 w-4 shrink-0 text-accent" />}
              </button>
            </li>
          ))}
        </ul>
        {edited && <p className="px-4 pb-4 text-xs text-muted">Changing the split starts the draft over.</p>}
      </Sheet>

      <Sheet open={picked != null} onClose={() => setPicked(null)} title={picked && exerciseName(byId, picked.exercise.exerciseId)}>
        {picked && (
          <div className="flex flex-col gap-4 p-4">
            <div>
              <p className="text-[0.8125rem] text-muted">
                {days[picked.day]?.name} · {draftPrescription(picked.exercise, byId.get(picked.exercise.exerciseId)?.kind)}
              </p>
              <p className="mt-2 text-sm">{draftReason(picked.exercise, draft.workoutsUsed, byId)}</p>
            </div>
            {picked.exercise.alternatives.length > 0 && (
              <div>
                <h3 className="text-[0.8125rem] font-medium text-muted">Swap for</h3>
                <ul className="mt-1 divide-y divide-border/40">
                  {picked.exercise.alternatives.slice(0, 4).map((a) => (
                    <li key={a.exerciseId}>
                      <button
                        type="button"
                        onClick={() => {
                          change(picked.day, picked.exercise, swapDraftExercise(picked.exercise, a.exerciseId, byId))
                          setPicked(null)
                        }}
                        className="flex min-h-12 w-full items-center gap-2 text-left text-sm active:text-accent"
                      >
                        <span className="min-w-0 flex-1">{exerciseName(byId, a.exerciseId)}</span>
                        <ChevronIcon className="shrink-0 text-muted" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Button variant="danger" size="lg" onClick={() => remove(picked)}>
              Remove from draft
            </Button>
          </div>
        )}
      </Sheet>
      <UndoToast notice={undo.notice} onDismiss={undo.dismiss} />
    </>
  )
}
