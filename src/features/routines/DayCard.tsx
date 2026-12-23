import { useState, type Dispatch, type PointerEvent as ReactPointerEvent } from 'react'
import { Button } from '../../components/ui'
import { MAX_NAME_LENGTH, type Exercise, type ExerciseKind, type ExerciseMeta, type RoutineDay, type Settings } from '../../domain/types'
import { DragHandle, Icon, IconButton } from './bits'
import { DragGhost } from './DragGhost'
import { ExerciseRow } from './ExerciseRow'
import { prescriptionLabel, type RoutineAction } from './routineModel'
import { reorderSlots } from './reorder'
import { usePointerReorder } from './usePointerReorder'

export function DayCard({
  day,
  index,
  count,
  settings,
  exercisesById,
  exerciseMeta,
  expandedRow,
  onToggleRow,
  onAddExercise,
  onRemoveExercise,
  onDelete,
  onDragStart,
  animateIn,
  dispatch,
}: {
  day: RoutineDay
  index: number
  count: number
  settings: Settings
  exercisesById: Map<string, Exercise>
  exerciseMeta: Record<string, ExerciseMeta>
  expandedRow: string | null
  onToggleRow: (rowId: string) => void
  onAddExercise: () => void
  onRemoveExercise: (rowId: string) => void
  onDelete: () => void
  /** Starts pointer drag-to-reorder from this day's handle. */
  onDragStart: (event: ReactPointerEvent<HTMLElement>) => void
  /** The day was added after the editor opened. */
  animateIn?: boolean
  dispatch: Dispatch<RoutineAction>
}) {
  const [name, setName] = useState(day.name)
  // Rows that already existed when this card mounted shouldn't animate in.
  const [initialRowIds] = useState(() => new Set(day.exercises.map((rx) => rx.id)))
  const reorder = usePointerReorder(day.exercises.length, (from, to) => {
    const row = day.exercises[from]
    if (row) dispatch({ type: 'moveExercise', dayId: day.id, rowId: row.id, delta: to - from })
  })
  const slots = reorder.drag ? reorderSlots(day.exercises.length, reorder.drag.itemIndex, reorder.drag.targetIndex) : null
  const dragged = reorder.drag ? day.exercises[reorder.drag.itemIndex] : undefined
  const draggedExercise = dragged ? exercisesById.get(dragged.exerciseId) : undefined
  const draggedKind: ExerciseKind = draggedExercise?.kind ?? 'weight_reps'

  function renderRow(rxIndex: number) {
    const rx = day.exercises[rxIndex]
    return (
      <ExerciseRow
        key={rx.id}
        dayId={day.id}
        rx={rx}
        exercise={exercisesById.get(rx.exerciseId)}
        index={rxIndex}
        count={day.exercises.length}
        settings={settings}
        meta={exerciseMeta[rx.exerciseId]}
        expanded={expandedRow === rx.id}
        onToggle={() => onToggleRow(rx.id)}
        onRemove={() => onRemoveExercise(rx.id)}
        onDragStart={(event) => reorder.beginDrag(event, rxIndex)}
        animateIn={!initialRowIds.has(rx.id)}
        dispatch={dispatch}
      />
    )
  }

  return (
    <section
      aria-label={`Day ${index + 1}`}
      data-reorder-item
      className={`rounded-xl border border-border/60 bg-surface p-3 ${animateIn ? 'animate-rise' : ''}`}
    >
      {/* The buttons move to a second line when the name would get too short to read. */}
      <div className="flex flex-wrap items-center gap-x-1">
        <DragHandle onDragStart={onDragStart} />
        <input
          aria-label={`Day ${index + 1} name`}
          enterKeyHint="done"
          className="h-11 min-w-32 flex-1 rounded-lg border border-transparent bg-transparent px-2 text-base font-semibold text-text placeholder:text-muted focus:border-accent focus:bg-surface-2 focus:outline-none"
          placeholder={`Day ${index + 1}`}
          maxLength={MAX_NAME_LENGTH}
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            dispatch({ type: 'renameDay', dayId: day.id, name: e.target.value })
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
        <div className="ml-auto flex gap-1">
          <IconButton label="Move day up" disabled={index === 0} onClick={() => dispatch({ type: 'moveDay', dayId: day.id, delta: -1 })}>
            <Icon name="up" />
          </IconButton>
          <IconButton label="Move day down" disabled={index === count - 1} onClick={() => dispatch({ type: 'moveDay', dayId: day.id, delta: 1 })}>
            <Icon name="down" />
          </IconButton>
          <IconButton label="Delete day" danger onClick={onDelete}>
            <Icon name="trash" />
          </IconButton>
        </div>
      </div>

      {day.exercises.length === 0 ? (
        <p className="px-2 py-3 text-sm text-muted">No exercises yet.</p>
      ) : (
        <ol ref={reorder.setContainer} className="mt-1 divide-y divide-border/40">
          {slots
            ? slots.map((slot) =>
                slot.kind === 'gap' ? (
                  <li
                    key="gap"
                    aria-hidden
                    className="my-1 rounded-lg border border-dashed border-accent/50 bg-accent/5"
                    style={{ height: reorder.drag?.height }}
                  />
                ) : (
                  renderRow(slot.index)
                ),
              )
            : day.exercises.map((_, i) => renderRow(i))}
        </ol>
      )}

      <Button className="mt-2 w-full" onClick={onAddExercise}>
        <Icon name="plus" /> Add exercise
      </Button>

      {dragged && reorder.drag && (
        <DragGhost drag={reorder.drag}>
          <div className="truncate font-medium">{draggedExercise?.name ?? 'Unknown exercise'}</div>
          <div className="truncate text-xs text-muted">{prescriptionLabel(dragged, draggedKind)}</div>
        </DragGhost>
      )}
    </section>
  )
}
