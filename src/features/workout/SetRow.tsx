import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ExerciseKind, Unit, WorkoutSet } from '../../domain/types'
import { displayWeight, formatNumber, round, unitToKg } from '../../domain/units'
import { fieldSpec, placeholderText, ROW_GRID } from './columns'
import { ValueField } from './fields'
import { fmtWeight, formatPrevious, type SetValues, type ValueField as Field } from './logic'
import { registerSetRow } from './setRowRegistry'

/** Swipe distance that commits a delete; the red area is 96 px wide. */
const SWIPE_THRESHOLD = 80
const SWIPE_MAX = 96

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
  /** Briefly highlight the row (the next set was scrolled into view). */
  highlight?: boolean
  fields: readonly [Field, Field]
  onChange: (patch: Partial<WorkoutSet>, immediate?: boolean) => void
  onCommit: () => void
  /** Returns the field to focus when the set can't be ticked yet. */
  onToggle: () => Field | undefined
  onCopyPrevious: () => void
  onOpenMenu: () => void
  /** Swipe-left delete (the set menu also has a Delete action). */
  onDelete: () => void
}

export function SetRow(props: SetRowProps) {
  const { kind, set, badge, previous, placeholder, unit, step, animateIn, fields, onChange, onCommit } = props
  const refs = useRef<Partial<Record<Field, HTMLInputElement | null>>>({})
  const rowRef = useRef<HTMLDivElement | null>(null)
  const [weightFocused, setWeightFocused] = useState(false)
  // Pop the check only after a tap here, not for sets that were already done when the screen opened.
  const [tapped, setTapped] = useState(false)
  const done = set.done
  const isBodyweight = kind === 'bodyweight_reps'
  const effectiveWeight = set.weightKg ?? placeholder.weightKg

  // ---- swipe left to delete ----
  const [offset, setOffset] = useState(0)
  const [swiping, setSwiping] = useState(false)
  const offsetRef = useRef(0)
  const suppressClick = useRef(false)
  const gesture = useRef<{ pointerId: number; x: number; y: number; active: boolean } | null>(null)

  useEffect(() => {
    registerSetRow(set.id, rowRef.current)
    return () => registerSetRow(set.id, null)
  }, [set.id])

  const moveTo = (value: number) => {
    offsetRef.current = value
    setOffset(value)
  }

  const startGesture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    gesture.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, active: false }
  }

  const moveGesture = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    if (!g || g.pointerId !== e.pointerId) return
    const dx = e.clientX - g.x
    const dy = e.clientY - g.y
    if (!g.active) {
      // Vertical intent wins: let the page scroll and forget the gesture (no horizontal capture).
      if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) {
        gesture.current = null
        moveTo(0)
        setSwiping(false)
        return
      }
      if (dx < -12 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        g.active = true
        setSwiping(true)
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          // pointer already gone — nothing to capture
        }
        // A swipe may have focused an input on the way; drop the keyboard.
        const active = document.activeElement
        if (active instanceof HTMLElement && active !== document.body && e.currentTarget.contains(active)) active.blur()
      } else {
        return
      }
    }
    e.preventDefault()
    moveTo(Math.max(-SWIPE_MAX, Math.min(0, dx)))
  }

  const endGesture = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const g = gesture.current
    if (!g || g.pointerId !== e.pointerId) return
    gesture.current = null
    if (!g.active) {
      setSwiping(false)
      moveTo(0)
      return
    }
    // The pointerup is followed by a click on whatever was under the finger; swallow it.
    suppressClick.current = true
    window.setTimeout(() => {
      suppressClick.current = false
    }, 120)
    const released = Math.min(offsetRef.current, e.clientX - g.x)
    const remove = !cancelled && released <= -SWIPE_THRESHOLD
    setSwiping(false)
    moveTo(0)
    if (remove) props.onDelete()
  }

  const nudge = (dir: -1 | 1 | 'flip') => {
    const current = displayWeight(set.weightKg ?? placeholder.weightKg ?? 0, unit)
    let next = dir === 'flip' ? -current : round(current + dir * (step > 0 ? step : 1), 2)
    if (kind === 'weight_reps' && next < 0) next = 0
    onChange({ weightKg: unitToKg(next, unit) })
  }

  return (
    <div
      ref={rowRef}
      data-set-id={set.id}
      data-highlight={props.highlight || undefined}
      className={`relative overflow-hidden rounded-lg select-none ${props.highlight ? 'ring-2 ring-accent/70' : ''} ${animateIn ? 'animate-rise' : ''}`}
      onPointerDown={startGesture}
      onPointerMove={moveGesture}
      onPointerUp={(e) => endGesture(e)}
      onPointerCancel={(e) => endGesture(e, true)}
      onPointerLeave={() => {
        if (gesture.current && !gesture.current.active) {
          gesture.current = null
          moveTo(0)
        }
      }}
      onClickCapture={(e) => {
        if (suppressClick.current) {
          e.preventDefault()
          e.stopPropagation()
          suppressClick.current = false
        }
      }}
    >
      {/* Revealed as the row slides left. */}
      <div className="absolute inset-y-0 right-0 flex w-24 items-center justify-center gap-1 bg-danger/20 text-xs font-semibold text-danger" aria-hidden>
        <TrashIcon />
        Delete
      </div>

      <div
        className={`relative rounded-lg bg-surface px-1 py-1.5 ${swiping ? '' : 'transition-[transform,background-color,box-shadow] duration-200'}`}
        style={{ transform: `translateX(${offset}px)` }}
      >
        {/* Opaque base (above the red delete area) plus a translucent done tint. */}
        {done && <div className="pointer-events-none absolute inset-0 rounded-lg bg-accent/10 ring-1 ring-accent/30 ring-inset" aria-hidden />}
        <div className={`relative grid items-center gap-1.5 ${ROW_GRID[kind]}`}>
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

          {fields.map((f, i) => {
            const spec = fieldSpec(f, unit)
            const next = fields[i + 1]
            return (
              <ValueField
                key={f}
                inputRef={(el) => {
                  refs.current[f] = el
                }}
                aria-label={spec.label}
                inputMode={spec.inputMode}
                enterKeyHint={next ? 'next' : 'done'}
                disabled={done}
                value={set[f]}
                placeholder={placeholderText(f, placeholder[f], unit)}
                format={spec.format}
                parse={spec.parse}
                className="h-11 text-lg font-semibold"
                onValueChange={(v) => onChange({ [f]: v })}
                onCommit={onCommit}
                onEnter={next ? () => refs.current[next]?.focus() : undefined}
                onFocus={f === 'weightKg' ? () => setWeightFocused(true) : undefined}
                onBlur={f === 'weightKg' ? () => setWeightFocused(false) : undefined}
              />
            )
          })}

          <button
            type="button"
            aria-label={done ? 'Mark set not done' : 'Mark set done'}
            aria-pressed={done}
            className={`flex h-11 items-center justify-center rounded-lg transition ${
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

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
    </svg>
  )
}
