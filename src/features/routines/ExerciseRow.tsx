import { useState, type Dispatch, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { TextInput } from '../../components/ui'
import { store } from '../../data/hooks'
import type { Exercise, ExerciseKind, ExerciseMeta, RoutineExercise, Settings } from '../../domain/types'
import { stepFor } from '../../domain/units'
import { DraftNumberInput } from './DraftNumberInput'
import { Icon, IconButton, Stepper } from './bits'
import {
  hasErrors,
  isValidStep,
  MAX_SETS,
  prescriptionLabel,
  validatePrescription,
  withStepOverride,
  type ExercisePatch,
  type PrescriptionDraft,
  type RoutineAction,
} from './routineModel'

interface RowProps {
  dayId: string
  rx: RoutineExercise
  exercise: Exercise | undefined
  index: number
  count: number
  settings: Settings
  meta: ExerciseMeta | undefined
  expanded: boolean
  onToggle: () => void
  /** Starts pointer drag-to-reorder from this row's handle. */
  onDragStart: (event: ReactPointerEvent<HTMLElement>) => void
  /** The row was added after the day card mounted. */
  animateIn?: boolean
  dispatch: Dispatch<RoutineAction>
}

export function ExerciseRow(props: RowProps) {
  const { rx, exercise, expanded, onToggle, onDragStart, animateIn } = props
  const kind: ExerciseKind = exercise?.kind ?? 'weight_reps'
  const panelId = `rx-panel-${rx.id}`
  return (
    <li className={`py-1 ${animateIn ? 'animate-rise' : ''}`} data-reorder-item>
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          aria-label={`Reorder ${exercise?.name ?? 'exercise'}`}
          title="Drag to reorder"
          onPointerDown={onDragStart}
          className="flex h-12 w-10 shrink-0 touch-none cursor-grab select-none items-center justify-center rounded-lg text-muted active:bg-surface-2"
        >
          <Icon name="drag" size={18} />
        </button>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-lg px-1 text-left active:bg-surface-2"
        >
          <span className="min-w-0 flex-1">
            <span className={`block truncate ${exercise ? '' : 'text-muted italic'}`}>{exercise?.name ?? 'Unknown exercise'}</span>
            <span className="block truncate text-xs text-muted">
              {prescriptionLabel(rx, kind)}
              {rx.notes ? ` · ${rx.notes}` : ''}
            </span>
          </span>
          <span className="text-muted"><Icon name="down" className={`transition-transform ${expanded ? 'rotate-180' : ''}`} /></span>
        </button>
      </div>
      {expanded && <RowPanel {...props} kind={kind} panelId={panelId} />}
    </li>
  )
}

function Field({ label, children, error }: { label: ReactNode; children: ReactNode; error?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted">{label}</span>
      {children}
      {error && <span className="text-xs text-danger">{error}</span>}
    </div>
  )
}

function RowPanel({
  dayId,
  rx,
  exercise,
  index,
  count,
  settings,
  meta,
  dispatch,
  kind,
  panelId,
}: RowProps & { kind: ExerciseKind; panelId: string }) {
  // Drafts let a field be temporarily invalid (empty, min > max) without writing it.
  const [draft, setDraft] = useState<PrescriptionDraft>(() => ({
    sets: rx.sets,
    repMin: rx.repMin,
    repMax: rx.repMax,
    targetSeconds: rx.targetSeconds,
    targetRpe: rx.targetRpe,
  }))
  const errors = validatePrescription(draft, kind)
  const update = (patch: ExercisePatch) => dispatch({ type: 'updateExercise', dayId, rowId: rx.id, patch })

  function change(patch: PrescriptionDraft) {
    const next = { ...draft, ...patch }
    setDraft(next)
    const errs = validatePrescription(next, kind)
    const commit: ExercisePatch = {}
    if ('sets' in patch && !errs.sets) commit.sets = next.sets
    if (('repMin' in patch || 'repMax' in patch) && !errs.reps) {
      commit.repMin = next.repMin
      commit.repMax = next.repMax
    }
    if ('targetSeconds' in patch && !errs.targetSeconds) commit.targetSeconds = next.targetSeconds
    if ('targetRpe' in patch && !errs.targetRpe) commit.targetRpe = next.targetRpe
    if (Object.keys(commit).length > 0) update(commit)
  }

  const showReps = kind === 'weight_reps' || kind === 'bodyweight_reps'
  const showStep = !!exercise && kind !== 'distance'

  return (
    <div id={panelId} className="mt-1 flex animate-rise flex-col gap-3 rounded-lg bg-bg/60 p-3">
      <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
        <Field label="Sets">
          <Stepper label="Sets" value={draft.sets ?? rx.sets} min={1} max={MAX_SETS} onChange={(sets) => change({ sets })} />
        </Field>
        {showReps && (
          <Field label="Reps (min–max)" error={errors.reps}>
            <div className="flex items-center gap-1">
              <DraftNumberInput
                integer
                aria-label="Min reps"
                aria-invalid={!!errors.reps}
                className="w-14"
                value={draft.repMin}
                onValueChange={(repMin) => change({ repMin })}
              />
              <span className="text-muted">–</span>
              <DraftNumberInput
                integer
                aria-label="Max reps"
                aria-invalid={!!errors.reps}
                className="w-14"
                value={draft.repMax}
                onValueChange={(repMax) => change({ repMax })}
              />
            </div>
          </Field>
        )}
        {kind === 'duration' && (
          <Field label="Target (s)" error={errors.targetSeconds}>
            <DraftNumberInput
              integer
              aria-label="Target seconds"
              aria-invalid={!!errors.targetSeconds}
              className="w-20"
              value={draft.targetSeconds}
              onValueChange={(targetSeconds) => change({ targetSeconds })}
            />
          </Field>
        )}
        {kind !== 'distance' && (
          <Field label="Target RPE" error={errors.targetRpe}>
            <DraftNumberInput
              aria-label="Target RPE"
              aria-invalid={!!errors.targetRpe}
              placeholder="—"
              className="w-16"
              value={draft.targetRpe}
              onValueChange={(targetRpe) => change({ targetRpe })}
            />
          </Field>
        )}
        {showStep && <StepField exercise={exercise} settings={settings} meta={meta} />}
      </div>

      <NotesField value={rx.notes ?? ''} onCommit={(notes) => update({ notes: notes.trim() === '' ? undefined : notes })} />

      {hasErrors(errors) && <p className="text-xs text-muted">Invalid values aren’t saved until fixed.</p>}

      <div className="flex items-center gap-1">
        <IconButton label="Move exercise up" disabled={index === 0} onClick={() => dispatch({ type: 'moveExercise', dayId, rowId: rx.id, delta: -1 })}>
          <Icon name="up" />
        </IconButton>
        <IconButton
          label="Move exercise down"
          disabled={index === count - 1}
          onClick={() => dispatch({ type: 'moveExercise', dayId, rowId: rx.id, delta: 1 })}
        >
          <Icon name="down" />
        </IconButton>
        <span className="flex-1" />
        <button
          type="button"
          className="flex h-10 items-center gap-1 rounded-lg px-3 text-sm text-danger active:bg-danger/15"
          onClick={() => dispatch({ type: 'removeExercise', dayId, rowId: rx.id })}
        >
          <Icon name="trash" /> Remove
        </button>
      </div>
    </div>
  )
}

function NotesField({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [text, setText] = useState(value)
  return (
    <Field label="Notes">
      <TextInput
        aria-label="Notes"
        enterKeyHint="done"
        placeholder="Cues, setup, tempo…"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          onCommit(e.target.value) // editor autosave is debounced
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
    </Field>
  )
}

/** Per-exercise weight step override → ExerciseMeta.step[unit]. Global for the exercise, written on blur. */
function StepField({ exercise, settings, meta }: { exercise: Exercise; settings: Settings; meta: ExerciseMeta | undefined }) {
  const unit = settings.unit
  const override = meta?.step?.[unit]
  const fallback = stepFor(exercise, settings)
  const [draft, setDraft] = useState<number | undefined>(override)
  const valid = isValidStep(draft)

  function commit() {
    if (!valid || draft === override) return
    store.saveExerciseMeta(withStepOverride(meta, exercise.id, unit, draft))
  }

  return (
    <Field label={`Weight step (${unit})`} error={valid ? undefined : 'Step must be > 0'}>
      <DraftNumberInput
        aria-label={`Weight step in ${unit}`}
        aria-invalid={!valid}
        className="w-20"
        placeholder={String(fallback)}
        value={draft}
        onValueChange={setDraft}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      <span className="text-[11px] leading-tight text-muted">
        {override == null ? `Default ${fallback}` : `Default ${fallback} · `}
        {override != null && (
          <button type="button" className="text-accent underline" onClick={() => {
            setDraft(undefined)
            store.saveExerciseMeta(withStepOverride(meta, exercise.id, unit, undefined))
          }}>
            reset
          </button>
        )}
      </span>
    </Field>
  )
}
