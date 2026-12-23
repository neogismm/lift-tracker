import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Keypad } from '../../components/Keypad'
import { keepKeysOnSheet } from '../../components/keepKeys'
import { onRadioKeyDown, radioTabIndex } from '../../components/radioKeys'
import type { Exercise, PlateConfig, SetType, Unit, WorkoutSet } from '../../domain/types'
import { formatNumber } from '../../domain/units'
import { supportsPlates } from '../workout-tools'
import { loadPlates } from '../workout-tools/plates'
import { commitText, fieldRules, pressKey, stepSize, stepText, toText, toggleSign, type FieldText, type Key } from './keypad'
import { FIELDS, REQUIRED, SET_TYPE_LABEL, SET_TYPES, fieldProblem, parseDecimal, type ValueField } from './logic'

const RPE_GRID: (number | null)[] = [null, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10]
const TYPE_SHORT: Record<SetType, string> = { warmup: 'Warm-up', working: 'Working', drop: 'Drop', failure: 'Failure' }

/** What the sheet hands back on Log / Save: values + type + RPE. */
export type SetPatch = Pick<WorkoutSet, 'type'> & Partial<Pick<WorkoutSet, 'weightKg' | 'reps' | 'seconds' | 'meters' | 'rpe'>>

export interface SetSheetProps {
  exercise: Exercise
  set: WorkoutSet
  /** "Set 2 of 3", "Warm-up". */
  heading: string
  /** "5–10 reps" etc. */
  targetText: string
  /** Values the row shows greyed out; the sheet starts from them for an empty set. */
  placeholder: Partial<Record<ValueField, number>>
  previous: WorkoutSet | undefined
  unit: Unit
  /** Weight step in `unit` (0 = none). */
  step: number
  plateConfig: PlateConfig | undefined
  /** Live workout (offers "Mark not done" for logged sets). */
  live: boolean
  initialField?: ValueField
  /** Log an unlogged set. Returns the field that is missing or invalid, if any (the sheet stays open). */
  onLog: (patch: SetPatch) => ValueField | undefined
  /** Save changes to a logged set. Returns the field that is missing or invalid, if any. */
  onSave: (patch: SetPatch) => ValueField | undefined
  onUnlog: () => void
  onDelete: () => void
}

/**
 * Body of the set sheet: big value tiles, ± steps, RPE, plate maths and an on-screen keypad.
 * Nothing is written until Log / Save — dismissing the sheet leaves the set untouched.
 */
