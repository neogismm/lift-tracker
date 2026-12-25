import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, EmptyState, Page, PageHeader, Sheet } from '../../components/ui'
import { store, useData } from '../../data/hooks'
import { nextRoutineDay } from '../../domain/rotation'
import type { Routine } from '../../domain/types'
import { paths } from '../../paths'
import { Badge, ConfirmSheet, Icon } from './bits'
import { DraftOffer } from './DraftOffer'
import { draftHint } from './draftText'
import { duplicateRoutine, exerciseCount, needsActiveRoutine } from './routineModel'
import { useRoutineDraft } from './useRoutineDraft'

export function RoutineList() {
  const navigate = useNavigate()
  const { routines, settings, workouts } = useData()
  const [showArchived, setShowArchived] = useState(false)
  const [menuFor, setMenuFor] = useState<Routine | null>(null)
  const [toDelete, setToDelete] = useState<Routine | null>(null)

  const { current, archived } = useMemo(() => {
    const current = routines.filter((r) => !r.archived)
    // Active routine first, the rest keep the store's name order.
    current.sort((a, b) => Number(b.id === settings.activeRoutineId) - Number(a.id === settings.activeRoutineId))
    return { current, archived: routines.filter((r) => r.archived) }
  }, [routines, settings.activeRoutineId])

  // Untouched templates have no exercises, so they don't count as something to train with.
  const { draft: offer, workoutsLeft } = useRoutineDraft(current.every((r) => exerciseCount(r) === 0))

  const clearActiveIf = (r: Routine) => {
    if (settings.activeRoutineId === r.id) store.updateSettings({ activeRoutineId: undefined })
  }

  const actions = {
    setActive: (r: Routine) => store.updateSettings({ activeRoutineId: r.id }),
    duplicate: (r: Routine) => {
      const copy = duplicateRoutine(r)
      store.saveRoutine(copy)
      if (needsActiveRoutine(settings, routines)) store.updateSettings({ activeRoutineId: copy.id })
    },
    archive: (r: Routine) => {
      store.saveRoutine({ ...r, archived: true })
      clearActiveIf(r)
    },
    unarchive: (r: Routine) => {
      const { archived: _archived, ...rest } = r
      store.saveRoutine(rest)
      if (needsActiveRoutine(settings, routines)) store.updateSettings({ activeRoutineId: r.id })
    },
    delete: (r: Routine) => {
      store.deleteRoutine(r.id)
      clearActiveIf(r)
    },
  }

  const newButton = (
    <Button variant="primary" onClick={() => navigate(paths.routine('new'))}>
      <Icon name="plus" /> New
    </Button>
  )

  return (
    <>
      <PageHeader title="Routines" actions={newButton} />
      <Page className="flex flex-col gap-3">
        {offer && <DraftOffer draft={offer} />}
        {offer && current.length === 0 && (
          <Button size="lg" className="w-full" onClick={() => navigate(paths.routine('new'))}>
            Start from a template
          </Button>
        )}
        {!offer && current.length === 0 && (
          <EmptyState title={archived.length ? 'No current routines' : 'No routines yet'}>
            <p>A routine is a few days (like Push / Pull / Legs) done in rotation.</p>
            <Button variant="primary" size="lg" className="mt-4" onClick={() => navigate(paths.routine('new'))}>
              Create routine
            </Button>
            {workoutsLeft > 0 && <p className="mt-4">{draftHint(workoutsLeft)}</p>}
          </EmptyState>
        )}

        {current.map((r) => (
          <RoutineCard
            key={r.id}
            routine={r}
            active={r.id === settings.activeRoutineId}
            nextDayName={r.id === settings.activeRoutineId ? nextRoutineDay(r, workouts)?.name : undefined}
            onMenu={() => setMenuFor(r)}
          />
        ))}

        {archived.length > 0 && (
          <Button variant="ghost" className="self-center text-muted" onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? 'Hide archived' : `Show archived (${archived.length})`}
          </Button>
        )}
        {showArchived && (
          <div className="flex animate-fade-in flex-col gap-3">
            {archived.map((r) => (
              <RoutineCard key={r.id} routine={r} active={false} onMenu={() => setMenuFor(r)} />
            ))}
          </div>
        )}
      </Page>

      <Sheet open={menuFor != null} onClose={() => setMenuFor(null)} title={menuFor?.name}>
        {menuFor && (
          <RoutineActions
            routine={menuFor}
            active={menuFor.id === settings.activeRoutineId}
            onPick={(fn) => {
              setMenuFor(null)
              fn()
            }}
            onEdit={() => navigate(paths.routine(menuFor.id))}
            onSetActive={() => actions.setActive(menuFor)}
            onDuplicate={() => actions.duplicate(menuFor)}
            onArchive={() => (menuFor.archived ? actions.unarchive(menuFor) : actions.archive(menuFor))}
            onDelete={() => setToDelete(menuFor)}
          />
        )}
      </Sheet>

      <ConfirmSheet
        open={toDelete != null}
        title={`Delete “${toDelete?.name}”?`}
        message="The routine is removed for good. Workouts you logged with it keep all their data."
        onConfirm={() => toDelete && actions.delete(toDelete)}
        onClose={() => setToDelete(null)}
      />
    </>
  )
}

