import { useState, type Dispatch } from 'react'
import { Button } from '../../components/ui'
import type { Exercise, ExerciseMeta, RoutineDay, Settings } from '../../domain/types'
import { Icon, IconButton } from './bits'
import { ExerciseRow } from './ExerciseRow'
import type { RoutineAction } from './routineModel'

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
  onDelete,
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
  onDelete: () => void
  /** The day was added after the editor opened. */
  animateIn?: boolean
  dispatch: Dispatch<RoutineAction>
}) {
  const [name, setName] = useState(day.name)
  // Rows that already existed when this card mounted shouldn't animate in.
  const [initialRowIds] = useState(() => new Set(day.exercises.map((rx) => rx.id)))
  return (
    <section aria-label={`Day ${index + 1}`} className={`rounded-xl border border-border/60 bg-surface p-3 ${animateIn ? 'animate-rise' : ''}`}>
      <div className="flex items-center gap-1">
        <input
          aria-label={`Day ${index + 1} name`}
          className="h-10 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 text-base font-semibold text-text placeholder:text-muted focus:border-accent focus:bg-surface-2 focus:outline-none"
          placeholder={`Day ${index + 1}`}
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            dispatch({ type: 'renameDay', dayId: day.id, name: e.target.value })
          }}
        />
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

      {day.exercises.length === 0 ? (
        <p className="px-2 py-3 text-sm text-muted">No exercises yet.</p>
      ) : (
        <ol className="mt-1 divide-y divide-border/40">
          {day.exercises.map((rx, i) => (
            <ExerciseRow
              key={rx.id}
              dayId={day.id}
              rx={rx}
              exercise={exercisesById.get(rx.exerciseId)}
              index={i}
              count={day.exercises.length}
              settings={settings}
              meta={exerciseMeta[rx.exerciseId]}
              expanded={expandedRow === rx.id}
              onToggle={() => onToggleRow(rx.id)}
              animateIn={!initialRowIds.has(rx.id)}
              dispatch={dispatch}
            />
          ))}
        </ol>
      )}

      <Button className="mt-2 w-full" onClick={onAddExercise}>
        <Icon name="plus" /> Add exercise
      </Button>
    </section>
  )
}
