import { useRef, useState, type ReactNode } from 'react'
import type { ExerciseKind, Unit, WorkoutSet } from '../../domain/types'
import { displayWeight, formatNumber, round, unitToKg } from '../../domain/units'
import { fieldSpec, placeholderText, ROW_GRID } from './columns'
import { ValueField } from './fields'
import { fmtWeight, formatPrevious, type SetValues, type ValueField as Field } from './logic'

export interface SetRowProps {
  kind: ExerciseKind
  set: WorkoutSet
  badge: string
  previous: WorkoutSet | undefined
  placeholder: SetValues
  unit: Unit
  /** Weight step in `unit` (0 = no steps, e.g. bands). */
  step: number
  /** Play a short entrance animation (the row was added after the screen opened). */
  animateIn?: boolean
  fields: readonly [Field, Field]
  onChange: (patch: Partial<WorkoutSet>, immediate?: boolean) => void
  onCommit: () => void
  /** Returns the field to focus when the set can't be ticked yet. */
  onToggle: () => Field | undefined
  onCopyPrevious: () => void
  onOpenMenu: () => void
}

export function SetRow(props: SetRowProps) {
  const { kind, set, badge, previous, placeholder, unit, step, animateIn, fields, onChange, onCommit } = props
  const refs = useRef<Partial<Record<Field, HTMLInputElement | null>>>({})
  const [weightFocused, setWeightFocused] = useState(false)
  // Pop the check only after a tap here, not for sets that were already done when the screen opened.
  const [tapped, setTapped] = useState(false)
  const done = set.done
  const isBodyweight = kind === 'bodyweight_reps'
  const effectiveWeight = set.weightKg ?? placeholder.weightKg

  const nudge = (dir: -1 | 1 | 'flip') => {
    const current = displayWeight(set.weightKg ?? placeholder.weightKg ?? 0, unit)
    let next = dir === 'flip' ? -current : round(current + dir * (step > 0 ? step : 1), 2)
    if (kind === 'weight_reps' && next < 0) next = 0
    onChange({ weightKg: unitToKg(next, unit) })
  }

  return (
    <div className={`rounded-lg px-1 py-1 transition-colors duration-300 ${done ? 'bg-accent/10' : ''} ${animateIn ? 'animate-rise' : ''}`}>
      <div className={`grid items-center gap-1.5 ${ROW_GRID[kind]}`}>
        {weightFocused && !done ? (
          // −/+ replace badge + previous while the weight field is focused: no layout shift on blur, so the
          // next tap lands where it was aimed. preventDefault on mousedown keeps the number pad up.
          <div className="col-span-2 flex gap-1">
            {isBodyweight && (
              <StepButton onClick={() => nudge('flip')} label="Toggle added weight / assistance">
                ±
              </StepButton>
            )}
            <StepButton onClick={() => nudge(-1)} label="Decrease weight">
              −{formatNumber(step > 0 ? step : 1)}
            </StepButton>
            <StepButton onClick={() => nudge(1)} label="Increase weight">
              +{formatNumber(step > 0 ? step : 1)}
            </StepButton>
          </div>
        ) : (
          <>
            <button
              type="button"
              aria-label={`Set ${badge} options`}
              className={`flex h-10 flex-col items-center justify-center rounded-lg text-sm font-semibold tabular-nums active:bg-border ${
                set.type === 'working' ? 'bg-surface-2' : set.type === 'warmup' ? 'bg-warning/15 text-warning' : 'bg-danger/15 text-danger'
              }`}
              onClick={props.onOpenMenu}
            >
              <span className="leading-none">{badge}</span>
              {set.rpe != null && <span className="mt-0.5 text-[10px] leading-none font-normal text-muted">@{set.rpe}</span>}
            </button>

            <button
              type="button"
              aria-label="Copy previous"
              disabled={done || !previous}
              className="h-10 min-w-0 rounded-lg px-1 text-center text-xs leading-tight text-muted tabular-nums active:bg-surface-2 disabled:active:bg-transparent"
              onClick={props.onCopyPrevious}
            >
              {formatPrevious(previous, kind, unit)}
            </button>
          </>
        )}

        {fields.map((f) => {
          const spec = fieldSpec(f, unit)
          return (
            <ValueField
              key={f}
              inputRef={(el) => {
                refs.current[f] = el
              }}
              aria-label={spec.label}
              inputMode={spec.inputMode}
              enterKeyHint="done"
              disabled={done}
              value={set[f]}
              placeholder={placeholderText(f, placeholder[f], unit)}
              format={spec.format}
              parse={spec.parse}
              onValueChange={(v) => onChange({ [f]: v })}
              onCommit={onCommit}
              onFocus={f === 'weightKg' ? () => setWeightFocused(true) : undefined}
              onBlur={f === 'weightKg' ? () => setWeightFocused(false) : undefined}
            />
          )
        })}

        <button
          type="button"
          aria-label={done ? 'Mark set not done' : 'Mark set done'}
          aria-pressed={done}
          className={`flex h-10 items-center justify-center rounded-lg transition ${
            done ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-muted active:bg-border'
          }`}
          onClick={() => {
            setTapped(true)
            const missing = props.onToggle()
            if (missing) refs.current[missing]?.focus()
          }}
        >
          <svg
            key={done ? 'done' : 'todo'}
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={done && tapped ? 'animate-pop' : undefined}
          >
            <path d="M5 12l5 5L20 7" />
          </svg>
        </button>
      </div>

      {isBodyweight && effectiveWeight != null && effectiveWeight < 0 && (
        <div className={`pt-0.5 text-right text-[11px] text-muted ${set.weightKg == null ? 'opacity-60' : ''}`}>
          {fmtWeight(effectiveWeight, unit)} {unit} assist
        </div>
      )}
    </div>
  )
}

function StepButton({ onClick, label, children }: { onClick: () => void; label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="h-10 min-w-0 flex-1 rounded-lg bg-surface-2 px-1 text-sm font-medium tabular-nums active:bg-border"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  )
}
