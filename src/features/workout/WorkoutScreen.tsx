import { useCallback, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ExercisePicker } from '../../components/ExercisePicker'
import { Button, EmptyState, Page, PageHeader, Sheet } from '../../components/ui'
import { usePageTitle } from '../../components/usePageTitle'
import { store, useActiveWorkout, useData, useExercises } from '../../data/hooks'
import {
  MUSCLE_GROUPS,
  detectPRs,
  weeklyCoverage,
  type MuscleGroupKey,
  type PersonalRecord,
} from '../../domain/analytics'
import {
  buildSuggestionHistory,
  suggestExercises,
  type ExerciseSuggestion,
  type SuggestExercisesInput,
  type SuggestionHistory,
} from '../../domain/exerciseSuggestions'
import { getExerciseSessions } from '../../domain/history'
import { suggestNext, type SuggestInput, type Suggestion } from '../../domain/progression'
import type { Exercise, SetType, Workout } from '../../domain/types'
import { suggestWorkoutNames, workoutMuscleShares, type MuscleShare } from '../../domain/workoutName'
import { formatDuration, stepFor } from '../../domain/units'
import { paths } from '../../paths'
import type { ExerciseFilter } from '../exercises/search'
import { linkToRoutine, routineFromWorkout } from '../routine-sync/sync'
import { DiscardSheet } from '../today/DiscardSheet'
import { beginWorkout, workoutFromPast } from '../today/startWorkout'
import { useNow, useToday } from '../today/useNow'
import { ChoiceDialog, NotesSheet, type DialogSpec } from './dialogs'
import { DotsIcon, ExerciseCard, GripIcon, MenuList, type EntryContext, type WorkoutApi } from './ExerciseCard'
import { ValueField } from './fields'
import {
  countDoneSets,
  workingSetCount,
  countUntickedWithValues,
  currentSet,
  effectiveTarget,
  finalizeWorkout,
  formatMinutes,
  formatVolume,
  fromLocalInputValue,
  insertEntryAt,
  mapEntry,
  moveEntry,
  moveEntryTo,
  newEntry,
  nextUntickedSet,
  orderWithDragged,
  parseInteger,
  removeEntry,
  resolveRow,
  swapExercise,
  undoSwap,
  targetLine,
  toLocalDateValue,
  toLocalTimeValue,
  withNotes,
  workoutProgress,
  workoutVolumeKg,
  type SetValues,
} from './logic'
import { groupSuggestions, withLiveWorkout } from './coverage'
import { restSecondsFor, startsRest } from './rest'
import { RestDock } from './RestDock'
import { StatTile } from './StatTile'
import { GroupSuggestSheet, StillToHit } from './StillToHit'
import { SuggestedNext } from './SuggestedExercises'
import { WorkoutSummary } from './Summary'
import { UndoToast } from './UndoToast'
import { useExerciseDrag } from './useExerciseDrag'
import { useRestTimer } from './useRestTimer'
import { getSetRow } from './setRowRegistry'
import { useRevealSet } from './useRevealSet'
import { useUndoNotice } from './useUndoNotice'
import { useWakeLock } from './useWakeLock'
import { useWorkoutDraft } from './useWorkoutDraft'
import { PencilIcon, RenameSheet } from './WorkoutName'

function fallbackExercise(id: string): Exercise {
  return { id, name: 'Deleted exercise', kind: 'weight_reps', equipment: 'other', primaryMuscles: [], secondaryMuscles: [], perHand: false, isCustom: true }
}

// A bug in the progression/analytics engines must never take the logger down.
function safeSuggest(input: SuggestInput): Suggestion | null {
  try {
    return suggestNext(input)
  } catch (err) {
    console.error('suggestNext failed', err)
    return null
  }
}

// Exercise suggestions are a nicety too: never let them take the logger down.
function safeExerciseSuggestions(input: SuggestExercisesInput): ExerciseSuggestion[] {
  try {
    return suggestExercises(input)
  } catch (err) {
    console.error('suggestExercises failed', err)
    return []
  }
}

