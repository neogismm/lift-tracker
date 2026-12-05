import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ExercisePicker } from '../../components/ExercisePicker'
import { Button, Card, EmptyState, Page, PageHeader, Sheet } from '../../components/ui'
import { store, useData, useExercises } from '../../data/hooks'
import { detectPRs, type PersonalRecord } from '../../domain/analytics'
import { getExerciseSessions } from '../../domain/history'
import { suggestNext, type SuggestInput, type Suggestion } from '../../domain/progression'
import type { Exercise, Workout } from '../../domain/types'
import { formatDuration, stepFor } from '../../domain/units'
import { paths } from '../../paths'
import { ChoiceDialog, NotesSheet, type DialogSpec } from './dialogs'
import { DotsIcon, ExerciseCard, MenuList, type EntryContext, type WorkoutApi } from './ExerciseCard'
import { ValueField } from './fields'
import {
  countDoneSets,
  countUntickedWithValues,
  effectiveTarget,
  finalizeWorkout,
  fromLocalInputValue,
  mapEntry,
  moveEntry,
  newEntry,
  parseInteger,
  removeEntry,
  resolveRow,
  swapExercise,
  toLocalInputValue,
  withNotes,
  type SetValues,
} from './logic'
import { WorkoutSummary } from './Summary'
import { useWakeLock } from './useWakeLock'
import { useWorkoutDraft } from './useWorkoutDraft'

function fallbackExercise(id: string): Exercise {
  return { id, name: 'Deleted exercise', kind: 'weight_reps', equipment: 'other', primaryMuscles: [], secondaryMuscles: [], perHand: false, isCustom: true }
}

// The engines are other tickets' code; a bug there must never take the logger down.
function safeSuggest(input: SuggestInput): Suggestion | null {
  try {
    return suggestNext(input)
  } catch (err) {
    console.error('suggestNext failed', err)
    return null
  }
}

function safeDetectPRs(...args: Parameters<typeof detectPRs>): PersonalRecord[] {
  try {
    return detectPRs(...args)
  } catch (err) {
    console.error('detectPRs failed', err)
    return []
  }
}

type PickerState = { mode: 'add' } | { mode: 'swap'; entryId: string } | null