export function SetSheet(props: SetSheetProps) {
  const { exercise, set, unit, step, placeholder, previous, live } = props
  const kind = exercise.kind
  const fields = FIELDS[kind]
  const logged = set.done

  const [texts, setTexts] = useState<Record<string, FieldText>>(() =>
    Object.fromEntries(fields.map((f) => [f, { text: toText(f, set[f] ?? placeholder[f], unit), fresh: true }])),
  )
  const [active, setActive] = useState<ValueField>(props.initialField && fields.includes(props.initialField) ? props.initialField : fields[0])
  const [type, setType] = useState<SetType>(set.type)
  const [rpe, setRpe] = useState<number | undefined>(set.rpe)
  const [rpeMode, setRpeMode] = useState(false)
  const [problem, setProblem] = useState<{ field: ValueField; text: string } | null>(null)

  const rules = fieldRules(active, kind)

  const edit = (fn: (v: FieldText) => FieldText) => {
    setProblem(null)
    setTexts((t) => ({ ...t, [active]: fn(t[active]) }))
  }
  const press = (key: Key) => edit((v) => pressKey(v, key, rules))
  const stepBy = (dir: -1 | 1) => edit((v) => ({ text: stepText(active, v.text, dir, stepSize(active, step), rules), fresh: false }))
  const focusField = (f: ValueField) => {
    setRpeMode(false)
    setActive(f)
    setTexts((t) => ({ ...t, [f]: { ...t[f], fresh: true } }))
  }

  const valueOf = (f: ValueField) => commitText(f, texts[f].text, unit, fieldRules(f, kind))

  /** Values from the tiles, or the first field that doesn't hold a valid number. */
  const collect = (): SetPatch | ValueField => {
    const patch: SetPatch = { type, rpe }
    for (const f of fields) {
      const v = valueOf(f)
      if (v === null) return f
      // Zero means "not recorded" for a value the set can do without (the time of a run).
      patch[f] = v === 0 && f !== 'weightKg' && !REQUIRED[kind].includes(f) ? undefined : v
    }
    return patch
  }

  const commit = () => {
    const patch = collect()
    const result = typeof patch === 'string' ? patch : logged ? props.onSave(patch) : props.onLog(patch)
    if (result) {
      setProblem({ field: result, text: fieldProblem(result, valueOf(result), unit) })
      focusField(result)
    }
  }

  // Hardware keyboard (desktop / iPad): digits, ".", ":", Backspace; Enter logs, unless a control has focus.
  const commitRef = useRef(commit)
  const keyRef = useRef(press)
  useEffect(() => {
    commitRef.current = commit
    keyRef.current = press
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target instanceof HTMLElement ? e.target : null
      if (target?.closest('input, textarea')) return
      if (/^[0-9]$/.test(e.key)) keyRef.current(e.key as Key)
      else if (e.key === '.' || e.key === ',') keyRef.current('.')
      else if (e.key === ':') keyRef.current(':')
      else if (e.key === 'Backspace') keyRef.current('del')
      else if (e.key === 'Enter' && !target?.closest('button:not([data-value-tile])')) commitRef.current()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const weightText = texts.weightKg?.text
  const plates = supportsPlates(exercise) && weightText != null ? plateLine(parseDecimal(weightText), unit, props.plateConfig) : null
  const stepLabel = active === 'seconds' ? `${stepSize(active, step)}s` : formatNumber(stepSize(active, step))
  const extraKey: Key | null = rules.decimal ? '.' : rules.time ? ':' : null

  return (
    <div className="flex flex-col gap-3 px-4 pt-3 pb-4" onMouseDown={keepKeysOnSheet}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 text-[0.8125rem] text-muted">
          <span className="font-medium text-text">{props.heading}</span>
          {props.targetText && ` · ${props.targetText}`}
          {logged && ' · logged'}
        </div>
        <button
          type="button"
          aria-label="Delete set"
          className="-mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-danger/80 active:bg-danger/15"
          onClick={props.onDelete}
        >
          <TrashIcon />
        </button>
      </div>

      <div className="@container">
        <div role="radiogroup" aria-label="Set type" onKeyDown={onRadioKeyDown} className="grid grid-cols-4 gap-1.5 rounded-xl bg-surface-2 p-1 @max-[17rem]:grid-cols-2">
          {SET_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={type === t}
              tabIndex={radioTabIndex(type === t)}
              aria-label={SET_TYPE_LABEL[t]}
              className={`h-11 rounded-lg text-sm font-semibold transition-colors ${
                type === t ? TYPE_ON[t] : 'text-muted active:bg-border/60'
              }`}
              onClick={() => setType(t)}
            >
              {TYPE_SHORT[t]}
            </button>
          ))}
        </div>
      </div>

      <div className="@container">
        <div className="grid grid-cols-2 gap-2">
          {fields.map((f) => {
            const on = f === active && !rpeMode
            const t = texts[f]
            const label = tileLabel(f, kind, unit, exercise.perHand)
            const last = previous?.[f]
            return (
              <button
                key={f}
                type="button"
                data-value-tile=""
                aria-pressed={on}
                aria-label={`${label}: ${t.text || 'empty'}`}
                className={`flex min-w-0 flex-col items-start rounded-2xl border-[1.5px] px-3 pt-2 pb-2.5 text-left transition-colors ${
                  problem?.field === f ? 'border-danger bg-danger/10' : on ? 'border-accent bg-accent/[0.06]' : 'border-transparent bg-surface-2'
                }`}
                onClick={() => focusField(f)}
                onFocus={() => focusField(f)}
              >
                <span className="text-xs font-semibold tracking-[0.07em] text-muted uppercase">{label}</span>
                <span className="flex h-10 items-center text-[min(2.125rem,13cqw)] leading-none font-bold tracking-[-0.03em] tabular-nums">
                  <span className={on && t.fresh && t.text ? 'rounded-md bg-accent/25 px-0.5 -mx-0.5' : t.text ? '' : 'text-muted/50'}>
                    {t.text || '0'}
                  </span>
                  {on && !t.fresh && <span aria-hidden className="ml-0.5 h-8 w-0.5 animate-pulse rounded-full bg-accent" />}
                </span>
                <span className="truncate text-xs text-muted">{last != null ? `Last ${toText(f, last, unit)}` : 'No history'}</span>
              </button>
            )
          })}
        </div>
      </div>

      {problem && (
        <p role="alert" className="px-1 text-[0.8125rem] font-medium text-danger">
          {problem.text}
        </p>
      )}

      {plates}

      <div className={`grid gap-1.5 ${rules.negative ? 'grid-cols-4' : 'grid-cols-3'}`}>
        {rules.negative && (
          <PadButton label="Toggle added weight / assistance" onClick={() => edit(toggleSign)} disabled={rpeMode}>
            ±
          </PadButton>
        )}
        <PadButton label={`Decrease by ${stepLabel}`} onClick={() => stepBy(-1)} disabled={rpeMode}>
          −{stepLabel}
        </PadButton>
        <PadButton label={`Increase by ${stepLabel}`} onClick={() => stepBy(1)} disabled={rpeMode}>
          +{stepLabel}
        </PadButton>
        <button
          type="button"
          aria-pressed={rpeMode}
          className={`h-11 rounded-xl text-sm font-semibold transition-colors ${
            rpeMode || rpe != null ? 'bg-warning/15 text-warning' : 'bg-surface-2 text-muted active:bg-border'
          }`}
          onClick={() => setRpeMode((m) => !m)}
        >
          RPE {rpe != null ? formatNumber(rpe) : '–'}
        </button>
      </div>

      {rpeMode ? (
        <>
          <p className="px-1 text-[0.8125rem] text-muted">How hard was it? 10 = no reps left, 8 = two more possible.</p>
          <div role="group" aria-label="RPE" className="grid grid-cols-5 gap-1.5">
            {RPE_GRID.map((r) => (
              <button
                key={r ?? 'none'}
                type="button"
                aria-pressed={rpe === (r ?? undefined)}
                className={`h-12 rounded-xl text-lg font-semibold tabular-nums ${
                  rpe === (r ?? undefined) ? 'bg-warning text-bg' : 'bg-surface-2/70 active:bg-border'
                }`}
                onClick={() => {
                  setRpe(r ?? undefined)
                  setRpeMode(false)
                }}
              >
                {r == null ? '–' : formatNumber(r)}
              </button>
            ))}
          </div>
        </>
      ) : (
        <Keypad onKey={press} extraKey={extraKey} />
      )}

      {logged ? (
        <div className={`grid gap-2 ${live ? 'grid-cols-[1fr_1.4fr]' : 'grid-cols-1'}`}>
          {live && (
            <button type="button" className="h-13 rounded-2xl bg-surface-2 text-[0.9375rem] font-semibold active:bg-border" onClick={props.onUnlog}>
              Mark not done
            </button>
          )}
          <PrimaryButton onClick={commit}>Save</PrimaryButton>
        </div>
      ) : (
        <PrimaryButton onClick={commit}>
          Log set
          <CheckIcon />
        </PrimaryButton>
      )}
      {/* Reads typed digits back: the keypad's own buttons only say which key was pressed. */}
      <span className="sr-only" aria-live="polite">
        {`${tileLabel(active, kind, unit, exercise.perHand)} ${texts[active].text || 'empty'}`}
      </span>
    </div>
  )
}

