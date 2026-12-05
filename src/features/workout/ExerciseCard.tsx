import { useState } from 'react'
import { Link } from 'react-router'
import { Button, Card, Sheet } from '../../components/ui'
import { useSettings } from '../../data/hooks'
import type { ExerciseSession } from '../../domain/history'
import type { ProgressionTarget, Suggestion } from '../../domain/progression'
import type { Exercise, SetType, Unit, Workout, WorkoutExercise, WorkoutSet } from '../../domain/types'
import { paths } from '../../paths'
import type { DialogSpec } from './dialogs'
import {
  FIELDS,
  SET_TYPE_LABEL,
  SET_TYPES,
  addSet,
  completeSet,
  mapEntry,
  mapSet,
  patchSet,
  resolveRow,
  removeSet,
  setBadge,
  targetLine,
  uncompleteSet,
  valuesOf,
  type SetValues,
  type ValueField,
} from './logic'
import { ROW_GRID, columnLabels } from './columns'
import { SetRow } from './SetRow'
import { PlateCalculatorSheet, buildWarmupSets, supportsPlates } from '../workout-tools'

export interface EntryContext {
  exercise: Exercise
  /** Most recent finished session of this exercise (the "previous" column). */
  session: ExerciseSession | undefined
  suggestion: Suggestion | null
  target: ProgressionTarget
  step: number
  /** Persistent per-exercise note (ExerciseMeta). */
  exerciseNote?: string
}

export interface WorkoutApi {
  update: (fn: (w: Workout) => Workout, opts?: { immediate?: boolean }) => void
  flush: () => void
  latest: () => Workout | undefined
  confirm: (spec: DialogSpec) => void
}

const RPE_CHOICES = [6, 7, 7.5, 8, 8.5, 9, 9.5, 10]

