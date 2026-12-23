// Keypad sheets for the bodyweight log: log or edit a weigh-in, and set the goal weight.
// Nothing is written until Save; dismissing a sheet leaves the data untouched.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Keypad, type KeypadKey } from '../../components/Keypad'
import { keepKeysOnSheet } from '../../components/keepKeys'
import { onRadioKeyDown, radioTabIndex } from '../../components/radioKeys'
import { Sheet } from '../../components/ui'
import { store, useBodyweight, useSettings } from '../../data/hooks'
import { bodyweightIdFor } from '../../data/store'
import type { BodyweightEntry, Unit } from '../../domain/types'
import { displayWeight, formatNumber, round } from '../../domain/units'
import { pressKey, type FieldText, type FieldRules } from '../workout/keypad'
import { parseDecimal } from '../workout/logic'
import {
  addDaysToKey,
  formatAxisDate,
  formatBodyweight,
  latestEntry,
  localDateKey,
  parseWeightText,
  relativeDayLabel,
} from './bodyweight'

const RULES: FieldRules = { decimal: true, time: false, negative: false }
/** ± step, in the user's unit. */
const STEP = 0.1

const toText = (kg: number | undefined, unit: Unit) => (kg == null ? '' : formatNumber(displayWeight(kg, unit)))
const fmt = (kg: number, unit: Unit) => `${formatBodyweight(kg, unit)} ${unit}`

// ---------- log / edit a weigh-in ----------

/** Log a weigh-in (any day up to today), or edit / delete `entry`. */
export function LogWeightSheet({ open, onClose, entry }: { open: boolean; onClose: () => void; entry?: BodyweightEntry }) {
  return (
    <Sheet open={open} onClose={onClose} title={entry ? 'Edit weigh-in' : 'Log weight'}>
      {open && <LogWeightBody entry={entry} onDone={onClose} />}
    </Sheet>
  )
}

