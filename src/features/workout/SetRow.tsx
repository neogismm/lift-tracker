import { useEffect, useRef, useState } from 'react'
import { Badge } from '../../components/ui'
import type { ExerciseKind, SetType, Unit, WorkoutSet } from '../../domain/types'
import { formatNumber } from '../../domain/units'
import { setDisplay, setDisplayText, setName, type ValuePart } from './display'
import type { SetValues, ValueField } from './logic'
import { registerSetRow } from './setRowRegistry'

export interface SetRowProps {
  kind: ExerciseKind
  set: WorkoutSet
  badge: string
  /** Greyed-out values for an empty set (suggestion / last time). */
  placeholder: SetValues
  unit: Unit
  /** The set you're about to do: expanded, with a Log button. */
  current: boolean
  /** Live workout: logged sets show a tick; in a finished workout a chevron. */
  live: boolean
  /** "Last time" text under the current set. */
  lastText?: string
  /** Hairline above the row. */
  divider: boolean
  pr: boolean
  animateIn?: boolean
  highlight?: boolean
  /** Open the set sheet, optionally on a field. */
  onOpen: (field?: ValueField) => void
  /** Log with the shown values (hollow circle / Log button). */
  onQuickLog: () => void
}

const BADGE_TONE: Record<SetType, string> = {
  warmup: 'text-warning',
  working: 'text-muted/80',
  drop: 'text-muted',
  failure: 'text-danger',
}

/**
 * One set. Logged sets are plain text (tap → sheet to edit); the current set is expanded with a
 * Log button; other unlogged sets show greyed values and a hollow circle to log them as shown.
 * There is no one-tap "un-log": that lives in the sheet, with undo.
 */
export function SetRow(props: SetRowProps) {
  const { kind, set, badge, placeholder, unit, current, live } = props
  const rowRef = useRef<HTMLDivElement | null>(null)
  // Pop the tick only for a set logged while this row was on screen (not for ones already done).
  const [seenPending, setSeenPending] = useState(!set.done)
  if (!set.done && !seenPending) setSeenPending(true)

  useEffect(() => {
    registerSetRow(set.id, rowRef.current)
    return () => registerSetRow(set.id, null)
  }, [set.id])

  const values: SetValues = {}
  let ghost = true
  for (const f of ['weightKg', 'reps', 'seconds', 'meters'] as const) {
    if (set[f] != null) ghost = false
    values[f] = set[f] ?? (set.done ? undefined : placeholder[f])
  }
  const display = setDisplay(values, kind, unit)
  const name = setName(badge, set.type)
  const summary = display.parts.map((p) => (p.suffix ? `${p.text} ${p.suffix}` : p.text)).join(` ${display.sep} `)

  const badgeEl = (
    <span className={`text-center text-[0.8125rem] font-semibold tabular-nums ${current ? 'text-accent' : BADGE_TONE[set.type]}`}>{badge}</span>
  )
  const extras = <SetExtras rpe={set.rpe} pr={props.pr} />

  const shell = `relative grid min-h-12 grid-cols-[1.75rem_minmax(0,1fr)_2.75rem] items-center rounded-xl ${
    props.highlight ? 'ring-2 ring-accent/70' : ''
  } ${props.animateIn ? 'animate-rise' : ''}`
  const divider = props.divider ? <span aria-hidden className="absolute inset-x-2 top-0 h-px bg-border/35" /> : null

  if (set.done) {
    return (
      <div ref={rowRef} data-set-id={set.id} className="relative">
        {divider}
        <button
          type="button"
          aria-label={`${capitalize(name)}: ${summary}, logged. Edit`}
          className={`${shell} w-full text-left transition-colors active:bg-surface-2`}
          onClick={() => props.onOpen()}
        >
          {badgeEl}
          <span className="flex min-w-0 items-center pl-2">
            <Values parts={display.parts} sep={display.sep} tone="done" />
            {extras}
          </span>
          <span className={`flex justify-center ${live ? 'text-accent' : 'text-muted/50'}`}>
            {live ? <CheckIcon pop={seenPending} /> : <ChevronIcon />}
          </span>
        </button>
      </div>
    )
  }

  if (current) {
    return (
      <div ref={rowRef} data-set-id={set.id} data-current="" className="my-1">
        <div
          className={`relative flex min-h-14 flex-wrap items-center gap-y-2 rounded-xl bg-surface-2 py-2 pr-1.5 ring-1 ring-accent/40 ring-inset ${props.animateIn ? 'animate-rise' : ''} ${
            props.highlight ? 'ring-2 ring-accent/70' : ''
          }`}
        >
          <span className="w-7 text-center">{badgeEl}</span>
          <span className="flex min-w-0 items-center gap-1.5 pl-1">
            {display.parts.map((p, i) => (
              <span key={p.field} className="flex items-center gap-1.5">
                {i > 0 && <span className="text-sm text-muted/60">{display.sep}</span>}
                <button
                  type="button"
                  aria-label={`Edit ${name} ${fieldName(p.field)}`}
                  className="flex h-11 min-w-13 items-center justify-center rounded-lg border border-field bg-bg px-2.5 text-lg font-bold tabular-nums active:border-accent"
                  onClick={() => props.onOpen(p.field)}
                >
                  {p.text}
                </button>
                {p.suffix && <span className="-ml-0.5 text-xs font-medium text-muted">{p.suffix}</span>}
              </span>
            ))}
          </span>
          <button
            type="button"
            aria-label={`Log ${name}`}
            className="btn-primary ml-auto flex h-11 items-center gap-1.5 rounded-lg px-3.5 text-[0.8125rem] font-bold transition-transform active:scale-95"
            onClick={props.onQuickLog}
          >
            Log
            <CheckIcon small />
          </button>
        </div>
        {props.lastText && (
          <div className="pt-1.5 pb-0.5 pl-9 text-xs text-muted">
            Last time <span className="font-medium text-text">{props.lastText}</span>
          </div>
        )}
      </div>
    )
  }

  return (
    <div ref={rowRef} data-set-id={set.id} className={`${shell} grid-cols-[minmax(0,1fr)_2.75rem]`}>
      {divider}
      <button
        type="button"
        aria-label={`Edit ${name}`}
        className="grid min-h-12 min-w-0 grid-cols-[1.75rem_minmax(0,1fr)] items-center rounded-xl text-left active:bg-surface-2"
        onClick={() => props.onOpen()}
      >
        {badgeEl}
        <span className="flex min-w-0 items-center pl-2">
          <Values parts={display.parts} sep={display.sep} tone={ghost ? 'ghost' : 'draft'} />
          {extras}
        </span>
      </button>
      <button
        type="button"
        aria-label={`Log ${name}`}
        className="group flex h-12 items-center justify-center"
        onClick={props.onQuickLog}
      >
        <span className="h-[26px] w-[26px] rounded-full border-2 border-muted/70 transition-colors group-active:border-accent group-active:bg-accent/20" />
      </button>
    </div>
  )
}

