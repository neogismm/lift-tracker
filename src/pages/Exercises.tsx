import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Button, EmptyState, Page, PageHeader } from '../components/ui'
import { useExercises } from '../data/hooks'
import type { Exercise } from '../domain/types'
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
  const navigate = useNavigate()
  const [params, setSearchParams] = useSearchParams()
  // The form opens over the list, which must not move behind it.
  const setParams = (next: Record<string, string>) => setSearchParams(next, { replace: true, preventScrollReset: true })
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

  // Refining a search while scrolled down must reveal the new (shorter) list, not leave it off-screen.
  // Back to the top so the sticky search, the filters and the start of the list are all in view.
  const listKey = JSON.stringify(deferred)
  const searchRow = useRef<HTMLDivElement>(null)
  const resultsRef = useRef<HTMLDivElement>(null)
  const prevKey = useRef(listKey)
  useEffect(() => {
    if (prevKey.current === listKey) return
    prevKey.current = listKey
    const row = searchRow.current
    const list = resultsRef.current
    if (!row || !list) return
    if (list.getBoundingClientRect().top >= row.getBoundingClientRect().bottom) return
    window.scrollTo({ top: 0 })
  }, [listKey])

  const editId = params.get('edit')
  const editingCandidate = editId ? byId.get(editId) : undefined
  const editing = editingCandidate?.isCustom ? editingCandidate : undefined
  const creating = params.has('new')
  const close = () => setParams({})
  const openNew = (name = '') => setParams({ new: name })
  /** On to the new exercise's page; Back from there returns to the list, not to the form. */
  async function openCreated(exercise: Exercise) {
    setFilter(EMPTY_FILTER)
    await navigate(paths.exercises(), { replace: true })
    await navigate(paths.exercise(exercise.id))
  }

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
        <FilterBar value={filter} onChange={setFilter} defaultExpanded stickySearch searchRowRef={searchRow} />
        <div className="mt-3 text-xs text-muted" aria-live="polite">
          {active ? `${results.length} of ${all.length} exercises` : `${all.length} exercises`}
          {customCount > 0 && ` · ${customCount} custom`}
        </div>
        <div ref={resultsRef} className="-mx-4 mt-1">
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
              onEdit={(e) => setParams({ edit: e.id })}
            />
          )}
        </div>
      </Page>

      <CustomExerciseSheet
        open={creating || !!editing}
        exercise={editing}
        initialName={params.get('new') ?? ''}
        onClose={close}
        onSaved={editing ? close : (e) => void openCreated(e)}
      />
    </>
  )
}
