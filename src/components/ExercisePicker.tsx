// Exercise picker sheet: search, muscle/equipment filters, contextual suggestions, recent, create-custom shortcut.
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useExercises, useWorkouts } from '../data/hooks'
import type { ExerciseSuggestion } from '../domain/exerciseSuggestions'
import { CustomExerciseForm } from '../features/exercises/CustomExerciseForm'
import { CustomBadge, ExerciseList } from '../features/exercises/ExerciseList'
import { ExerciseThumb } from '../features/exercises/ExerciseThumb'
import { FilterBar } from '../features/exercises/FilterBar'
import { buildSearchIndex, EMPTY_FILTER, isFilterActive, searchExercises, type ExerciseFilter } from '../features/exercises/search'
import { recentExerciseIds } from '../features/exercises/usage'
import { EmptyState, Sheet } from './ui'

const NO_SUGGESTIONS: readonly ExerciseSuggestion[] = []

export interface ExercisePickerProps {
  open: boolean
  onClose: () => void
  onSelect: (exerciseId: string) => void
  title?: string
  /** Filters applied when the picker opens (e.g. one muscle group's muscles). Omitted = none. */
  initialFilter?: Partial<ExerciseFilter>
  /** Contextual picks shown above Recent while no search/filter is active. */
  suggestions?: readonly ExerciseSuggestion[]
  suggestionsTitle?: string
  suggestionsHint?: string
  /** "Tap to add" / "Tap to swap". */
  suggestionsVerb?: string
  /** Called instead of `onSelect` when a suggested row is picked (e.g. insert after current exercise). */
  onPickSuggestion?: (exerciseId: string) => void
}

export function ExercisePicker(props: ExercisePickerProps) {
  return <PickerSheet {...props} />
}

function PickerSheet({
  open,
  onClose,
  onSelect,
  title = 'Add exercise',
  initialFilter,
  suggestions,
  suggestionsTitle,
  suggestionsHint,
  suggestionsVerb,
  onPickSuggestion,
}: ExercisePickerProps) {
  const [creating, setCreating] = useState<{ name: string } | null>(null)
  // The body is unmounted while closed (after the sheet's exit animation), so every open starts fresh
  // (empty search, browse mode).
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setCreating(null)
  }
  const pick = (id: string) => {
    onSelect(id)
    onClose()
  }
  const pickSuggested = (id: string) => {
    ;(onPickSuggestion ?? onSelect)(id)
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title={creating ? 'New exercise' : title}>
      {open &&
        (creating ? (
          <CustomExerciseForm initialName={creating.name} onCancel={() => setCreating(null)} onSaved={(e) => pick(e.id)} />
        ) : (
          <PickerBody
            initialFilter={initialFilter}
            suggestions={suggestions}
            suggestionsTitle={suggestionsTitle}
            suggestionsHint={suggestionsHint}
            suggestionsVerb={suggestionsVerb}
            onPick={pick}
            onPickSuggested={pickSuggested}
            onCreate={(name) => setCreating({ name })}
          />
        ))}
    </Sheet>
  )
}

/** Nearest ancestor that scrolls vertically — the Sheet body, or the page. */
function scrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null
  while (node) {
    const overflowY = getComputedStyle(node).overflowY
    if (overflowY === 'auto' || overflowY === 'scroll') return node
    node = node.parentElement
  }
  return null
}

function SparklesIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2l1.9 5.7L19.6 9.6l-5.7 1.9L12 17.2l-1.9-5.7L4.4 9.6l5.7-1.9L12 2z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z" opacity=".7" />
    </svg>
  )
}

function CreateRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-accent active:bg-surface-2" onClick={onClick}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M12 5v14M5 12h14" />
      </svg>
      <span className="truncate">{label}</span>
    </button>
  )
}

