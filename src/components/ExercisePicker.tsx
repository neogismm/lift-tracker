// CONTRACT (owned by T2): props are fixed; T2 upgrades the internals
// (muscle/equipment filters, recent exercises, create-custom shortcut).
import { useDeferredValue, useMemo, useState } from 'react'
import { useExercises, useWorkouts } from '../data/hooks'
import { CustomExerciseForm } from '../features/exercises/CustomExerciseForm'
import { ExerciseList } from '../features/exercises/ExerciseList'
import { FilterBar } from '../features/exercises/FilterBar'
import { buildSearchIndex, EMPTY_FILTER, isFilterActive, searchExercises, type ExerciseFilter } from '../features/exercises/search'
import { recentExerciseIds } from '../features/exercises/usage'
import { EmptyState, Sheet } from './ui'

export interface ExercisePickerProps {
  open: boolean
  onClose: () => void
  onSelect: (exerciseId: string) => void
  title?: string
}

export function ExercisePicker(props: ExercisePickerProps) {
  return <PickerSheet {...props} />
}

function PickerSheet({ open, onClose, onSelect, title = 'Add exercise' }: ExercisePickerProps) {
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

  return (
    <Sheet open={open} onClose={onClose} title={creating ? 'New exercise' : title}>
      {open &&
        (creating ? (
          <CustomExerciseForm initialName={creating.name} onCancel={() => setCreating(null)} onSaved={(e) => pick(e.id)} />
        ) : (
          <PickerBody onPick={pick} onCreate={(name) => setCreating({ name })} />
        ))}
    </Sheet>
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

function PickerBody({ onPick, onCreate }: { onPick: (id: string) => void; onCreate: (name: string) => void }) {
  const { all, byId } = useExercises()
  const workouts = useWorkouts()
  const [filter, setFilter] = useState<ExerciseFilter>(EMPTY_FILTER)
  const deferred = useDeferredValue(filter)

  const index = useMemo(() => buildSearchIndex(all), [all])
  const results = useMemo(() => searchExercises(index, deferred), [index, deferred])
  const recent = useMemo(
    () => recentExerciseIds(workouts, 8).flatMap((id) => byId.get(id) ?? []),
    [workouts, byId],
  )

  const active = isFilterActive(deferred)
  const query = filter.query.trim()
  const listKey = JSON.stringify(deferred)

  return (
    <>
      <div className="sticky top-0 z-10 border-b border-border/60 bg-surface px-4 py-3">
        <FilterBar value={filter} onChange={setFilter} autoFocus />
      </div>

      {!active && recent.length > 0 && (
        <section aria-label="Recent">
          <h2 className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-muted">Recent</h2>
          <ExerciseList exercises={recent} onSelect={(e) => onPick(e.id)} />
        </section>
      )}

      {!query && <CreateRow label="Create custom exercise" onClick={() => onCreate('')} />}

      <section aria-label="Exercises">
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