function RoutineCard({
  routine,
  active,
  nextDayName,
  onMenu,
}: {
  routine: Routine
  active: boolean
  nextDayName?: string
  onMenu: () => void
}) {
  const n = exerciseCount(routine)
  return (
    <article className={`flex items-stretch rounded-xl border bg-surface ${active ? 'border-accent/50' : 'border-border/60'}`}>
      <Link to={paths.routine(routine.id)} className="flex min-w-0 flex-1 flex-col gap-1 rounded-l-xl p-4 transition-colors active:bg-surface-2">
        <span className="flex flex-wrap items-center gap-x-2">
          <span className="truncate font-semibold">{routine.name}</span>
          {active && <Badge>Active</Badge>}
          {routine.archived && <Badge tone="muted">Archived</Badge>}
        </span>
        <span className="text-sm text-muted">
          {routine.days.length === 0 ? 'No days' : routine.days.map((d) => d.name).join(' · ')}
        </span>
        <span className="text-xs text-muted">
          {routine.days.length} {routine.days.length === 1 ? 'day' : 'days'} · {n} {n === 1 ? 'exercise' : 'exercises'}
        </span>
        {nextDayName && <span className="text-sm font-medium text-accent">Next: {nextDayName}</span>}
      </Link>
      <button
        type="button"
        aria-label={`Actions for ${routine.name}`}
        className="flex w-12 shrink-0 items-center justify-center rounded-r-xl text-muted transition-colors active:bg-surface-2"
        onClick={onMenu}
      >
        <Icon name="more" size={22} />
      </button>
    </article>
  )
}

function RoutineActions({
  routine,
  active,
  onPick,
  onEdit,
  onSetActive,
  onDuplicate,
  onArchive,
  onDelete,
}: {
  routine: Routine
  active: boolean
  onPick: (fn: () => void) => void
  onEdit: () => void
  onSetActive: () => void
  onDuplicate: () => void
  onArchive: () => void
  onDelete: () => void
}) {
  const item = (label: string, fn: () => void, danger = false) => (
    <li>
      <button
        type="button"
        className={`flex h-12 w-full items-center px-4 text-left active:bg-surface-2 ${danger ? 'text-danger' : ''}`}
        onClick={() => onPick(fn)}
      >
        {label}
      </button>
    </li>
  )
  return (
    <ul className="py-1">
      {item('Edit', onEdit)}
      {!active && !routine.archived && item('Set as active', onSetActive)}
      {item('Duplicate', onDuplicate)}
      {item(routine.archived ? 'Unarchive' : 'Archive', onArchive)}
      {item('Delete…', onDelete, true)}
    </ul>
  )
}