function PickerBody({
  onPick,
  onPickSuggested,
  onCreate,
  initialFilter,
  suggestions = NO_SUGGESTIONS,
  suggestionsTitle = 'Suggested for this workout',
  suggestionsHint = 'Based on your history and this workout',
  suggestionsVerb = 'add',
}: {
  onPick: (id: string) => void
  onPickSuggested: (id: string) => void
  onCreate: (name: string) => void
  initialFilter?: Partial<ExerciseFilter>
  suggestions?: readonly ExerciseSuggestion[]
  suggestionsTitle?: string
  suggestionsHint?: string
  suggestionsVerb?: string
}) {
  const { all, byId } = useExercises()
  const workouts = useWorkouts()
  // The body mounts fresh on every open, so the initial filter is read once.
  const [filter, setFilter] = useState<ExerciseFilter>(() => ({ ...EMPTY_FILTER, ...initialFilter }))
  const deferred = useDeferredValue(filter)

  const index = useMemo(() => buildSearchIndex(all), [all])
  const results = useMemo(() => searchExercises(index, deferred), [index, deferred])
  const suggested = useMemo(
    () =>
      suggestions.flatMap((suggestion) => {
        const exercise = byId.get(suggestion.exerciseId)
        return exercise ? [{ suggestion, exercise }] : []
      }),
    [suggestions, byId],
  )
  const suggestedIds = useMemo(() => new Set(suggested.map(({ exercise }) => exercise.id)), [suggested])
  // Recent stays useful without repeating the picks already shown above it.
  const recent = useMemo(
    () =>
      recentExerciseIds(workouts, 8)
        .filter((id) => !suggestedIds.has(id))
        .flatMap((id) => byId.get(id) ?? []),
    [workouts, byId, suggestedIds],
  )

  const active = isFilterActive(deferred)
  const query = filter.query.trim()
  const listKey = JSON.stringify(deferred)
  const barRef = useRef<HTMLDivElement>(null)
  const resultsRef = useRef<HTMLElement>(null)

  // A shorter result list must not stay scrolled away: if its top is above the sticky search, go back up.
  // The first run is skipped so reopening the sheet doesn't fight the scroll position.
  const prevKey = useRef(listKey)
  useEffect(() => {
    if (prevKey.current === listKey) return
    prevKey.current = listKey
    const bar = barRef.current
    const results = resultsRef.current
    if (!bar || !results) return
    const scroller = scrollParent(bar)
    if (!scroller || scroller.scrollTop === 0) return
    if (results.getBoundingClientRect().top >= bar.getBoundingClientRect().bottom) return
    scroller.scrollTop = 0
  }, [listKey])

  return (
    <>
      <div ref={barRef} className="sticky top-0 z-10 border-b border-border/60 bg-surface px-4 py-3">
        <FilterBar value={filter} onChange={setFilter} />
      </div>

      {!active && suggested.length > 0 && (
        <section aria-label="Suggested" className="px-3 pt-3">
          <div className="overflow-hidden rounded-2xl border border-accent/30 bg-accent/[0.06]">
            <div className="flex items-start gap-2 px-3 pt-3 pb-2">
              <span
                aria-hidden
                className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent"
              >
                <SparklesIcon />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <h2 className="text-xs font-semibold tracking-[0.08em] text-accent uppercase">{suggestionsTitle}</h2>
                  <span className="shrink-0 text-xs text-muted">Tap to {suggestionsVerb}</span>
                </div>
                <p className="mt-0.5 text-xs leading-snug text-muted">{suggestionsHint}</p>
              </div>
            </div>
            <ul className="divide-y divide-accent/10 border-t border-accent/10">
              {suggested.map(({ suggestion, exercise }) => (
                <li key={exercise.id}>
                  <button
                    type="button"
                    className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left transition-colors active:bg-accent/10"
                    onClick={() => onPickSuggested(exercise.id)}
                  >
                    <ExerciseThumb exercise={exercise} />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="line-clamp-2 leading-snug font-medium">{exercise.name}</span>
                        {exercise.isCustom && <CustomBadge />}
                      </span>
                      <span className="block truncate text-xs text-muted">{suggestion.reason}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {!active && recent.length > 0 && (
        <section aria-label="Recent">
          <h2 className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-muted">Recent</h2>
          <ExerciseList exercises={recent} onSelect={(e) => onPick(e.id)} />
        </section>
      )}

      {!query && <CreateRow label="Create custom exercise" onClick={() => onCreate('')} />}

      <section ref={resultsRef} aria-label="Exercises">
        {!active && (
          <h2 className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-muted">All exercises</h2>
        )}
        {results.length === 0 ? (
          <EmptyState title="No exercises match">Try fewer words or clear the filters.</EmptyState>
        ) : (
          <ExerciseList key={listKey} exercises={results} grouped={!active} onSelect={(e) => onPick(e.id)} />
        )}
        {query && <CreateRow label={`Create “${query}”`} onClick={() => onCreate(query)} />}
      </section>
    </>
  )
}
