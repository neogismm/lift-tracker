import { useState } from 'react'
import { TextInput } from '../../components/ui'
import { EQUIPMENT, MUSCLES, type Equipment, type Muscle } from '../../domain/types'
import { Chip } from './Chip'
import { EQUIPMENT_LABEL, muscleLabel } from './labels'
import type { ExerciseFilter } from './search'

function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item]
}

/** Search box + muscle / equipment chips. Chip rows scroll sideways inside themselves (no page scroll). */
export function FilterBar({
  value,
  onChange,
  autoFocus,
  defaultExpanded = false,
}: {
  value: ExerciseFilter
  onChange: (f: ExerciseFilter) => void
  autoFocus?: boolean
  defaultExpanded?: boolean
}) {
  const chipCount = value.muscles.length + value.equipment.length + (value.customOnly ? 1 : 0)
  const [expanded, setExpanded] = useState(defaultExpanded || chipCount > 0)
  // Chips that are already expanded when the screen opens are part of the page fade; only
  // fade the panel when the user opens it afterwards (avoids animating the same content twice).
  const [userToggled, setUserToggled] = useState(false)
  // Muscles selected on open (e.g. a pre-filtered picker) lead the row so they're visible; the
  // order is fixed at mount so chips don't jump while toggling.
  const [muscleOrder] = useState(() => [...value.muscles, ...MUSCLES.filter((m) => !value.muscles.includes(m))])

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <TextInput
            type="search"
            enterKeyHint="search"
            autoFocus={autoFocus}
            aria-label="Search exercises"
            placeholder="Search exercises"
            value={value.query}
            onChange={(e) => onChange({ ...value, query: e.target.value })}
            className="pr-10 [&::-webkit-search-cancel-button]:hidden"
          />
          {value.query && (
            <button
              type="button"
              aria-label="Clear search"
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted"
              onClick={() => onChange({ ...value, query: '' })}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          aria-label="Filters"
          onClick={() => {
            setExpanded((x) => !x)
            setUserToggled(true)
          }}
          className={`relative flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm ${
            chipCount ? 'border-accent text-accent' : 'border-border text-muted'
          } bg-surface-2 active:bg-border`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
          {chipCount > 0 ? chipCount : <span className="hidden sm:inline">Filter</span>}
        </button>
      </div>

      {expanded && (
        <div className={`flex flex-col gap-2 ${userToggled ? 'animate-fade-in' : ''}`}>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:[mask-image:none]" role="group" aria-label="Muscles">
            {muscleOrder.map((m: Muscle) => (
              <Chip key={m} selected={value.muscles.includes(m)} onClick={() => onChange({ ...value, muscles: toggle(value.muscles, m) })}>
                {muscleLabel(m)}
              </Chip>
            ))}
          </div>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:[mask-image:none]" role="group" aria-label="Equipment">
            <Chip selected={value.customOnly} onClick={() => onChange({ ...value, customOnly: !value.customOnly })}>
              Custom
            </Chip>
            {EQUIPMENT.map((eq: Equipment) => (
              <Chip
                key={eq}
                selected={value.equipment.includes(eq)}
                onClick={() => onChange({ ...value, equipment: toggle(value.equipment, eq) })}
              >
                {EQUIPMENT_LABEL[eq]}
              </Chip>
            ))}
          </div>
          {chipCount > 0 && (
            <button
              type="button"
              className="self-start py-1 text-sm text-muted underline underline-offset-2"
              onClick={() => onChange({ ...value, muscles: [], equipment: [], customOnly: false })}
            >
              Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  )
}