export function ExerciseCard({
  entry,
  ctx,
  unit,
  api,
  isFirst,
  isLast,
  animateIn,
  onSwap,
  onMove,
  onRemove,
  onEditNotes,
}: {
  entry: WorkoutExercise
  ctx: EntryContext
  unit: Unit
  api: WorkoutApi
  isFirst: boolean
  isLast: boolean
  /** Play a short entrance animation (the card was added after the screen opened). */
  animateIn?: boolean
  onSwap: () => void
  onMove: (dir: -1 | 1) => void
  onRemove: () => void
  onEditNotes: () => void
}) {
  const { exercise, session, suggestion, target, step } = ctx
  const kind = exercise.kind
  const fields = FIELDS[kind]
  const [menuOpen, setMenuOpen] = useState(false)
  const [setMenuId, setSetMenuId] = useState<string | null>(null)
  const [label1, label2] = columnLabels(kind, unit, exercise.perHand)
  // Rows present when the card opened stay still; only sets added later rise in.
  const [initialSetIds] = useState(() => new Set(entry.sets.map((s) => s.id)))

  const rows = entry.sets.map((set, i) => ({ set, badge: setBadge(entry.sets, i), ...resolveRow(entry.sets, i, kind, session, suggestion) }))

  const change = (setId: string, patch: Partial<WorkoutSet>, immediate = false) =>
    api.update((w) => mapSet(w, entry.id, setId, (s) => patchSet(s, patch)), { immediate })

  const toggle = (setId: string, placeholder: SetValues): ValueField | undefined => {
    const current = api.latest()?.exercises.find((e) => e.id === entry.id)?.sets.find((s) => s.id === setId)
    if (!current) return undefined
    if (current.done) {
      api.update((w) => mapSet(w, entry.id, setId, uncompleteSet), { immediate: true })
      return undefined
    }
    const res = completeSet(current, kind, placeholder, Date.now())
    api.update((w) => mapSet(w, entry.id, setId, () => res.set), { immediate: true })
    return res.missing
  }

  // Workout tools (plate calculator, warm-up generator) — implemented in features/workout-tools.
  const settings = useSettings()
  const [platesOpen, setPlatesOpen] = useState(false)
  const firstWorking = rows.find((r) => r.set.type === 'working')
  const workingWeightKg = firstWorking ? (firstWorking.set.weightKg ?? firstWorking.placeholder.weightKg) : undefined
  const addWarmups = () => {
    if (workingWeightKg == null || workingWeightKg <= 0) {
      api.confirm({ title: 'No working weight yet', body: 'Enter the weight of your first working set, then add warm-ups.', actions: [] })
      return
    }
    const warmups = buildWarmupSets({ exercise, workingWeightKg, settings, step })
    if (warmups.length === 0) {
      api.confirm({ title: 'No warm-ups needed', body: 'The working weight is too light for a warm-up ramp.', actions: [] })
      return
    }
    // Keep warm-ups already done; replace the rest.
    api.update(
      (w) =>
        mapEntry(w, entry.id, (e) => ({
          ...e,
          sets: [...e.sets.filter((s) => s.type === 'warmup' && s.done), ...warmups, ...e.sets.filter((s) => s.type !== 'warmup')],
        })),
      { immediate: true },
    )
  }

  const copyPrevious = (setId: string, previous: WorkoutSet | undefined) => {
    if (!previous) return
    const values = valuesOf(previous, kind)
    const patch: Partial<WorkoutSet> = {}
    for (const f of fields) patch[f] = values[f]
    change(setId, patch, true)
  }

  const menuSet = entry.sets.find((s) => s.id === setMenuId)
  const menuBadge = rows.find((r) => r.set.id === setMenuId)?.badge

  return (
    <Card className={`px-3 py-3 ${animateIn ? 'animate-rise' : ''}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Link to={paths.exercise(exercise.id)} className="block truncate text-base font-semibold transition-opacity active:opacity-70">
            {exercise.name}
          </Link>
          <div className="mt-0.5 text-xs text-muted">{targetLine(target, kind)}</div>
        </div>
        <button
          type="button"
          aria-label={`${exercise.name} options`}
          className="-mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted transition-colors active:bg-surface-2"
          onClick={() => setMenuOpen(true)}
        >
          <DotsIcon />
        </button>
      </div>

      {suggestion?.reason && (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-accent/10 px-2.5 py-1.5 text-xs text-accent">
          <svg className="mt-px shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 17L17 7M9 7h8v8" />
          </svg>
          <span>{suggestion.reason}</span>
        </div>
      )}
      {ctx.exerciseNote && <div className="mt-2 text-xs whitespace-pre-line text-muted">📌 {ctx.exerciseNote}</div>}
      {entry.notes && (
        <button
          type="button"
          className="mt-1 block min-h-10 w-full rounded-lg py-2 text-left text-xs leading-relaxed whitespace-pre-line text-muted italic transition-colors active:bg-surface-2"
          onClick={onEditNotes}
        >
          {entry.notes}
        </button>
      )}

      <div className={`mt-3 grid gap-1.5 px-1 text-center text-[11px] tracking-wide text-muted uppercase ${ROW_GRID[kind]}`}>
        <span>Set</span>
        <span>Previous</span>
        <span className="truncate normal-case">{label1}</span>
        <span className="truncate normal-case">{label2}</span>
        <span aria-hidden>✓</span>
      </div>

      <div className="mt-1 flex flex-col gap-0.5">
        {rows.map(({ set, badge, previous, placeholder }) => (
          <SetRow
            key={set.id}
            kind={kind}
            set={set}
            badge={badge}
            previous={previous}
            placeholder={placeholder}
            unit={unit}
            step={step}
            animateIn={!initialSetIds.has(set.id)}
            fields={fields}
            onChange={(patch, immediate) => change(set.id, patch, immediate)}
            onCommit={api.flush}
            onToggle={() => toggle(set.id, placeholder)}
            onCopyPrevious={() => copyPrevious(set.id, previous)}
            onOpenMenu={() => setSetMenuId(set.id)}
          />
        ))}
      </div>

      <Button
        variant="ghost"
        className="mt-1 w-full text-muted"
        onClick={() => api.update((w) => mapEntry(w, entry.id, addSet), { immediate: true })}
      >
        + Add set
      </Button>

      {/* Exercise menu */}
      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title={exercise.name}>
        <MenuList
          items={[
            { label: 'Swap exercise', onClick: onSwap },
            ...(kind === 'weight_reps' ? [{ label: 'Add warm-up sets', onClick: addWarmups }] : []),
            ...(supportsPlates(exercise) ? [{ label: 'Plate calculator', onClick: () => setPlatesOpen(true) }] : []),
            { label: 'Move up', onClick: () => onMove(-1), disabled: isFirst },
            { label: 'Move down', onClick: () => onMove(1), disabled: isLast },
            { label: entry.notes ? 'Edit notes' : 'Add notes', onClick: onEditNotes },
            { label: 'Remove exercise', onClick: onRemove, danger: true },
          ]}
          onDone={() => setMenuOpen(false)}
        />
      </Sheet>

      <PlateCalculatorSheet open={platesOpen} onClose={() => setPlatesOpen(false)} initialWeightKg={workingWeightKg} unit={unit} />

      {/* Set menu: type, RPE, delete */}
      <Sheet open={menuSet != null} onClose={() => setSetMenuId(null)} title={menuSet ? `Set ${menuBadge}` : ''}>
        {menuSet && (
          <div className="flex flex-col gap-4 p-4">
            <div>
              <div className="mb-2 text-xs text-muted uppercase">Type</div>
              <div className="grid grid-cols-2 gap-2">
                {SET_TYPES.map((t: SetType) => (
                  <Button
                    key={t}
                    variant={menuSet.type === t ? 'primary' : 'secondary'}
                    onClick={() => {
                      change(menuSet.id, { type: t }, true)
                      setSetMenuId(null)
                    }}
                  >
                    {SET_TYPE_LABEL[t]}
                  </Button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-2 text-xs text-muted uppercase">RPE (optional)</div>
              <div className="grid grid-cols-5 gap-2">
                <Button variant={menuSet.rpe == null ? 'primary' : 'secondary'} onClick={() => change(menuSet.id, { rpe: undefined }, true)}>
                  –
                </Button>
                {RPE_CHOICES.map((r) => (
                  <Button key={r} variant={menuSet.rpe === r ? 'primary' : 'secondary'} onClick={() => change(menuSet.id, { rpe: r }, true)}>
                    {r}
                  </Button>
                ))}
              </div>
            </div>
            <Button
              variant="danger"
              size="lg"
              onClick={() => {
                const id = menuSet.id
                setSetMenuId(null)
                const del = () => api.update((w) => removeSet(w, entry.id, id), { immediate: true })
                if (menuSet.done) {
                  api.confirm({
                    title: 'Delete this set?',
                    body: 'It has already been logged.',
                    actions: [{ label: 'Delete set', variant: 'danger', onClick: del }],
                  })
                } else del()
              }}
            >
              Delete set
            </Button>
          </div>
        )}
      </Sheet>
    </Card>
  )
}

export function MenuList({
  items,
  onDone,
}: {
  items: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean }[]
  onDone: () => void
}) {
  return (
    <ul className="py-1">
      {items.map((it) => (
        <li key={it.label}>
          <button
            type="button"
            disabled={it.disabled}
            className={`flex h-12 w-full items-center px-4 text-left active:bg-surface-2 disabled:opacity-40 ${it.danger ? 'text-danger' : ''}`}
            onClick={() => {
              onDone()
              it.onClick()
            }}
          >
            {it.label}
          </button>
        </li>
      ))}
    </ul>
  )
}

export function DotsIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </svg>
  )
}
