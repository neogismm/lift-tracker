import { useState } from 'react'
import { Link } from 'react-router'
import { Button, Card, ProgressRing, Sheet } from '../../components/ui'
import { onRadioKeyDown, radioTabIndex } from '../../components/radioKeys'
import { store, useData, useSettings } from '../../data/hooks'
import type { ExerciseSession } from '../../domain/history'
import type { ProgressionTarget, Suggestion } from '../../domain/progression'
import type { Exercise, ExerciseKind, ExerciseMeta, SetType, Unit, Workout, WorkoutExercise, WorkoutSet } from '../../domain/types'
import { formatDuration } from '../../domain/units'
import { paths } from '../../paths'
import { formatSets } from '../exercise-detail/formatSets'
import { ExerciseThumb } from '../exercises/ExerciseThumb'
import type { DialogSpec } from './dialogs'
import { setDisplayText, setName } from './display'
import {
  addSet,
  completeSet,
  insertSetAt,
  invalidField,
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
import { DEFAULT_REST_SECONDS, REST_CHOICES, formatRest } from './rest'
import { SetRow } from './SetRow'
import { SetSheet, type SetPatch } from './SetSheet'
import { PlateCalculatorSheet, buildWarmupSets, supportsPlates } from '../workout-tools'

export interface EntryContext {
  exercise: Exercise
  /** Most recent finished session of this exercise ("last time"). */
  session: ExerciseSession | undefined
  suggestion: Suggestion | null
  target: ProgressionTarget
  step: number
  /** Persistent per-exercise note (ExerciseMeta). */
  exerciseNote?: string
  /** Rest after a set of this exercise, seconds (0 = off). */
  restSeconds: number
  /** Per-exercise rest override, if set. */
  restOverride?: number
}

export interface WorkoutApi {
  update: (fn: (w: Workout) => Workout, opts?: { immediate?: boolean }) => void
  flush: () => void
  latest: () => Workout | undefined
  confirm: (spec: DialogSpec) => void
  /** Show a 5 s undo toast for a change. `keep` for deletions: it comes back after newer toasts. */
  showUndo: (
    message: string,
    restore: () => void,
    opts?: { keep?: boolean; applies?: (w: Workout) => boolean },
  ) => void
  kindOf: (exerciseId: string) => ExerciseKind
  /** Cancel the rest timer (undoing a logged set). */
  stopRest: () => void
}

const CHIP_TONE: Record<'up' | 'down' | 'same', string> = {
  up: 'bg-accent/15 text-accent',
  down: 'bg-warning/15 text-warning',
  same: 'bg-surface-2 text-muted',
}

/** Wall clock for completion stamps (kept out of render). */
const nowMs = () => Date.now()

/** Short tick for supported devices; iOS has no vibrate. */
function tick() {
  try {
    navigator.vibrate?.(10)
  } catch {
    // not available — ignore
  }
}

/** "5–10 reps", "0:45", "" — the target for one set, for the sheet heading. */
function setTargetText(target: ProgressionTarget, kind: ExerciseKind, type: SetType): string {
  if (type === 'warmup') return ''
  const rpe = target.targetRpe != null ? ` @ RPE ${target.targetRpe}` : ''
  if (kind === 'distance') return ''
  if (kind === 'duration') return `${formatDuration(target.targetSeconds ?? 60)}${rpe}`
  const reps = target.repMin === target.repMax ? `${target.repMin}` : `${target.repMin}–${target.repMax}`
  return `${reps} reps${rpe}`
}

type SheetState = { setId: string; field?: ValueField; nonce: number }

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
  currentSetId,
  prSetIds,
  onSwap,
  onMove,
  onRemove,
  onEditNotes,
  onSetLogged,
  onDragStart,
}: {
  entry: WorkoutExercise
  ctx: EntryContext
  unit: Unit
  api: WorkoutApi
  /** Live workout (enables collapsing finished exercises, ticks, rest). */
  live: boolean
  isFirst: boolean
  isLast: boolean
  /** Play a short entrance animation (the card was added after the screen opened). */
  animateIn?: boolean
  highlightedSetId?: string | null
  /** The set you're about to do (live only). */
  currentSetId: string | null
  /** Sets in this workout that beat an earlier best. */
  prSetIds: ReadonlySet<string>
  onSwap: () => void
  onMove: (dir: -1 | 1) => void
  onRemove: () => void
  onEditNotes: () => void
  /** A set was just logged — start the rest timer and reveal the next set. */
  onSetLogged: (entryId: string, setId: string, type: SetType) => void
  onDragStart: (e: React.PointerEvent<HTMLElement>) => void
}) {
  const { exercise, session, suggestion, target, step } = ctx
  const kind = exercise.kind
  const settings = useSettings()
  const meta = useData().exerciseMeta[exercise.id]
  const [menuOpen, setMenuOpen] = useState(false)
  const [restOpen, setRestOpen] = useState(false)
  const [sheet, setSheet] = useState<SheetState | null>(null)
  // Rows present when the card opened stay still; only sets added later rise in.
  const [initialSetIds] = useState(() => new Set(entry.sets.map((s) => s.id)))
  const [chipOpen, setChipOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)

  const rows = entry.sets.map((set, i) => ({ set, badge: setBadge(entry.sets, i), ...resolveRow(entry.sets, i, kind, session, suggestion) }))
  const doneCount = entry.sets.filter((s) => s.done).length
  const allDone = entry.sets.length > 0 && doneCount === entry.sets.length
  const collapsible = live && allDone
  const collapsed = collapsible && !expanded
  const workingCount = entry.sets.filter((s) => s.type === 'working').length

  const doneSummary = allDone ? formatSets(entry.sets.filter((s) => s.done), exercise, unit) : ''
  const previousWorking = session?.sets.find((s) => s.type === 'working' || s.type === 'failure') ?? session?.sets[0]
  // The progression hint is about today's session; a finished workout doesn't need it.
  const chip = live && suggestion ? suggestionChip(suggestion, { unit, step, previous: previousWorking }) : null

  const latestSet = (setId: string) => api.latest()?.exercises.find((e) => e.id === entry.id)?.sets.find((s) => s.id === setId)
  const label = (setId: string) => {
    const row = rows.find((r) => r.set.id === setId)
    return row ? setName(row.badge, row.set.type) : 'set'
  }
  const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

  /** Commit a logged set, with haptics, undo and the rest timer. */
  const commitLogged = (before: WorkoutSet, after: WorkoutSet) => {
    api.update((w) => mapSet(w, entry.id, before.id, () => after), { immediate: true })
    tick()
    setSheet(null)
    api.showUndo(`${capital(label(before.id))} logged`, () => {
      api.stopRest()
      api.update((w) => mapSet(w, entry.id, before.id, () => before), { immediate: true })
    })
    onSetLogged(entry.id, before.id, after.type)
  }

  const quickLog = (setId: string, placeholder: SetValues) => {
    const current = latestSet(setId)
    if (!current || current.done) return
    const res = completeSet(current, kind, placeholder, nowMs())
    if (res.missing) {
      setSheet({ setId, field: res.missing, nonce: nowMs() })
      return
    }
    commitLogged(current, res.set)
  }

  const logFromSheet = (setId: string, patch: SetPatch): ValueField | undefined => {
    const current = latestSet(setId)
    if (!current) return undefined
    const res = completeSet(patchSet(current, patch), kind, {}, nowMs())
    if (res.missing) return res.missing
    commitLogged(current, res.set)
    return undefined
  }

  const saveFromSheet = (setId: string, patch: SetPatch): ValueField | undefined => {
    const current = latestSet(setId)
    if (!current) return undefined
    const next = patchSet(current, patch)
    const invalid = invalidField(next, kind)
    if (invalid) return invalid
    setSheet(null)
    api.update((w) => mapSet(w, entry.id, setId, () => next), { immediate: true })
    api.showUndo(`${capital(label(setId))} updated`, () => api.update((w) => mapSet(w, entry.id, setId, () => current), { immediate: true }))
    return undefined
  }

  const unlog = (setId: string) => {
    const current = latestSet(setId)
    if (!current) return
    setSheet(null)
    setExpanded(false)
    api.update((w) => mapSet(w, entry.id, setId, uncompleteSet), { immediate: true })
    api.showUndo(`${capital(label(setId))} marked not done`, () =>
      api.update((w) => mapSet(w, entry.id, setId, () => current), { immediate: true }),
    )
  }

  const deleteSet = (setId: string) => {
    const latest = api.latest()
    const current = latest?.exercises.find((e) => e.id === entry.id)
    const index = current?.sets.findIndex((s) => s.id === setId) ?? -1
    if (!current || index < 0) return
    const removed = current.sets[index]
    const name = label(setId)
    setSheet(null)
    api.update((w) => removeSet(w, entry.id, setId), { immediate: true })
    api.showUndo(`${capital(name)} deleted`, () => api.update((w) => insertSetAt(w, entry.id, index, removed), { immediate: true }), {
      keep: true,
      // Not while the exercise is gone, or swapped for one that is measured differently.
      applies: (w) => w.exercises.some((e) => e.id === entry.id && api.kindOf(e.exerciseId) === kind),
    })
  }

  // Workout tools (plate calculator, warm-up generator) — implemented in features/workout-tools.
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

  const saveRest = (seconds: number | undefined) => {
    const next: ExerciseMeta = { ...meta, exerciseId: exercise.id, restSeconds: seconds, updatedAt: nowMs() }
    if (seconds === undefined) delete next.restSeconds
    store.saveExerciseMeta(next)
  }

  const sheetRow = sheet ? rows.find((r) => r.set.id === sheet.setId) : undefined

  return (
    <Card className={`px-3 pt-3 pb-1.5 ${animateIn ? 'animate-rise' : ''} ${collapsed ? 'pb-3' : ''}`}>
      <div className="@container">
        <div className="flex items-center gap-2.5">
          {/* For pointers only: with a keyboard or screen reader, use Move up / down in the menu. */}
          <span
            aria-hidden
            title="Drag to reorder"
            className={`shrink-0 touch-none rounded-xl transition-transform active:scale-95 @max-[12.5rem]:hidden ${collapsed ? 'scale-[0.82]' : ''}`}
            onPointerDown={onDragStart}
          >
            <ExerciseThumb exercise={exercise} />
          </span>

          {collapsed ? (
            <button
              type="button"
              aria-expanded={false}
              aria-label={`Expand ${exercise.name}: ${doneSummary}`}
              className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg text-left"
              onClick={() => setExpanded(true)}
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-semibold">{exercise.name}</span>
                <span className="truncate text-xs text-muted tabular-nums">{doneSummary}</span>
              </span>
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink">
                <CheckIcon size={14} />
              </span>
            </button>
          ) : (
            <div className="min-w-0 flex-1">
              <Link to={paths.exercise(exercise.id)} className="tap-area block transition-opacity active:opacity-70">
                <span className="line-clamp-3 text-[0.9375rem] leading-snug font-semibold tracking-[-0.01em]">{exercise.name}</span>
              </Link>
              <div className="flex min-w-0 flex-wrap items-center gap-x-2">
                <span className="shrink-0 text-xs text-muted">{targetLine(target, kind)}</span>
                {chip && (
                  <button
                    type="button"
                    aria-expanded={chipOpen}
                    aria-label={`Suggestion: ${chip.label}`}
                    // Reaches further down than up, where the exercise name is.
                    className="relative -mt-1 -mb-2.5 flex min-w-0 items-center pt-1 pb-2.5"
                    onClick={() => setChipOpen((open) => !open)}
                  >
                    <span className={`truncate rounded-full px-2 py-0.5 text-xs font-medium ${CHIP_TONE[chip.tone]}`}>{chip.label}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {!collapsed && live && entry.sets.length > 0 && (
            <button
              type="button"
              aria-label={allDone ? 'Collapse exercise' : `${doneCount} of ${entry.sets.length} sets logged`}
              disabled={!allDone}
              className="-mx-1.5 flex size-[min(2.75rem,44px)] shrink-0 items-center justify-center"
              onClick={() => setExpanded(false)}
            >
              <ProgressRing value={doneCount / entry.sets.length} size={22} stroke={2.75} label={`${doneCount} of ${entry.sets.length} sets`} />
            </button>
          )}
          {!collapsed && (
            <button
              type="button"
              aria-label={`${exercise.name} options`}
              className="-mr-2.5 flex size-[min(2.75rem,44px)] shrink-0 items-center justify-center rounded-lg text-muted transition-colors active:bg-surface-2"
              onClick={() => setMenuOpen(true)}
            >
              <DotsIcon />
            </button>
          )}
        </div>
      </div>

      <div
        inert={collapsed}
        className={`grid transition-[grid-template-rows,opacity] duration-300 ${
          collapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          {chipOpen && suggestion?.reason && <p className="mt-2 animate-fade-in text-xs leading-snug text-muted">{suggestion.reason}</p>}
          {ctx.exerciseNote && <div className="mt-2 text-xs whitespace-pre-line text-muted">📌 {ctx.exerciseNote}</div>}
          {entry.notes && (
            <button
              type="button"
              className="mt-1 block min-h-11 w-full rounded-lg py-2 text-left text-xs leading-relaxed whitespace-pre-line text-muted italic transition-colors active:bg-surface-2"
              onClick={onEditNotes}
            >
              {entry.notes}
            </button>
          )}

          <div className="mt-2 flex flex-col">
            {rows.map(({ set, badge, previous, placeholder }, i) => {
              const isCurrent = live && set.id === currentSetId
              const prevCurrent = i > 0 && live && rows[i - 1].set.id === currentSetId
              return (
                <SetRow
                  key={set.id}
                  kind={kind}
                  set={set}
                  badge={badge}
                  placeholder={placeholder}
                  unit={unit}
                  current={isCurrent}
                  live={live}
                  lastText={previous ? setDisplayText(valuesOf(previous, kind), kind, unit) : undefined}
                  divider={i > 0 && !isCurrent && !prevCurrent}
                  pr={set.done && prSetIds.has(set.id)}
                  animateIn={!initialSetIds.has(set.id)}
                  highlight={highlightedSetId === set.id}
                  onOpen={(field) => setSheet({ setId: set.id, field, nonce: nowMs() })}
                  onQuickLog={() => quickLog(set.id, placeholder)}
                />
              )
            })}
          </div>

          <Button
            variant="ghost"
            className="mt-0.5 w-full text-muted"
            onClick={() => {
              setExpanded(false)
              api.update((w) => mapEntry(w, entry.id, addSet), { immediate: true })
            }}
          >
            + Add set
          </Button>
        </div>
      </div>

      {/* Set sheet: keypad, type, RPE, log / save / un-log / delete. */}
      <Sheet open={sheet != null && sheetRow != null} onClose={() => setSheet(null)} title={exercise.name}>
        {sheet && sheetRow && (
          <SetSheet
            key={`${sheet.setId}:${sheet.nonce}`}
            exercise={exercise}
            set={sheetRow.set}
            heading={
              sheetRow.set.type === 'working' ? `Set ${sheetRow.badge} of ${workingCount}` : capital(setName(sheetRow.badge, sheetRow.set.type))
            }
            targetText={setTargetText(target, kind, sheetRow.set.type)}
            placeholder={sheetRow.placeholder}
            previous={sheetRow.previous}
            unit={unit}
            step={step}
            plateConfig={settings.plateConfig}
            live={live}
            initialField={sheet.field}
            onLog={(patch) => logFromSheet(sheet.setId, patch)}
            onSave={(patch) => saveFromSheet(sheet.setId, patch)}
            onUnlog={() => unlog(sheet.setId)}
            onDelete={() => deleteSet(sheet.setId)}
          />
        )}
      </Sheet>

      {/* Exercise menu */}
      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title={exercise.name}>
        <MenuList
          items={[
            { label: 'Swap exercise', onClick: onSwap },
            ...(kind === 'weight_reps' ? [{ label: 'Add warm-up sets', onClick: addWarmups }] : []),
            ...(supportsPlates(exercise) ? [{ label: 'Plate calculator', onClick: () => setPlatesOpen(true) }] : []),
            { label: 'Rest timer', detail: formatRest(ctx.restSeconds), onClick: () => setRestOpen(true) },
            { label: 'Move up', onClick: () => onMove(-1), disabled: isFirst },
            { label: 'Move down', onClick: () => onMove(1), disabled: isLast },
            { label: entry.notes ? 'Edit notes' : 'Add notes', onClick: onEditNotes },
            { label: 'Remove exercise', onClick: onRemove, danger: true },
          ]}
          onDone={() => setMenuOpen(false)}
        />
      </Sheet>

      <Sheet open={restOpen} onClose={() => setRestOpen(false)} title={`Rest · ${exercise.name}`}>
        <RestPicker
          value={ctx.restOverride}
          defaultSeconds={settings.restSeconds}
          onPick={(v) => {
            saveRest(v)
            setRestOpen(false)
          }}
        />
      </Sheet>

      <PlateCalculatorSheet open={platesOpen} onClose={() => setPlatesOpen(false)} initialWeightKg={workingWeightKg} unit={unit} />
    </Card>
  )
}

/** Rest options for one exercise: the app default, or a fixed time (Off = no timer). */
function RestPicker({
  value,
  defaultSeconds,
  onPick,
}: {
  value: number | undefined
  defaultSeconds: number | undefined
  onPick: (seconds: number | undefined) => void
}) {
  const options: { label: string; value: number | undefined }[] = [
    { label: `Default (${formatRest(defaultSeconds ?? DEFAULT_REST_SECONDS)})`, value: undefined },
    ...REST_CHOICES.map((s) => ({ label: formatRest(s), value: s as number })),
  ]
  return (
    <div className="py-1" role="radiogroup" aria-label="Rest time" onKeyDown={(e) => onRadioKeyDown(e, { select: false })}>
      {options.map((o, i) => {
        const on = o.value === value
        return (
          <button
            key={o.label}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={radioTabIndex(on, i === 0 && !options.some((x) => x.value === value))}
            className="flex h-12 w-full items-center justify-between px-4 text-left active:bg-surface-2"
            onClick={() => onPick(o.value)}
          >
            <span className={on ? 'font-semibold' : ''}>{o.label}</span>
            {on && (
              <span className="text-accent">
                <CheckIcon size={18} />
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function MenuList({
  items,
  onDone,
}: {
  items: { label: string; detail?: string; onClick: () => void; disabled?: boolean; danger?: boolean }[]
  onDone: () => void
}) {
  return (
    <ul className="py-1">
      {items.map((it) => (
        <li key={it.label}>
          <button
            type="button"
            disabled={it.disabled}
            className={`flex h-12 w-full items-center justify-between gap-3 px-4 text-left active:bg-surface-2 disabled:opacity-40 ${it.danger ? 'text-danger' : ''}`}
            onClick={() => {
              onDone()
              it.onClick()
            }}
          >
            <span>{it.label}</span>
            {it.detail && <span className="text-sm text-muted tabular-nums">{it.detail}</span>}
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

function CheckIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12l5 5L20 7" />
    </svg>
  )
}