/** A logged set in someone else's workout: the same row as a logged set here, but not tappable. */
export function ReadOnlySetRow({
  kind,
  set,
  badge,
  unit,
  pr,
  divider,
}: {
  kind: ExerciseKind
  set: WorkoutSet
  badge: string
  unit: Unit
  pr: boolean
  divider: boolean
}) {
  const display = setDisplay(set, kind, unit)
  const rpe = set.rpe != null ? `, RPE ${formatNumber(set.rpe)}` : ''
  const label = `${capitalize(setName(badge, set.type))}: ${setDisplayText(set, kind, unit)}${rpe}${pr ? ', PR' : ''}`
  return (
    <li className="relative grid min-h-12 grid-cols-[1.75rem_minmax(0,1fr)] items-center">
      {divider && <span aria-hidden className="absolute inset-x-2 top-0 h-px bg-border/35" />}
      <span className="sr-only">{label}</span>
      <span aria-hidden className={`text-center text-[0.8125rem] font-semibold tabular-nums ${BADGE_TONE[set.type]}`}>
        {badge}
      </span>
      <span aria-hidden className="flex min-w-0 items-center pl-2">
        <Values parts={display.parts} sep={display.sep} tone="done" />
        <SetExtras rpe={set.rpe} pr={pr} />
      </span>
    </li>
  )
}

function SetExtras({ rpe, pr }: { rpe?: number; pr: boolean }) {
  return (
    <>
      {rpe != null && <span className="ml-2 text-xs font-semibold text-warning/80 tabular-nums">@{formatNumber(rpe)}</span>}
      {pr && (
        <Badge tone="warning" className="ml-2 h-[18px] px-1.5 text-xs tracking-wide">
          PR
        </Badge>
      )}
    </>
  )
}

function Values({ parts, sep, tone }: { parts: ValuePart[]; sep: string; tone: 'done' | 'draft' | 'ghost' }) {
  const num = tone === 'ghost' ? 'text-muted' : 'text-text'
  const sub = 'text-muted'
  return (
    <span className={`flex min-w-0 flex-wrap items-baseline text-[1.0625rem] tracking-[-0.01em] tabular-nums ${tone === 'ghost' ? 'font-normal' : 'font-semibold'}`}>
      {parts.map((p, i) => (
        <span key={p.field} className="flex items-baseline">
          {i > 0 && <span className={`mx-2 text-sm font-normal text-muted`}>{sep}</span>}
          <span className={num}>{p.text}</span>
          {p.suffix && <span className={`ml-1 text-xs font-medium ${sub}`}>{p.suffix}</span>}
        </span>
      ))}
    </span>
  )
}

function fieldName(field: ValueField): string {
  return field === 'weightKg' ? 'weight' : field === 'meters' ? 'distance' : field === 'seconds' ? 'time' : 'reps'
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function CheckIcon({ pop = false, small = false }: { pop?: boolean; small?: boolean }) {
  const size = small ? 14 : 18
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={small ? 3.4 : 3}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={pop ? 'animate-pop' : undefined}
      aria-hidden
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

function ChevronIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
      <path d="M9 6l6 6-6 6" />
    </svg>
  )
}
