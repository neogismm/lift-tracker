// Naming a workout: suggestion chips (from what was trained), the summary card and the rename sheet.
import { useState, type ReactNode } from 'react'
import { Button, Card, Sheet, TextInput } from '../../components/ui'
import { MAX_NAME_LENGTH } from '../../domain/types'
import type { MuscleShare } from '../../domain/workoutName'

/** Bar shades for the top groups (accent, fading); the rest share one muted shade. */
const SHADES = ['bg-accent', 'bg-accent/60', 'bg-accent/35']
const shade = (i: number) => SHADES[i] ?? 'bg-muted/40'

/** One tap picks a name; the current name shows as selected. `children` flow on after the chips. */
export function NameChips({
  names,
  current,
  onPick,
  children,
}: {
  names: string[]
  current?: string
  onPick: (name: string) => void
  children?: ReactNode
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {names.map((name) => {
        const on = name === current?.trim()
        return (
          <button
            key={name}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(name)}
            className={`inline-flex h-11 max-w-full items-center gap-1.5 rounded-full border px-3.5 text-sm transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] ${
              on ? 'border-accent bg-accent font-semibold text-accent-ink' : 'border-border bg-surface-2 text-text active:bg-border'
            }`}
          >
            {on && <CheckIcon />}
            <span className="truncate">{name}</span>
          </button>
        )
      })}
      {children}
    </div>
  )
}

/** Summary card for a workout that still has an automatic name ("Evening workout"). */
export function NameSuggestionsCard({
  names,
  shares,
  current,
  onPick,
  onCustom,
}: {
  names: string[]
  shares: MuscleShare[]
  current: string
  onPick: (name: string) => void
  onCustom: () => void
}) {
  const shown = shares.slice(0, 4)
  return (
    <Card className="ring-1 ring-accent/25">
      <div className="flex items-center gap-1.5 font-semibold">
        <PencilIcon className="text-accent" />
        Name this workout
      </div>
      <div className="mt-0.5 mb-3 text-xs text-muted">Based on what you trained</div>
      {shown.length > 1 && (
        <>
          <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
            {shares.map((s, i) => (
              <div key={s.key} className={shade(i)} style={{ width: `${s.share * 100}%` }} />
            ))}
          </div>
          <ul className="mt-2 mb-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted" aria-label="Sets by muscle group">
            {shown.map((s, i) => (
              <li key={s.key} className="flex items-center gap-1.5">
                <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${shade(i)}`} />
                {s.label} {Math.round(s.share * 100)}%
              </li>
            ))}
          </ul>
        </>
      )}
      <NameChips names={names} current={current} onPick={onPick}>
        <button
          type="button"
          onClick={onCustom}
          className="inline-flex h-11 items-center rounded-full border border-dashed border-border px-3.5 text-sm text-muted active:bg-surface-2"
        >
          Custom…
        </button>
      </NameChips>
    </Card>
  )
}

/** Rename sheet: suggestions save on tap; the text field is for anything else. */
export function RenameSheet({
  open,
  initial,
  suggestions,
  onClose,
  onSave,
}: {
  open: boolean
  initial: string
  suggestions: string[]
  onClose: () => void
  onSave: (name: string) => void
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Rename workout">
      {open && <RenameForm initial={initial} suggestions={suggestions} onSave={onSave} />}
    </Sheet>
  )
}

function RenameForm({ initial, suggestions, onSave }: { initial: string; suggestions: string[]; onSave: (name: string) => void }) {
  const [name, setName] = useState(initial)
  const save = () => onSave(name.trim() || 'Workout')
  return (
    <form
      className="flex flex-col gap-3 p-4"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      {suggestions.length > 0 && (
        <div>
          <div className="mb-2 text-xs text-muted">Suggested from what you trained</div>
          <NameChips names={suggestions} current={initial} onPick={onSave} />
        </div>
      )}
      <TextInput aria-label="Workout name" maxLength={MAX_NAME_LENGTH} autoFocus={suggestions.length === 0} enterKeyHint="done" value={name} onChange={(e) => setName(e.target.value)} />
      <Button type="submit" variant="primary" size="lg">
        Save
      </Button>
    </form>
  )
}

export function PencilIcon({ className = '' }: { className?: string }) {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 ${className}`}>
      <path d="M4 20h4L19 9l-4-4L4 16v4z" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
      <path d="M5 12l5 5L20 7" />
    </svg>
  )
}
