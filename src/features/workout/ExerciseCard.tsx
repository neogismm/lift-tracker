import { useState } from 'react'
import { Link } from 'react-router'
import { Button, Card, Sheet } from '../../components/ui'
import { useSettings } from '../../data/hooks'
import type { ExerciseSession } from '../../domain/history'
import type { ProgressionTarget, Suggestion } from '../../domain/progression'
import type { Exercise, SetType, Unit, Workout, WorkoutExercise, WorkoutSet } from '../../domain/types'
import { paths } from '../../paths'
import { formatSets } from '../exercise-detail/formatSets'
import type { DialogSpec } from './dialogs'
import {
  FIELDS,
  SET_TYPE_LABEL,
  SET_TYPES,
  addSet,
  completeSet,
  insertSetAt,
  mapEntry,
  mapSet,
  patchSet,
  removeSet,
  resolveRow,
  setBadge,
  suggestionChip,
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
  /** Show a 5 s undo toast for a destructive change. */
  showUndo: (message: string, restore: () => void) => void
}

const RPE_CHOICES = [6, 7, 7.5, 8, 8.5, 9, 9.5, 10]

const CHIP_TONE: Record<'up' | 'down' | 'same', string> = {
  up: 'bg-accent/15 text-accent',
  down: 'bg-warning/15 text-warning',
  same: 'bg-surface-2 text-muted',
}

/** Short tick for supported devices; iOS has no vibrate. */
function tick() {
  try {
    navigator.vibrate?.(10)
  } catch {
    // not available — ignore
  }
}