/** `/workout/:id` — live logger (no endedAt) and editor for finished workouts. */
export function WorkoutScreen({ id }: { id: string }) {
  const navigate = useNavigate()
  const { settings, workouts, exerciseMeta } = useData()
  const { byId } = useExercises()
  const draft = useWorkoutDraft(id)
  const stored = workouts.find((w) => w.id === id)
  const workout = draft.draft ?? stored
  const unit = settings.unit

  const [summary, setSummary] = useState<{ workout: Workout; prs: PersonalRecord[] } | null>(null)
  const [dialog, setDialog] = useState<DialogSpec | null>(null)
  const [picker, setPicker] = useState<PickerState>(null)
  const [notesFor, setNotesFor] = useState<string | null>(null) // 'workout' or an entry id
  const [menuOpen, setMenuOpen] = useState(false)

  // Cards present when the screen opened stay still; only exercises added later rise in.
  const [initialEntryIds] = useState(() => new Set(workout?.exercises.map((e) => e.id) ?? []))

  const live = workout != null && workout.endedAt == null
  useWakeLock(live && summary == null)

  const exerciseFor = useCallback((exerciseId: string) => byId.get(exerciseId) ?? fallbackExercise(exerciseId), [byId])
  const kindOf = useCallback((exerciseId: string) => exerciseFor(exerciseId).kind, [exerciseFor])

  const contexts = useMemo(() => {
    const map = new Map<string, EntryContext>()
    if (!workout) return map
    for (const entry of workout.exercises) {
      const exercise = exerciseFor(entry.exerciseId)
      // History strictly before this workout, so editing an old workout shows what came before it.
      const history = getExerciseSessions(workouts, entry.exerciseId, { excludeWorkoutId: workout.id, before: workout.startedAt })
      const meta = exerciseMeta[exercise.id]
      const step = stepFor(exercise, settings, meta)
      const target = effectiveTarget(entry, settings, exercise.kind)
      const suggestion = safeSuggest({ exercise, target, history, unit: settings.unit, step, now: workout.startedAt })
      map.set(entry.id, { exercise, session: history[0], suggestion, target, step, exerciseNote: meta?.notes })
    }
    return map
  }, [workout, workouts, exerciseFor, exerciseMeta, settings])

  const placeholderOf = useCallback(
    (w: Workout) => (entryId: string, setId: string): SetValues => {
      const entry = w.exercises.find((e) => e.id === entryId)
      const ctx = contexts.get(entryId)
      const index = entry?.sets.findIndex((s) => s.id === setId) ?? -1
      if (!entry || !ctx || index < 0) return {}
      return resolveRow(entry.sets, index, ctx.exercise.kind, ctx.session, ctx.suggestion).placeholder
    },
    [contexts],
  )

  const goBack = useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) navigate(-1)
    else navigate(paths.history(), { replace: true })
  }, [navigate])

  const discard = useCallback(() => {
    draft.cancel()
    store.deleteWorkout(id)
    navigate(paths.home(), { replace: true })
  }, [draft, id, navigate])

  const finish = () => {
    draft.flush()
    const current = draft.latest()
    if (!current) return
    const isLive = current.endedAt == null

    const complete = (logUnticked: boolean) => {
      const base = draft.latest()
      if (!base) return
      const now = Date.now()
      const cleaned = finalizeWorkout(base, { logUnticked, kindOf, placeholderOf: placeholderOf(base), now })
      if (countDoneSets(cleaned) === 0) {
        setDialog({
          title: 'Nothing logged',
          body: 'No sets are ticked. Discard this workout?',
          actions: [{ label: isLive ? 'Discard workout' : 'Delete workout', variant: 'danger', onClick: discard }],
        })
        return
      }
      const final: Workout = isLive ? { ...cleaned, endedAt: Math.max(now, cleaned.startedAt) } : cleaned
      draft.update(() => final, { immediate: true })
      if (isLive) {
        const all = workouts.map((w) => (w.id === final.id ? final : w))
        setSummary({ workout: final, prs: safeDetectPRs(final, all, byId) })
      } else {
        goBack()
      }
    }

    const pending = countUntickedWithValues(current, kindOf)
    if (pending > 0) {
      setDialog({
        title: pending === 1 ? '1 set isn’t ticked' : `${pending} sets aren’t ticked`,
        body: 'They have values but weren’t marked done. Log them, or discard them?',
        actions: [
          { label: 'Log them', variant: 'primary', onClick: () => complete(true) },
          { label: 'Discard them', onClick: () => complete(false) },
        ],
      })
    } else {
      complete(false)
    }
  }

  const api: WorkoutApi = useMemo(
    () => ({ update: draft.update, flush: draft.flush, latest: draft.latest, confirm: setDialog }),
    [draft.update, draft.flush, draft.latest],
  )

  if (summary) {
    return (
      <WorkoutSummary
        workout={summary.workout}
        prs={summary.prs}
        unit={unit}
        exercisesById={byId}
        onDone={() => navigate(paths.home(), { replace: true })}
      />
    )
  }

  if (!workout) {
    return (
      <>
        <PageHeader title="Workout" />
        <Page>
          <EmptyState title="Workout not found">It may have been discarded or deleted.</EmptyState>
          <div className="flex justify-center">
            <Link to={paths.home()} className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-ink">
              Go home
            </Link>
          </div>
        </Page>
      </>
    )
  }

  const removeExercise = (entryId: string) => {
    const entry = workout.exercises.find((e) => e.id === entryId)
    const del = () => draft.update((w) => removeEntry(w, entryId), { immediate: true })
    if (entry?.sets.some((s) => s.done)) {
      setDialog({
        title: `Remove ${exerciseFor(entry.exerciseId).name}?`,
        body: 'Its logged sets will be deleted from this workout.',
        actions: [{ label: 'Remove exercise', variant: 'danger', onClick: del }],
      })
    } else del()
  }

  const notesEntry = notesFor && notesFor !== 'workout' ? workout.exercises.find((e) => e.id === notesFor) : undefined

  return (
    <>
      <header className="pt-safe sticky top-0 z-10 border-b border-border/60 bg-bg/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-1 px-2">
          <button
            type="button"
            aria-label="Back"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted active:bg-surface-2"
            onClick={() => (live ? navigate(paths.home()) : goBack())}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
          <div className="min-w-0 flex-1">
            <input
              aria-label="Workout name"
              className="h-7 w-full truncate rounded-md border border-transparent bg-transparent px-1 font-semibold text-text focus:border-border focus:bg-surface-2 focus:outline-none"
              value={workout.name}
              onChange={(e) => draft.update((w) => ({ ...w, name: e.target.value }))}
              onBlur={() => {
                if (!draft.latest()?.name.trim()) draft.update((w) => ({ ...w, name: 'Workout' }))
                draft.flush()
              }}
            />
            <div className="truncate px-1 text-xs text-muted tabular-nums">
              {live ? (
                <>
                  <Elapsed since={workout.startedAt} /> · started {new Date(workout.startedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                </>
              ) : (
                <>
                  {new Date(workout.startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} ·{' '}
                  {formatDuration(((workout.endedAt ?? workout.startedAt) - workout.startedAt) / 1000)}
                </>
              )}
            </div>
          </div>
          <Button variant="primary" size="md" className="shrink-0" onClick={finish}>
            {live ? 'Finish' : 'Save'}
          </Button>
          <button
            type="button"
            aria-label="Workout options"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted active:bg-surface-2"
            onClick={() => setMenuOpen(true)}
          >
            <DotsIcon />
          </button>
        </div>
      </header>

      <main className="pb-safe mx-auto flex max-w-2xl flex-col gap-3 px-3 pt-3 pb-8">
        {!live && <EditTimes workout={workout} update={draft.update} flush={draft.flush} />}

        {workout.notes && (
          <button
            type="button"
            className="rounded-xl border border-border/60 bg-surface px-4 py-3 text-left text-sm whitespace-pre-line text-muted"
            onClick={() => setNotesFor('workout')}
          >
            {workout.notes}
          </button>
        )}

        {workout.exercises.length === 0 && (
          <EmptyState title="No exercises yet">Add your first exercise to start logging.</EmptyState>
        )}

        {workout.exercises.map((entry, i) => {
          const ctx = contexts.get(entry.id)
          if (!ctx) return null
          return (
            <ExerciseCard
              key={entry.id}
              entry={entry}
              ctx={ctx}
              unit={unit}
              api={api}
              isFirst={i === 0}
              isLast={i === workout.exercises.length - 1}
              animateIn={!initialEntryIds.has(entry.id)}
              onSwap={() => setPicker({ mode: 'swap', entryId: entry.id })}
              onMove={(dir) => draft.update((w) => moveEntry(w, entry.id, dir), { immediate: true })}
              onRemove={() => removeExercise(entry.id)}
              onEditNotes={() => setNotesFor(entry.id)}
            />
          )
        })}

        <Button size="lg" className="w-full" onClick={() => setPicker({ mode: 'add' })}>
          + Add exercise
        </Button>
      </main>

      <ExercisePicker
        open={picker != null}
        title={picker?.mode === 'swap' ? 'Swap exercise' : 'Add exercise'}
        onClose={() => setPicker(null)}
        onSelect={(exerciseId) => {
          const to = exerciseFor(exerciseId)
          if (picker?.mode === 'swap') {
            const entryId = picker.entryId
            draft.update(
              (w) => mapEntry(w, entryId, (e) => swapExercise(e, kindOf(e.exerciseId), to)),
              { immediate: true },
            )
          } else {
            draft.update((w) => ({ ...w, exercises: [...w.exercises, newEntry(to, settings)] }), { immediate: true })
          }
        }}
      />

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title={workout.name || 'Workout'}>
        <MenuList
          onDone={() => setMenuOpen(false)}
          items={[
            { label: workout.notes ? 'Edit workout notes' : 'Add workout notes', onClick: () => setNotesFor('workout') },
            {
              label: live ? 'Discard workout' : 'Delete workout',
              danger: true,
              onClick: () =>
                setDialog({
                  title: live ? 'Discard this workout?' : 'Delete this workout?',
                  body: 'All its sets will be deleted. This can’t be undone.',
                  actions: [{ label: live ? 'Discard workout' : 'Delete workout', variant: 'danger', onClick: discard }],
                }),
            },
          ]}
        />
      </Sheet>

      <NotesSheet
        open={notesFor != null}
        title={notesFor === 'workout' ? 'Workout notes' : `${notesEntry ? exerciseFor(notesEntry.exerciseId).name : 'Exercise'} notes`}
        initial={notesFor === 'workout' ? workout.notes : notesEntry?.notes}
        onClose={() => setNotesFor(null)}
        onSave={(notes) => {
          const target = notesFor
          if (target === 'workout') draft.update((w) => withNotes(w, notes), { immediate: true })
          else if (target) draft.update((w) => mapEntry(w, target, (e) => withNotes(e, notes)), { immediate: true })
        }}
      />

      <ChoiceDialog spec={dialog} onClose={() => setDialog(null)} />
    </>
  )
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  return <span className="font-medium text-text">{formatDuration((now - since) / 1000)}</span>
}

/** Edit mode: change when the workout happened and how long it took. */
function EditTimes({
  workout,
  update,
  flush,
}: {
  workout: Workout
  update: WorkoutApi['update']
  flush: () => void
}) {
  const durationMin = Math.round(((workout.endedAt ?? workout.startedAt) - workout.startedAt) / 60_000)
  return (
    <Card className="flex gap-2 px-3 py-3">
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted">
        Started
        <input
          type="datetime-local"
          className="h-10 w-full min-w-0 rounded-lg border border-border bg-surface-2 px-2 text-text focus:border-accent focus:outline-none"
          value={toLocalInputValue(workout.startedAt)}
          onChange={(e) => {
            const ms = fromLocalInputValue(e.target.value)
            if (ms == null) return
            update((w) => ({ ...w, startedAt: ms, endedAt: ms + ((w.endedAt ?? w.startedAt) - w.startedAt) }), { immediate: true })
          }}
        />
      </label>
      <label className="flex w-16 shrink-0 flex-col gap-1 text-xs text-muted">
        Minutes
        <ValueField
          inputMode="numeric"
          value={durationMin}
          format={String}
          parse={parseInteger}
          onValueChange={(v) => {
            if (v == null) return
            update((w) => ({ ...w, endedAt: w.startedAt + v * 60_000 }))
          }}
          onCommit={flush}
        />
      </label>
    </Card>
  )
}