function LogWeightBody({ entry, onDone }: { entry?: BodyweightEntry; onDone: () => void }) {
  const entries = useBodyweight()
  const { unit } = useSettings()
  const [now] = useState(() => Date.now())
  const today = localDateKey(now)
  const yesterday = addDaysToKey(today, -1)
  const [date, setDate] = useState(entry?.date ?? today)
  // Start from what's logged for the day, else the latest weigh-in: usually a ± 0.1 away.
  const [value, setValue] = useState<FieldText>(() => ({
    text: toText((entry ?? entries.find((e) => e.date === today) ?? latestEntry(entries))?.weightKg, unit),
    fresh: true,
  }))
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const existing = entries.find((e) => e.date === date)
  const previous = latestEntry(entries.filter((e) => e.date < date))

  function pickDate(key: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || key > today) return
    setDate(key)
    setError(null)
    const at = entries.find((e) => e.date === key)
    if (at) setValue({ text: toText(at.weightKg, unit), fresh: true })
  }

  function save() {
    const parsed = parseWeightText(value.text, unit)
    if ('error' in parsed) return setError(parsed.error)
    if (!existing || displayWeight(existing.weightKg, unit) !== round(parsed.display, 2)) {
      // The store stamps updatedAt.
      store.saveBodyweight({ id: bodyweightIdFor(date), date, weightKg: parsed.kg, updatedAt: now })
    }
    onDone()
  }

  function remove() {
    if (!entry) return
    if (!confirmDelete) return setConfirmDelete(true)
    store.deleteBodyweight(entry.id)
    onDone()
  }

  let hint: string
  if (!entry && existing) hint = `Replaces ${fmt(existing.weightKg, unit)} logged ${date === today ? 'today' : 'that day'}`
  else if (previous) hint = `Previous ${fmt(previous.weightKg, unit)} · ${relativeDayLabel(previous.date, now)}`
  else hint = 'Your first weigh-in'

  const otherDay = date !== today && date !== yesterday
  return (
    <div className="flex flex-col gap-3 px-4 pt-3 pb-4">
      {entry ? (
        <div className="text-[0.8125rem] font-medium">{relativeDayLabel(entry.date, now)}</div>
      ) : (
        <div role="radiogroup" aria-label="Day" onKeyDown={onRadioKeyDown} className="grid grid-cols-[repeat(3,minmax(min-content,1fr))] gap-1 rounded-xl bg-surface-2 p-1">
          <DayChip on={date === today} focusable={date !== yesterday} onClick={() => pickDate(today)}>
            Today
          </DayChip>
          <DayChip on={date === yesterday} focusable={date === yesterday} onClick={() => pickDate(yesterday)}>
            Yesterday
          </DayChip>
          {/* A transparent native date input over the chip opens the system picker. */}
          <label
            className={`relative flex h-11 items-center justify-center gap-1 overflow-hidden rounded-lg text-xs font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-accent ${
              otherDay ? 'bg-accent text-accent-ink' : 'text-muted active:bg-border/60'
            }`}
          >
            <CalendarIcon />
            <span className="truncate">{otherDay ? formatAxisDate(date, now) : 'Earlier'}</span>
            <input
              type="date"
              aria-label="Pick an earlier day"
              max={today}
              value={date}
              onChange={(e) => pickDate(e.target.value)}
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker()
                } catch {
                  // Older browsers: the focused input still opens its own picker.
                }
              }}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
        </div>
      )}

      <WeightPad
        label={`Weight · ${unit}`}
        unit={unit}
        value={value}
        onEdit={(update) => {
          setError(null)
          setConfirmDelete(false)
          setValue(update)
        }}
        hint={hint}
        error={error}
        onSubmit={save}
      />

      {entry ? (
        <div className="grid grid-cols-[1fr_1.4fr] gap-2">
          <button
            type="button"
            className={`h-13 rounded-2xl text-[0.9375rem] font-semibold transition-colors ${
              confirmDelete ? 'bg-danger text-bg' : 'bg-surface-2 text-danger active:bg-danger/15'
            }`}
            onClick={remove}
          >
            {confirmDelete ? 'Confirm delete' : 'Delete'}
          </button>
          <PrimaryButton onClick={save}>Save</PrimaryButton>
        </div>
      ) : (
        <PrimaryButton onClick={save}>
          Save
          <CheckIcon />
        </PrimaryButton>
      )}
    </div>
  )
}

function DayChip({
  on,
  focusable,
  onClick,
  children,
}: {
  on: boolean
  /** The group's Tab stop. */
  focusable: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      tabIndex={radioTabIndex(focusable)}
      onMouseDown={keepKeysOnSheet}
      onClick={onClick}
      className={`h-11 rounded-lg text-xs font-semibold transition-colors ${on ? 'bg-accent text-accent-ink' : 'text-muted active:bg-border/60'}`}
    >
      {children}
    </button>
  )
}

// ---------- goal ----------

export function GoalSheet({
  open,
  onClose,
  onRemoved,
}: {
  open: boolean
  onClose: () => void
  /** The goal was removed; offer to put it back. */
  onRemoved: (goalKg: number) => void
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Goal weight">
      {open && <GoalBody onDone={onClose} onRemoved={onRemoved} />}
    </Sheet>
  )
}

function GoalBody({ onDone, onRemoved }: { onDone: () => void; onRemoved: (goalKg: number) => void }) {
  const { unit, bodyweightGoalKg: goal } = useSettings()
  const latest = latestEntry(useBodyweight())
  const [value, setValue] = useState<FieldText>(() => ({ text: toText(goal ?? latest?.weightKg, unit), fresh: true }))
  const [error, setError] = useState<string | null>(null)

  function save() {
    const parsed = parseWeightText(value.text, unit)
    if ('error' in parsed) return setError(parsed.error)
    if (goal == null || displayWeight(goal, unit) !== round(parsed.display, 2)) store.updateSettings({ bodyweightGoalKg: parsed.kg })
    onDone()
  }

  return (
    <div className="flex flex-col gap-3 px-4 pt-3 pb-4">
      <WeightPad
        label={`Goal · ${unit}`}
        unit={unit}
        value={value}
        onEdit={(update) => {
          setError(null)
          setValue(update)
        }}
        hint={latest ? `Now ${fmt(latest.weightKg, unit)}` : 'Shown as a line on your trend'}
        error={error}
        onSubmit={save}
      />
      {goal != null ? (
        <div className="grid grid-cols-[1fr_1.4fr] gap-2">
          <button
            type="button"
            className="h-13 rounded-2xl bg-surface-2 text-[0.9375rem] font-semibold active:bg-border"
            onClick={() => {
              store.updateSettings({ bodyweightGoalKg: undefined })
              onDone()
              onRemoved(goal)
            }}
          >
            Remove goal
          </button>
          <PrimaryButton onClick={save}>Save</PrimaryButton>
        </div>
      ) : (
        <PrimaryButton onClick={save}>Set goal</PrimaryButton>
      )}
    </div>
  )
}

