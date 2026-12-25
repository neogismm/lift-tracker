import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { CheckIcon, ChevronIcon } from '../../components/icons'
import { Button, Card, EmptyState, Page, PageHeader, Sheet } from '../../components/ui'
import { store, useData, useExercises } from '../../data/hooks'
import { newId } from '../../domain/ids'
import {
  draftRoutine,
  draftToRoutine,
  swapDraftExercise,
  type DraftExercise,
  type RoutineDraft,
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

/** The choices made on this screen, for coming Back to it. Belongs to one history entry. */
let kept: { entry: string; split?: SplitChoice; edited: RoutineDraft | null } | undefined

/** `/routines/suggested`: review the drafted routine, change it, then save it as a normal one. */
export function SuggestedRoutine() {
  const navigate = useNavigate()
  const { key: entry } = useLocation()
  const { workouts, settings, routines } = useData()
  const { byId } = useExercises()
  const [split, setSplit] = useState(kept?.entry === entry ? kept.split : undefined)
  /** The draft with the user's changes; until then it follows the data (more may still be syncing in). */
  const [edited, setEdited] = useState(kept?.entry === entry ? kept.edited : null)
  const [choosingSplit, setChoosingSplit] = useState(false)
  /** The tapped exercise and the draft it was tapped in, which may have been redrafted since. */
  const [picked, setPicked] = useState<{ draft: RoutineDraft; day: number; exercise: DraftExercise } | null>(null)
  const undo = useUndoNotice()
  const cards = useRef<HTMLDivElement>(null)
  /** The row to focus once it's there: a changed row is a new element, so the sheet can't give focus back. */
  const focusNext = useRef<{ day: number; row: number } | null>(null)

  useEffect(() => {
    kept = { entry, split, edited }
  }, [entry, split, edited])

  useEffect(() => {
    const at = focusNext.current
    if (!at) return
    focusNext.current = null
    const rows = cards.current?.querySelectorAll<HTMLElement>(`[data-day="${at.day}"] button`)
    const row = rows?.[Math.min(at.row, rows.length - 1)] ?? cards.current
    row?.focus({ preventScroll: true })
  }, [edited])

  const drafted = useMemo(
    () => draftRoutine({ workouts, exercisesById: byId, settings, split }),
    [workouts, byId, settings, split],
  )
  const ownDays = useMemo(() => {
    const own = draftRoutine({ workouts, exercisesById: byId, settings, split: 'own' })
    return own?.split === 'own' ? own.days.map((d) => d.name).join(', ') : ''
  }, [workouts, byId, settings])

  const draft = edited ?? drafted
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
  const { days } = draft

  /** Replaces the tapped exercise, or takes it out. */
  function change({ draft: from, day, exercise }: NonNullable<typeof picked>, next: DraftExercise[]) {
    const row = from.days[day].exercises.indexOf(exercise)
    focusNext.current = { day, row }
    setEdited(withRow(from, day, row, 1, next))
    setPicked(null)
    return row
  }

  function remove(target: NonNullable<typeof picked>) {
    const { day, exercise } = target
    const row = change(target, [])
    undo.show(`${exerciseName(byId, exercise.exerciseId)} removed`, () => {
      focusNext.current = { day, row }
      // Back into the draft as it is by then, so later changes stay.
      setEdited((now) => now && withRow(now, day, row, 0, [exercise]))
    })
  }

  function chooseSplit(next: SplitChoice) {
    setChoosingSplit(false)
    if (next === draft!.split) return
    undo.clear()
    setEdited(null)
    setSplit(next)
  }

  function use() {
    const routine = draftToRoutine(draft!, newId, Date.now())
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

        <div ref={cards} tabIndex={-1} className="flex flex-col gap-4 outline-none">
          {days.map((day, i) =>
            day.exercises.length === 0 ? null : (
              <Card key={`${draft.split}-${i}`} className="px-4 py-2">
                <div className="flex min-h-11 items-center justify-between gap-3">
                  <h2 className="min-w-0 truncate text-[0.9375rem] font-semibold">{day.name}</h2>
                  <span className="shrink-0 text-[0.8125rem] text-muted">
                    {day.exercises.length} {day.exercises.length === 1 ? 'exercise' : 'exercises'}
                  </span>
                </div>
                <ul data-day={i} className="divide-y divide-border/40 border-t border-border/40">
                  {day.exercises.map((e) => (
                    <li key={e.exerciseId}>
                      <button
                        type="button"
                        onClick={() => setPicked({ draft, day: i, exercise: e })}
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
        </div>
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
                {picked.draft.days[picked.day].name} · {draftPrescription(picked.exercise, byId.get(picked.exercise.exerciseId)?.kind)}
              </p>
              <p className="mt-2 text-sm">{draftReason(picked.exercise, picked.draft.workoutsUsed, byId)}</p>
            </div>
            {picked.exercise.alternatives.length > 0 && (
              <div>
                <h3 className="text-[0.8125rem] font-medium text-muted">Swap for</h3>
                <ul className="mt-1 divide-y divide-border/40">
                  {picked.exercise.alternatives.slice(0, 4).map((a) => (
                    <li key={a.exerciseId}>
                      <button
                        type="button"
                        onClick={() => change(picked, [swapDraftExercise(picked.exercise, a.exerciseId, byId)])}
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

/** The draft with `count` of a day's exercises, from `row` on, replaced by `next`. */
function withRow(draft: RoutineDraft, day: number, row: number, count: number, next: DraftExercise[]): RoutineDraft {
  return {
    ...draft,
    days: draft.days.map((d, i) => (i === day ? { ...d, exercises: [...d.exercises.slice(0, row), ...next, ...d.exercises.slice(row + count)] } : d)),
  }
}