// Name suggestions are a nicety: never let them break finishing or renaming.
function safeNaming(workout: Workout, byId: Map<string, Exercise>, past: readonly Workout[]): { names: string[]; shares: MuscleShare[] } {
  try {
    return { names: suggestWorkoutNames(workout, byId, past), shares: workoutMuscleShares(workout, byId) }
  } catch (err) {
    console.error('workout name suggestions failed', err)
    return { names: [], shares: [] }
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

// Live draft saves replace the workouts array but not finished history; reuse the finished-workout
// index until a finished workout actually changes.
let suggestionHistoryCache: { key: string; history: SuggestionHistory } | null = null
function suggestionHistoryFor(workouts: readonly Workout[]): SuggestionHistory {
  const finished = workouts.filter((w) => w.endedAt != null)
  const key = finished.map((w) => `${w.id}:${w.updatedAt}`).join('|')
  if (suggestionHistoryCache?.key !== key) {
    suggestionHistoryCache = { key, history: buildSuggestionHistory(finished) }
  }
  return suggestionHistoryCache.history
}

type PickerState = { mode: 'add'; filter?: Partial<ExerciseFilter> } | { mode: 'swap'; entryId: string } | null

/** `/workout/:id` — live logger (no endedAt) and editor for finished workouts. */
export function WorkoutScreen({ id }: { id: string }) {
  const navigate = useNavigate()
  const { settings, workouts, routines, exerciseMeta } = useData()
  const running = useActiveWorkout()
  const { byId } = useExercises()
  const draft = useWorkoutDraft(id)
  const latestWorkout = draft.latest
  const stored = workouts.find((w) => w.id === id)
  const workout = draft.draft ?? stored
  const unit = settings.unit

  const [summary, setSummary] = useState<{
    workout: Workout
    prs: PersonalRecord[]
    names: string[]
    shares: MuscleShare[]
  } | null>(null)
  const [dialog, setDialog] = useState<DialogSpec | null>(null)
  const [picker, setPicker] = useState<PickerState>(null)
  const [suggestKey, setSuggestKey] = useState<MuscleGroupKey | null>(null)
  const [notesFor, setNotesFor] = useState<string | null>(null) // 'workout' or an entry id
  const [menuOpen, setMenuOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  const [timesOpen, setTimesOpen] = useState(false)
  const [repeatOpen, setRepeatOpen] = useState(false)
  const undo = useUndoNotice(workout)
  const restTimer = useRestTimer(id)
  const stopRest = restTimer.stop
  const { highlighted, reveal } = useRevealSet()
  const listRef = useRef<HTMLDivElement | null>(null)
  const { drag, start: startDrag } = useExerciseDrag({
    listRef,
    onDrop: (entryId, toIndex) => draft.update((w) => moveEntryTo(w, entryId, toIndex), { immediate: true }),
  })

  // Cards present when the screen opened stay still; only exercises added later rise in.
  const [initialEntryIds] = useState(() => new Set(workout?.exercises.map((e) => e.id) ?? []))

  const live = workout != null && workout.endedAt == null
  usePageTitle(summary ? 'Workout complete' : workout?.name || 'Workout')
  useWakeLock(live && summary == null)

  const suggestionHistory = useMemo(() => suggestionHistoryFor(workouts), [workouts])

  // The exercise being done now (or, once everything is ticked, the last one), for "next"/"similar" picks.
  const focusEntry = useMemo(() => {
    if (!workout) return undefined
    if (live) {
      const ref = currentSet(workout)
      const entry = ref ? workout.exercises.find((e) => e.id === ref.entryId) : undefined
      if (entry) return entry
    }
    return workout.exercises[workout.exercises.length - 1]
  }, [workout, live])
  const focusExerciseId = focusEntry?.exerciseId

  // Only compute when something can show suggestions: the live strip or an open picker.
  const addSuggestionsActive =
    picker?.mode === 'add' || (live && workout != null && workout.exercises.length > 0 && picker == null)
  const addSuggestions = useMemo(
    () =>
      workout && addSuggestionsActive
        ? safeExerciseSuggestions({
            workout,
            history: suggestionHistory,
            exercisesById: byId,
            focusExerciseId,
            includeSimilar: picker?.mode === 'add',
            limit: picker?.mode === 'add' ? 5 : 3,
          })
        : [],
    [workout, addSuggestionsActive, picker?.mode, suggestionHistory, byId, focusExerciseId],
  )
  const pickerSuggestions = useMemo(() => {
    if (!workout || !picker) return []
    if (picker.mode === 'swap') {
      const entry = workout.exercises.find((e) => e.id === picker.entryId)
      if (!entry) return []
      return safeExerciseSuggestions({
        workout,
        history: suggestionHistory,
        exercisesById: byId,
        focusExerciseId: entry.exerciseId,
        purpose: 'swap',
        swapEntryId: entry.id,
        limit: 5,
      })
    }
    return addSuggestions
  }, [workout, picker, suggestionHistory, byId, addSuggestions])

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
      map.set(entry.id, {
        exercise,
        session: history[0],
        suggestion,
        target,
        step,
        exerciseNote: meta?.notes,
        restSeconds: restSecondsFor(settings, meta),
        restOverride: meta?.restSeconds,
      })
    }
    return map
  }, [workout, workouts, exerciseFor, exerciseMeta, settings])

  // Sets that beat an earlier best (for the inline PR tag).
  const prSetIds = useMemo(() => {
    if (!workout) return new Set<string>()
    return new Set(safeDetectPRs(workout, workouts, byId).flatMap((pr) => (pr.setId ? [pr.setId] : [])))
  }, [workout, workouts, byId])

  // "Still to hit this week" works off a clock that only moves at midnight, and the live
  // draft, so chips update as sets are ticked rather than waiting for the save debounce.
  const coverageNow = useToday()
  const coverageWorkouts = useMemo(
    () => (workout ? withLiveWorkout(workouts, workout) : workouts),
    [workouts, workout],
  )
  const coverage = useMemo(
    () => weeklyCoverage(coverageWorkouts, byId, coverageNow),
    [coverageWorkouts, byId, coverageNow],
  )
  const suggestGroup = suggestKey ? (coverage.find((g) => g.key === suggestKey) ?? null) : null
  const suggestUsualAll = useMemo(
    () => (suggestGroup ? groupSuggestions(coverageWorkouts, byId, coverageNow, suggestGroup.key) : []),
    [suggestGroup, coverageWorkouts, byId, coverageNow],
  )
  const suggestUsual = useMemo(
    () =>
      suggestUsualAll.filter(
        (u) => !workout?.exercises.some((e) => e.exerciseId === u.exerciseId),
      ),
    [suggestUsualAll, workout],
  )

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
    stopRest()
    draft.cancel()
    store.deleteWorkout(id)
    navigate(paths.home(), { replace: true })
  }, [draft, id, navigate, stopRest])

  const finish = () => {
    draft.flush()
    const current = draft.latest()
    if (!current) return
    const isLive = current.endedAt == null

    const complete = (logUnticked: boolean, endAt?: number) => {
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
      const final: Workout = isLive ? { ...cleaned, endedAt: Math.max(endAt ?? now, cleaned.startedAt) } : cleaned
      draft.update(() => final, { immediate: true })
      restTimer.stop()
      undo.clear()
      if (isLive) {
        const all = workouts.map((w) => (w.id === final.id ? final : w))
        setSummary({ workout: final, prs: safeDetectPRs(final, all, byId), ...safeNaming(final, byId, all) })
      } else {
        goBack()
      }
    }

    const pending = countUntickedWithValues(current, kindOf)
    const askUnticked = (endAt?: number) =>
      setDialog({
        title: pending === 1 ? '1 set isn’t ticked' : `${pending} sets aren’t ticked`,
        body: 'They have values but weren’t marked done. Log them, or discard them?',
        actions: [
          { label: 'Log them', variant: 'primary', onClick: () => complete(true, endAt) },
          { label: 'Discard them', onClick: () => complete(false, endAt) },
        ],
      })

    // Left running for hours: offer the time of the last logged set instead of now.
    const lastSetAt = Math.max(0, ...current.exercises.flatMap((e) => e.sets.map((x) => (x.done ? (x.completedAt ?? 0) : 0))))
    const idleMs = Date.now() - lastSetAt
    if (isLive && lastSetAt > current.startedAt && idleMs > 90 * 60_000) {
      const endedAt = (at?: number) => (pending > 0 ? askUnticked(at) : complete(false, at))
      const at = new Date(lastSetAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
      setDialog({
        title: 'When did you finish?',
        body: `Your last set was at ${at}. The timer has been running since.`,
        cancelLabel: 'Keep training',
        actions: [
          { label: `At my last set · ${formatMinutes((lastSetAt - current.startedAt) / 60_000)}`, variant: 'primary', onClick: () => endedAt(lastSetAt) },
          { label: `Just now · ${formatMinutes((Date.now() - current.startedAt) / 60_000)}`, onClick: () => endedAt() },
        ],
      })
      return
    }
    const doneCount = countDoneSets(current)
    const left = workoutProgress(current).total - doneCount
    if (pending > 0) {
      askUnticked()
    } else if (isLive && doneCount > 0 && left > 0) {
      setDialog({
        title: left === 1 ? '1 set left' : `${left} sets left`,
        body: 'Sets you haven’t logged won’t be saved.',
        cancelLabel: 'Keep training',
        actions: [{ label: 'Finish workout', variant: 'primary', onClick: () => complete(false) }],
      })
    } else {
      complete(false)
    }
  }

  const api: WorkoutApi = useMemo(
    () => ({
      update: draft.update,
      flush: draft.flush,
      latest: draft.latest,
      confirm: setDialog,
      showUndo: undo.show,
      stopRest: restTimer.stop,
      kindOf,
    }),
    [draft.update, draft.flush, draft.latest, undo.show, restTimer.stop, kindOf],
  )

  // After logging: start the rest timer, and reveal the next unticked set if it is off-screen. Wait two
  // frames so a card that just collapsed has finished laying out.
  const startRest = restTimer.start
  const handleSetLogged = useCallback(
    (entryId: string, setId: string, type: SetType) => {
      const current = latestWorkout()
      if (!current) return
      if (current.endedAt == null && startsRest(type)) startRest(contexts.get(entryId)?.restSeconds ?? 0)
      const next = nextUntickedSet(current, entryId, setId)
      if (!next) return
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          reveal(next.setId)
          // The button that logged the set is gone; without this, keyboard and screen reader users start over at the top.
          if (document.activeElement === document.body)
            getSetRow(next.setId)?.querySelector<HTMLElement>('[aria-label^="Log "]')?.focus({ preventScroll: true })
        }),
      )
    },
    [latestWorkout, reveal, startRest, contexts],
  )

  /** Renames (saved right away) and keeps the summary in step; `withUndo` offers to put the old name back. */
  const showUndo = undo.show
  const rename = useCallback(
    function renameTo(name: string, withUndo: boolean) {
      const previous = draft.latest()?.name ?? ''
      if (name === previous) return
      draft.update((w) => ({ ...w, name }), { immediate: true })
      setSummary((s) => (s ? { ...s, workout: { ...s.workout, name } } : s))
      if (withUndo) showUndo(`Renamed to ${name}`, () => renameTo(previous, false))
    },
    [draft, showUndo],
  )

  // Suggestions for the rename sheet, from the sets ticked so far.
  const renameSuggestions = useMemo(
    () => (renameOpen && workout ? safeNaming(workout, byId, workouts).names : []),
    [renameOpen, workout, byId, workouts],
  )

  const renameSheet = (
    <RenameSheet
      open={renameOpen}
      initial={(summary?.workout ?? workout)?.name ?? ''}
      suggestions={summary ? summary.names : renameSuggestions}
      onClose={() => setRenameOpen(false)}
      onSave={(name) => {
        rename(name, false)
        setRenameOpen(false)
      }}
    />
  )

  if (summary) {
    return (
      <>
        <WorkoutSummary
          workout={summary.workout}
          prs={summary.prs}
          unit={unit}
          exercisesById={byId}
          naming={{
            names: summary.names,
            shares: summary.shares,
            onPick: (name) => rename(name, true),
            onCustom: () => setRenameOpen(true),
          }}
          onUpdateWorkout={(fn) => draft.update(fn, { immediate: true })}
          onDone={() => navigate(paths.home(), { replace: true })}
        />
        {renameSheet}
        <UndoToast notice={undo.notice} onDismiss={undo.dismiss} />
      </>
    )
  }

  if (!workout) {
    return (
      <>
        <PageHeader title="Workout" />
        <Page>
          <EmptyState title="Workout not found">It may have been discarded or deleted.</EmptyState>
          <div className="flex justify-center">
            <Link to={paths.home()} className="inline-flex h-11 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-ink">
              Go home
            </Link>
          </div>
        </Page>
      </>
    )
  }

  const removeExercise = (entryId: string) => {
    const entry = workout.exercises.find((e) => e.id === entryId)
    if (!entry) return
    const index = workout.exercises.findIndex((e) => e.id === entryId)
    const name = exerciseFor(entry.exerciseId).name
    draft.update((w) => removeEntry(w, entryId), { immediate: true })
    undo.show(`${name} removed`, () => draft.update((w) => insertEntryAt(w, index, entry), { immediate: true }), { keep: true })
  }

  /**
   * The one "add exercise" path: picker, suggestion row and browse all land here.
   * `afterEntryId` inserts right after the current exercise (for "Usually after X" picks).
   */
  const addExercise = (exerciseId: string, afterEntryId?: string) => {
    const to = exerciseFor(exerciseId)
    const entry = newEntry(to, settings)
    draft.update(
      (w) => {
        if (!afterEntryId) return { ...w, exercises: [...w.exercises, entry] }
        const i = w.exercises.findIndex((e) => e.id === afterEntryId)
        return i < 0 ? { ...w, exercises: [...w.exercises, entry] } : insertEntryAt(w, i + 1, entry)
      },
      { immediate: true },
    )
    undo.show(`${to.name} added`, () => draft.update((w) => removeEntry(w, entry.id), { immediate: true }))
  }

  const swapTo = (entryId: string, exerciseId: string) => {
    const to = exerciseFor(exerciseId)
    const before = draft.latest()?.exercises.find((e) => e.id === entryId)
    if (!before || before.exerciseId === exerciseId) return
    draft.update(
      (w) => mapEntry(w, entryId, (e) => swapExercise(e, kindOf(e.exerciseId), to)),
      { immediate: true },
    )
    const sameKind = kindOf(before.exerciseId) === to.kind
    // Swapping to another kind of exercise clears the sets: keep the way back to logged ones.
    undo.show(`Swapped for ${to.name}`, () => draft.update((w) => undoSwap(w, before, sameKind), { immediate: true }), {
      keep: !sameKind && before.sets.some((s) => s.done),
    })
  }

  /** Starts a new workout from this finished one, or asks first when one is already running. */
  const repeat = (replaceId?: string) => {
    draft.flush()
    const past = draft.latest()
    if (past) beginWorkout(store, workoutFromPast(past, routines, Date.now()), navigate, replaceId)
  }

  const saveAsRoutine = () => {
    const base = draft.latest()
    const routine = base && routineFromWorkout({ workout: base, settings, kindOf })
    if (!routine) {
      setDialog({ title: 'Nothing to save', body: 'A routine needs at least one logged set.', actions: [], cancelLabel: 'Close' })
      return
    }
    store.saveRoutine(routine)
    draft.update((w) => linkToRoutine(w, routine, routines), { immediate: true })
    setDialog({
      title: 'Routine saved',
      body: `“${routine.name}” is under Routines whenever you want to repeat it.`,
      cancelLabel: 'Close',
      actions: [{ label: 'View routine', onClick: () => navigate(paths.routine(routine.id)) }],
    })
  }

  const notesEntry = notesFor && notesFor !== 'workout' ? workout.exercises.find((e) => e.id === notesFor) : undefined

  const progress = workoutProgress(workout)
  const current = live ? currentSet(workout) : undefined
  const liveVolumeKg = workoutVolumeKg(workout, byId)
  const displayEntries = drag ? orderWithDragged(workout.exercises, drag.id, drag.overIndex) : workout.exercises
  const dragEntry = drag ? workout.exercises.find((e) => e.id === drag.id) : undefined
  const dragCtx = dragEntry ? contexts.get(dragEntry.id) : undefined

  return (
    <>
      <header className="pt-safe glass glass-bg-90 sticky top-0 z-10 border-b border-border/60">
        <div className="mx-auto flex min-h-14 max-w-2xl items-center gap-1 px-[min(0.5rem,8px)] py-1.5">
          <button
            type="button"
            aria-label="Back"
            className="flex size-[min(2.75rem,44px)] shrink-0 items-center justify-center rounded-lg text-muted active:bg-surface-2"
            onClick={() => (live ? navigate(paths.home()) : goBack())}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
          <div className="min-w-0 flex-1 px-1">
            <button
              type="button"
              aria-label={`Rename workout: ${workout.name || 'Workout'}`}
              className={`-ml-1 flex max-w-full items-center gap-1.5 rounded-md px-1 active:bg-surface-2 ${live ? 'tap-area' : 'min-h-7'}`}
              onClick={() => setRenameOpen(true)}
            >
              <h1 className="truncate text-[0.9375rem] font-semibold tracking-[-0.01em]">{workout.name || 'Workout'}</h1>
              {!live && <PencilIcon className="text-muted" />}
            </button>
            {live ? (
              <div className="flex flex-wrap gap-x-1 text-xs text-muted tabular-nums *:whitespace-nowrap">
                <span><Elapsed since={workout.startedAt} /> ·</span>
                <span>{progress.done}/{progress.total} sets ·</span>
                <span>{formatVolume(liveVolumeKg, unit)}</span>
              </div>
            ) : (
              <button
                type="button"
                aria-label="Edit date and duration"
                className="-ml-1 flex min-h-7 max-w-full items-center gap-1.5 rounded-md px-1 text-xs text-muted tabular-nums active:bg-surface-2"
                onClick={() => setTimesOpen(true)}
              >
                <span className="line-clamp-2 text-left">
                  {new Date(workout.startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
                  {new Date(workout.startedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} ·{' '}
                  {formatMinutes(((workout.endedAt ?? workout.startedAt) - workout.startedAt) / 60_000)}
                </span>
                <PencilIcon />
              </button>
            )}
          </div>
          <Button variant="primary" size="md" className="shrink-0 px-[min(1rem,16px)]!" onClick={finish}>
            {live ? 'Finish' : 'Done'}
          </Button>
          <button
            type="button"
            aria-label="Workout options"
            className="flex size-[min(2.75rem,44px)] shrink-0 items-center justify-center rounded-lg text-muted active:bg-surface-2"
            onClick={() => setMenuOpen(true)}
          >
            <DotsIcon />
          </button>
        </div>
        {live && progress.total > 0 && (
          <div
            role="progressbar"
            aria-label="Sets completed"
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.done}
            className="absolute inset-x-0 bottom-0 h-0.5 bg-surface-2"
          >
            <div
              className="h-full bg-accent transition-[width] duration-300"
              style={{ width: `${(progress.done / progress.total) * 100}%` }}
            />
          </div>
        )}
      </header>

      <main
        className={`mx-auto flex max-w-2xl flex-col gap-3 px-3 pt-3 ${
          // Room for the rest dock, so it never hides the last button.
          live && restTimer.rest ? 'pb-[calc(env(safe-area-inset-bottom)+7rem)]' : 'pb-[calc(env(safe-area-inset-bottom)+2rem)]'
        }`}
      >
        {!live && (
          <div className="stat-grid">
            <StatTile label="Duration" value={formatMinutes(((workout.endedAt ?? workout.startedAt) - workout.startedAt) / 60_000)} />
            <StatTile label="Volume" value={formatVolume(liveVolumeKg, unit)} />
            <StatTile label="Sets" value={String(workingSetCount(workout))} />
          </div>
        )}

        {workout.notes && (
          <button
            type="button"
            className="rounded-xl border border-border/60 bg-surface px-4 py-3 text-left text-sm whitespace-pre-line text-muted"
            onClick={() => setNotesFor('workout')}
          >
            {workout.notes}
          </button>
        )}

        {workout.exercises.length === 0 && !live && (
          <EmptyState title="No exercises yet">Add your first exercise to start logging.</EmptyState>
        )}

        <div ref={listRef} className="flex flex-col gap-3">
          {displayEntries.map((entry, i) => {
            const ctx = contexts.get(entry.id)
            if (!ctx) return null
            const isDragged = drag?.id === entry.id
            return (
              <div key={entry.id} data-entry-id={entry.id}>
                {isDragged ? (
                  <div
                    aria-hidden
                    className="rounded-xl border-2 border-dashed border-border/70 bg-surface/30"
                    style={{ height: drag.height }}
                  />
                ) : (
                  <ExerciseCard
                    entry={entry}
                    ctx={ctx}
                    unit={unit}
                    api={api}
                    live={live}
                    isFirst={i === 0}
                    isLast={i === displayEntries.length - 1}
                    animateIn={!initialEntryIds.has(entry.id)}
                    highlightedSetId={highlighted}
                    currentSetId={live ? (current?.setId ?? null) : null}
                    prSetIds={prSetIds}
                    onSwap={() => setPicker({ mode: 'swap', entryId: entry.id })}
                    onMove={(dir) => draft.update((w) => moveEntry(w, entry.id, dir), { immediate: true })}
                    onRemove={() => removeExercise(entry.id)}
                    onEditNotes={() => setNotesFor(entry.id)}
                    onSetLogged={handleSetLogged}
                    onDragStart={(e) => startDrag(entry.id, e)}
                  />
                )}
              </div>
            )
          })}
        </div>

        {live && (
          <StillToHit
            coverage={coverage}
            emptyWorkout={workout.exercises.length === 0}
            onPick={(group) => setSuggestKey(group.key)}
          />
        )}

        {live && workout.exercises.length > 0 && (
          <SuggestedNext
            suggestions={addSuggestions.filter((s) => s.kind !== 'similar').slice(0, 3)}
            exercisesById={byId}
            onAdd={(exerciseId) => addExercise(exerciseId, focusEntry?.id)}
          />
        )}

        <Button size="lg" className="w-full" onClick={() => setPicker({ mode: 'add' })}>
          + Add exercise
        </Button>
      </main>

      <ExercisePicker
        open={picker != null}
        title={picker?.mode === 'swap' ? 'Swap exercise' : 'Add exercise'}
        initialFilter={picker?.mode === 'add' ? picker.filter : undefined}
        suggestions={pickerSuggestions}
        suggestionsTitle={picker?.mode === 'swap' ? 'Suggested swaps' : 'Suggested for this workout'}
        suggestionsHint={
          picker?.mode === 'swap'
            ? 'Based on the exercise you’re replacing'
            : 'Based on your history and this workout'
        }
        suggestionsVerb={picker?.mode === 'swap' ? 'swap' : 'add'}
        onClose={() => setPicker(null)}
        onSelect={(exerciseId) => {
          if (picker?.mode === 'swap') swapTo(picker.entryId, exerciseId)
          else addExercise(exerciseId)
        }}
        onPickSuggestion={(exerciseId) => {
          if (picker?.mode === 'swap') swapTo(picker.entryId, exerciseId)
          else addExercise(exerciseId, focusEntry?.id)
        }}
      />

      <GroupSuggestSheet
        group={suggestGroup}
        usual={suggestUsual}
        hasHistory={suggestUsualAll.length > 0}
        exercisesById={byId}
        now={coverageNow}
        onAdd={(exerciseId) => {
          addExercise(exerciseId)
          setSuggestKey(null)
        }}
        onBrowse={(group) => {
          setSuggestKey(null)
          const muscles = MUSCLE_GROUPS.find((g) => g.key === group.key)?.muscles ?? []
          setPicker({ mode: 'add', filter: { muscles: [...muscles] } })
        }}
        onClose={() => setSuggestKey(null)}
      />

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title={workout.name || 'Workout'}>
        <MenuList
          onDone={() => setMenuOpen(false)}
          items={[
            { label: 'Rename workout', onClick: () => setRenameOpen(true) },
            ...(!live ? [{ label: 'Edit date & duration', onClick: () => setTimesOpen(true) }] : []),
            ...(!live
              ? [
                  { label: 'Do this workout again', onClick: () => (running ? setRepeatOpen(true) : repeat()) },
                  { label: 'Save as routine', onClick: saveAsRoutine },
                ]
              : []),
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

      {!live && running && (
        <DiscardSheet
          open={repeatOpen}
          active={running}
          startLabel={workout.name}
          onResume={() => navigate(paths.workout(running.id))}
          onConfirm={() => {
            setRepeatOpen(false)
            repeat(running.id)
          }}
          onClose={() => setRepeatOpen(false)}
        />
      )}

      {renameSheet}

      {!live && (
        <Sheet
          open={timesOpen}
          onClose={() => {
            draft.flush()
            setTimesOpen(false)
          }}
          title="Date & duration"
        >
          <div className="p-4">
            <EditTimes
              workout={workout}
              update={draft.update}
              flush={draft.flush}
              onDone={() => {
                draft.flush()
                setTimesOpen(false)
              }}
            />
          </div>
        </Sheet>
      )}

      {live && restTimer.rest && <RestDock rest={restTimer.rest} onAdjust={restTimer.adjust} onStop={restTimer.stop} />}

      {/* Floating preview while dragging an exercise. */}
      {drag && dragEntry && (
        <div
          className="pointer-events-none fixed z-50 rounded-xl border border-accent/40 bg-surface px-3 py-2 shadow-2xl shadow-black/60"
          style={{ left: drag.left, width: drag.width, top: drag.pointerY - drag.grabOffset }}
        >
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-muted">
              <GripIcon />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{exerciseFor(dragEntry.exerciseId).name}</span>
            {dragCtx && <span className="shrink-0 text-xs text-muted">{targetLine(dragCtx.target, dragCtx.exercise.kind)}</span>}
          </div>
        </div>
      )}

      <UndoToast notice={undo.notice} onDismiss={undo.dismiss} />
    </>
  )
}

function Elapsed({ since }: { since: number }) {
  const now = useNow(1000)
  return <span className="font-medium text-text">{formatDuration((now - since) / 1000)}</span>
}

/** Edit mode: change when the workout happened and how long it took. */
function EditTimes({
  workout,
  update,
  flush,
  onDone,
}: {
  workout: Workout
  update: WorkoutApi['update']
  flush: () => void
  onDone: () => void
}) {
  const dateValue = toLocalDateValue(workout.startedAt)
  const timeValue = toLocalTimeValue(workout.startedAt)
  const durationMin = Math.max(0, Math.round(((workout.endedAt ?? workout.startedAt) - workout.startedAt) / 60_000))
  const endLabel = new Date(workout.startedAt + durationMin * 60_000).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  })

  const setStarted = (date: string, time: string) => {
    const ms = fromLocalInputValue(`${date}T${time}`)
    if (ms == null) return
    update(
      (w) => ({ ...w, startedAt: ms, endedAt: ms + Math.max(0, (w.endedAt ?? w.startedAt) - w.startedAt) }),
      { immediate: true },
    )
  }
  const setMinutes = (minutes: number) => {
    update((w) => ({ ...w, endedAt: w.startedAt + Math.max(0, minutes) * 60_000 }), { immediate: true })
  }

  const fieldClass =
    'date-time-input block h-11 w-full max-w-full min-w-0 overflow-hidden rounded-lg border border-field bg-surface-2 px-3 text-left text-base text-text focus:border-accent focus:outline-none'
  const stepClass =
    'flex h-11 w-12 shrink-0 items-center justify-center rounded-lg border border-field bg-surface-2 text-lg leading-none text-text active:bg-border disabled:opacity-40'

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">Started</h3>
        <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2">
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted">Date</span>
            <input
              type="date"
              className={fieldClass}
              value={dateValue}
              onChange={(e) => {
                if (e.target.value) setStarted(e.target.value, timeValue)
              }}
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted">Time</span>
            <input
              type="time"
              className={fieldClass}
              value={timeValue}
              onChange={(e) => {
                if (e.target.value) setStarted(dateValue, e.target.value)
              }}
            />
          </label>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">Duration</h3>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="5 minutes shorter"
            className={stepClass}
            disabled={durationMin <= 0}
            onClick={() => setMinutes(durationMin - 5)}
          >
            −
          </button>
          <div className="relative min-w-0 flex-1">
            <ValueField
              aria-label="Duration in minutes"
              inputMode="numeric"
              enterKeyHint="done"
              className="h-11 text-base"
              value={durationMin}
              format={String}
              parse={parseInteger}
              onValueChange={(v) => {
                if (v == null) return
                update((w) => ({ ...w, endedAt: w.startedAt + v * 60_000 }))
              }}
              onCommit={flush}
            />
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted"
            >
              min
            </span>
          </div>
          <button type="button" aria-label="5 minutes longer" className={stepClass} onClick={() => setMinutes(durationMin + 5)}>
            +
          </button>
        </div>
        <p className="text-xs text-muted">
          Ends at <span className="font-medium text-text tabular-nums">{endLabel}</span> ·{' '}
          <span className="font-medium text-text tabular-nums">{formatMinutes(durationMin)}</span>
        </p>
      </section>

      <Button variant="primary" size="lg" className="w-full" onClick={onDone}>
        Done
      </Button>
    </div>
  )
}