export function ExerciseCard({
  entry,
  ctx,
  unit,
  api,
  live,
  isFirst,
  isLast,
  animateIn,
  highlightedSetId,
  onSwap,
  onMove,
  onRemove,
  onEditNotes,
  onSetDone,
  onDragStart,
}: {
  entry: WorkoutExercise
  ctx: EntryContext
  unit: Unit
  api: WorkoutApi
  /** Live workout (enables collapsing finished exercises). */
  live: boolean
  isFirst: boolean
  isLast: boolean
  /** Play a short entrance animation (the card was added after the screen opened). */
  animateIn?: boolean
  highlightedSetId?: string | null
  onSwap: () => void
  onMove: (dir: -1 | 1) => void
  onRemove: () => void
  onEditNotes: () => void
  /** A set was just ticked — scroll the next one into view. */
  onSetDone: (entryId: string, setId: string) => void
  onDragStart: (e: React.PointerEvent<HTMLButtonElement>) => void
}) {
  const { exercise, session, suggestion, target, step } = ctx
  const kind = exercise.kind
  const fields = FIELDS[kind]
  const [menuOpen, setMenuOpen] = useState(false)
  const [setMenuId, setSetMenuId] = useState<string | null>(null)
  const [label1, label2] = columnLabels(kind, unit, exercise.perHand)
  // Rows present when the card opened stay still; only sets added later rise in.
  const [initialSetIds] = useState(() => new Set(entry.sets.map((s) => s.id)))
  const [chipOpen, setChipOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)

  const rows = entry.sets.map((set, i) => ({ set, badge: setBadge(entry.sets, i), ...resolveRow(entry.sets, i, kind, session, suggestion) }))
  const allDone = entry.sets.length > 0 && entry.sets.every((s) => s.done)
  const collapsible = live && allDone
  const collapsed = collapsible && !expanded

  const doneSummary = allDone ? formatSets(entry.sets.filter((s) => s.done), exercise, unit) : ''
  const previousWorking = session?.sets.find((s) => s.type === 'working' || s.type === 'failure') ?? session?.sets[0]
  const chip = suggestion ? suggestionChip(suggestion, { unit, step, previous: previousWorking }) : null

  const change = (setId: string, patch: Partial<WorkoutSet>, immediate = false) =>
    api.update((w) => mapSet(w, entry.id, setId, (s) => patchSet(s, patch)), { immediate })

  const toggle = (setId: string, placeholder: SetValues): ValueField | undefined => {
    const current = api.latest()?.exercises.find((e) => e.id === entry.id)?.sets.find((s) => s.id === setId)
    if (!current) return undefined
    if (current.done) {
      setExpanded(false)
      api.update((w) => mapSet(w, entry.id, setId, uncompleteSet), { immediate: true })
      return undefined
    }
    const res = completeSet(current, kind, placeholder, Date.now())
    api.update((w) => mapSet(w, entry.id, setId, () => res.set), { immediate: true })
    if (!res.missing) {
      tick()
      onSetDone(entry.id, setId)
    }
    return res.missing
  }

  const deleteSet = (setId: string) => {
    const latest = api.latest()
    const current = latest?.exercises.find((e) => e.id === entry.id)
    const index = current?.sets.findIndex((s) => s.id === setId) ?? -1
    if (!current || index < 0) return
    const removed = current.sets[index]
    const badge = rows.find((r) => r.set.id === setId)?.badge
    api.update((w) => removeSet(w, entry.id, setId), { immediate: true })
    api.showUndo(badge ? `Set ${badge} deleted` : 'Set deleted', () =>
      api.update((w) => insertSetAt(w, entry.id, index, removed), { immediate: true }),
    )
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
      <div className="flex items-start gap-1">
        <button
          type="button"
          aria-label={`Reorder ${exercise.name}`}
          title="Drag to reorder"
          className="-ml-2 flex h-10 w-10 shrink-0 touch-none items-center justify-center rounded-lg text-muted active:bg-surface-2"
          onPointerDown={onDragStart}
        >
          <GripIcon />
        </button>

        {collapsed ? (
          <button
            type="button"
            aria-expanded={false}
            aria-label={`Expand ${exercise.name}: ${doneSummary}`}
            className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg text-left active:bg-surface-2"
            onClick={() => setExpanded(true)}
          >
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{exercise.name}</span>
            <span className="shrink-0 text-[11px] text-muted tabular-nums">{doneSummary}</span>
            <span className="shrink-0 text-success">
              <CheckIcon />
            </span>
          </button>
        ) : (
          <div className="min-w-0 flex-1">
            <Link to={paths.exercise(exercise.id)} className="block truncate text-base font-semibold transition-opacity active:opacity-70">
              {exercise.name}
            </Link>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-xs text-muted">{targetLine(target, kind)}</span>
              {chip && (
                <button
                  type="button"
                  aria-expanded={chipOpen}
                  aria-label={`Suggestion: ${chip.label}`}
                  className="-my-2 flex min-h-10 items-center"
                  onClick={() => setChipOpen((open) => !open)}
                >
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${CHIP_TONE[chip.tone]}`}>{chip.label}</span>
                </button>
              )}
            </div>
            {chipOpen && suggestion?.reason && <p className="mt-1 animate-fade-in text-xs leading-snug text-muted">{suggestion.reason}</p>}
          </div>
        )}

        {collapsible && !collapsed && (
          <button
            type="button"
            aria-label="Collapse exercise"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-success active:bg-surface-2"
            onClick={() => setExpanded(false)}
          >
            <CheckIcon />
          </button>
        )}
        {!collapsed && (
          <button
            type="button"
            aria-label={`${exercise.name} options`}
            className="-mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted transition-colors active:bg-surface-2"
            onClick={() => setMenuOpen(true)}
          >
            <DotsIcon />
          </button>
        )}
      </div>

      <div
        inert={collapsed}
        className={`grid transition-[grid-template-rows,opacity] duration-300 ${
          collapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'
        }`}
      >
        <div className="min-h-0 overflow-hidden">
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
                highlight={highlightedSetId === set.id}
                fields={fields}
                onChange={(patch, immediate) => change(set.id, patch, immediate)}
                onCommit={api.flush}
                onToggle={() => toggle(set.id, placeholder)}
                onCopyPrevious={() => copyPrevious(set.id, previous)}
                onOpenMenu={() => setSetMenuId(set.id)}
                onDelete={() => deleteSet(set.id)}
              />
            ))}
          </div>

          <Button
            variant="ghost"
            className="mt-1 w-full text-muted"
            onClick={() => {
              setExpanded(false)
              api.update((w) => mapEntry(w, entry.id, addSet), { immediate: true })
            }}
          >
            + Add set
          </Button>
        </div>
      </div>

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
                deleteSet(id)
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

export function GripIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <circle cx="9" cy="6" r="1.6" />
      <circle cx="15" cy="6" r="1.6" />
      <circle cx="9" cy="12" r="1.6" />
      <circle cx="15" cy="12" r="1.6" />
      <circle cx="9" cy="18" r="1.6" />
      <circle cx="15" cy="18" r="1.6" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12l5 5L20 7" />
    </svg>
  )
}