// ---------- shared ----------

/** Big value tile, ± 0.1 and the keypad. Digits, ".", Backspace and Enter work on a hardware keyboard too. */
function WeightPad({
  label,
  unit,
  value,
  onEdit,
  hint,
  error,
  onSubmit,
}: {
  label: string
  unit: Unit
  value: FieldText
  /** Gets an updater, so taps that land before a re-render still build on each other. */
  onEdit: (update: (value: FieldText) => FieldText) => void
  hint: string
  error: string | null
  onSubmit: () => void
}) {
  // Scales show one or two decimals; a third digit is a slip.
  const press = (key: KeypadKey) =>
    onEdit((v) => {
      const next = pressKey(v, key, RULES)
      return /\.\d{3}/.test(next.text) ? v : next
    })
  const stepBy = (dir: -1 | 1) =>
    onEdit((v) => {
      const n = parseDecimal(v.text)
      return n == null ? v : { text: formatNumber(Math.max(0, round(n + dir * STEP, 2))), fresh: false }
    })

  const pressRef = useRef(press)
  const submitRef = useRef(onSubmit)
  useEffect(() => {
    pressRef.current = press
    submitRef.current = onSubmit
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target instanceof HTMLElement ? e.target : null
      if (target?.closest('input, textarea')) return
      if (/^[0-9]$/.test(e.key)) pressRef.current(e.key as KeypadKey)
      else if (e.key === '.' || e.key === ',') pressRef.current('.')
      else if (e.key === 'Backspace') pressRef.current('del')
      else if (e.key === 'Enter' && !target?.closest('button')) submitRef.current()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="contents" onMouseDown={keepKeysOnSheet}>
      <div
        className={`rounded-2xl border-[1.5px] px-4 pt-2.5 pb-3 transition-colors ${
          error ? 'border-danger bg-danger/10' : 'border-accent bg-accent/[0.06]'
        }`}
      >
        <div className="text-xs font-semibold tracking-[0.07em] text-muted uppercase">{label}</div>
        <div className="flex h-14 items-center text-[2.75rem] leading-none font-bold tracking-[-0.03em] tabular-nums" aria-live="polite">
          <span className={value.fresh && value.text ? '-mx-1 rounded-md bg-accent/25 px-1' : value.text ? '' : 'text-muted/50'}>
            {value.text || '0'}
          </span>
          {!value.fresh && <span aria-hidden className="ml-0.5 h-10 w-0.5 animate-pulse rounded-full bg-accent" />}
          <span className="ml-2 text-xl font-semibold tracking-normal text-muted">{unit}</span>
        </div>
        <div role={error ? 'alert' : undefined} className={`line-clamp-2 text-xs ${error ? 'text-danger' : 'text-muted'}`}>
          {error ?? hint}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <PadButton label={`Decrease by ${STEP}`} onClick={() => stepBy(-1)}>
          −{STEP}
        </PadButton>
        <PadButton label={`Increase by ${STEP}`} onClick={() => stepBy(1)}>
          +{STEP}
        </PadButton>
      </div>

      <Keypad onKey={press} extraKey="." />
    </div>
  )
}

function PadButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="h-11 rounded-xl bg-surface-2 text-[0.9375rem] font-semibold tabular-nums active:bg-border"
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

function CalendarIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  )
}
