import { useDeferredValue, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Button, EmptyState, Page, PageHeader } from '../components/ui'
import { useExercises } from '../data/hooks'
import { CustomExerciseSheet } from '../features/exercises/CustomExerciseSheet'
import { ExerciseList } from '../features/exercises/ExerciseList'
import { FilterBar } from '../features/exercises/FilterBar'
import { buildSearchIndex, EMPTY_FILTER, isFilterActive, searchExercises, type ExerciseFilter } from '../features/exercises/search'
import { paths } from '../paths'

// Kept across visits so going to an exercise's detail page and back doesn't lose the search.
let lastFilter: ExerciseFilter = EMPTY_FILTER

/**
 * /exercises — library browser + custom exercises.
 * `?new` (optionally `?new=<name>`) opens the create form; `?edit=<custom id>` opens the edit form,
 * so other screens can link straight to them.
 */
export default function Exercises() {
  const { all, byId } = useExercises()
  const [params, setParams] = useSearchParams()
  const [filter, setFilterState] = useState(lastFilter)
  const setFilter = (f: ExerciseFilter) => {
    lastFilter = f
    setFilterState(f)
  }
  const deferred = useDeferredValue(filter)

  const index = useMemo(() => buildSearchIndex(all), [all])
  const results = useMemo(() => searchExercises(index, deferred), [index, deferred])
  const customCount = useMemo(() => all.filter((e) => e.isCustom).length, [all])
  const active = isFilterActive(deferred)
  const query = filter.query.trim()

  const editId = params.get('edit')
  const editingCandidate = editId ? byId.get(editId) : undefined
  const editing = editingCandidate?.isCustom ? editingCandidate : undefined
  const creating = params.has('new')
  const close = () => setParams({}, { replace: true })
  const openNew = (name = '') => setParams({ new: name }, { replace: true })

  return (
    <>
      <PageHeader
        title="Exercises"
        actions={
          <Button variant="primary" onClick={() => openNew()}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            New
          </Button>
        }
      />
      <Page>
        <FilterBar value={filter} onChange={setFilter} defaultExpanded />
        <div className="mt-3 text-xs text-muted" aria-live="polite">
          {active ? `${results.length} of ${all.length} exercises` : `${all.length} exercises`}
          {customCount > 0 && ` · ${customCount} custom`}
        </div>
        <div className="-mx-4 mt-1">
          {results.length === 0 ? (
            <EmptyState title="No exercises match">
              <div className="flex flex-col items-center gap-3">
                <span>Try fewer words or clear the filters.</span>
                {query && <Button onClick={() => openNew(query)}>Create “{query}”</Button>}
              </div>
            </EmptyState>
          ) : (
            <ExerciseList
              key={JSON.stringify(deferred)}
              exercises={results}
              grouped={!deferred.query.trim()}
              linkTo={(e) => paths.exercise(e.id)}
              onEdit={(e) => setParams({ edit: e.id }, { replace: true })}
            />
          )}
        </div>
      </Page>

      <CustomExerciseSheet
        open={creating || !!editing}
        exercise={editing}
        initialName={params.get('new') ?? ''}
        onClose={close}
      />
    </>
  )
}