const TYPE_ON: Record<SetType, string> = {
  warmup: 'bg-warning/20 text-warning',
  working: 'bg-border text-text',
  drop: 'bg-muted/25 text-text',
  failure: 'bg-danger/20 text-danger',
}

function tileLabel(field: ValueField, kind: string, unit: Unit, perHand: boolean): string {
  switch (field) {
    case 'weightKg':
      return kind === 'bodyweight_reps' ? `Added · ${unit}` : kind === 'duration' ? `Added · ${unit}` : `Weight · ${unit}${perHand ? ' / hand' : ''}`
    case 'reps':
      return 'Reps'
    case 'seconds':
      return 'Time'
    case 'meters':
      return `Distance · ${unit === 'kg' ? 'km' : 'mi'}`
  }
}

const PLATE_TONES = ['bg-accent', 'bg-warning', 'bg-success', 'bg-muted'] as const

/** "▮▮▯ 15 + 1.25 per side" for barbell lifts. */
function plateLine(weight: number | null, unit: Unit, config: PlateConfig | undefined): ReactNode {
  if (weight == null || weight <= 0) return null
  const r = loadPlates(weight, unit, config)
  const sizes = [...new Set(r.plates)].sort((a, b) => b - a)
  const max = sizes[0] ?? 1
  let text: string
  if (r.status === 'below-bar') text = `Below the ${formatNumber(r.bar)} ${unit} bar`
  else if (r.plates.length === 0) text = 'Empty bar'
  else text = `${r.plates.map((p) => formatNumber(p)).join(' + ')} per side`
  return (
    <div className="-mt-1 flex h-8 items-center gap-[3px] px-1" aria-label={`Plates: ${text}`}>
      <span aria-hidden className="mr-0.5 h-1 w-6 rounded-full bg-muted/60" />
      {r.plates.map((p, i) => (
        <span
          key={i}
          aria-hidden
          className={`w-1.5 rounded-sm ${PLATE_TONES[sizes.indexOf(p) % PLATE_TONES.length]}`}
          style={{ height: `${10 + 18 * Math.min(1, p / max)}px` }}
        />
      ))}
      <span className="ml-2 truncate text-xs font-medium">
        {text}
        {r.status === 'inexact' && <span className="text-warning"> · closest {formatNumber(r.total)}</span>}
      </span>
    </div>
  )
}

function PadButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      className="h-11 rounded-xl bg-surface-2 text-[0.9375rem] font-semibold tabular-nums active:bg-border disabled:opacity-40"
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function PrimaryButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="btn-primary flex h-13 items-center justify-center gap-2 rounded-2xl text-base font-bold transition-transform active:scale-[0.98]"
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function CheckIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
    </svg>
  )
}
