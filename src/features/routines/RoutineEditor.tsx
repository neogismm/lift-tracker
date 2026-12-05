import { useCallback, useReducer, useState } from 'react'
import { ExercisePicker } from '../../components/ExercisePicker'
import { Button, Page, PageHeader, TextInput } from '../../components/ui'
import { store, useData, useExercises } from '../../data/hooks'
import { newId } from '../../domain/ids'
import type { Routine, RoutineDay } from '../../domain/types'
import { Badge, ConfirmSheet, Icon } from './bits'
import { DayCard } from './DayCard'
import { newRoutineExercise, nextDayName, routineReducer, sanitizeRoutine } from './routineModel'
import { useAutosave, type SaveStatus } from './useAutosave'

const saveRoutine = (r: Routine) => store.saveRoutine(sanitizeRoutine(r))

/** Edits a copy of the routine locally and autosaves it (debounced). Mount with key={routine.id}. */
export function RoutineEditor({ initial }: { initial: Routine }) {
  const [routine, dispatch] = useReducer(routineReducer, initial)
  const status = useAutosave(routine, saveRoutine)
  const { settings, exerciseMeta } = useData()
  const { byId } = useExercises()
  const [name, setName] = useState(routine.name)
  const [pickerDayId, setPickerDayId] = useState<string | null>(null)
  const [expandedRow, setExpandedRow] = useState<string | null>(null)
  const [dayToDelete, setDayToDelete] = useState<RoutineDay | null>(null)
  const isActive = settings.activeRoutineId === routine.id
  // Days that existed when the editor opened must not animate in (the screen already fades in).
  const [initialDayIds] = useState(() => new Set(initial.days.map((d) => d.id)))

  const closePicker = useCallback(() => setPickerDayId(null), [])
  const toggleRow = useCallback((rowId: string) => setExpandedRow((cur) => (cur === rowId ? null : rowId)), [])

  function addExercise(exerciseId: string) {
    if (!pickerDayId) return
    const exercise = byId.get(exerciseId)
    dispatch({ type: 'addExercise', dayId: pickerDayId, exercise: newRoutineExercise({ id: exerciseId, kind: exercise?.kind }, settings) })
  }

  function deleteDay(day: RoutineDay) {
    if (day.exercises.length === 0) dispatch({ type: 'removeDay', dayId: day.id })
    else setDayToDelete(day)
  }

  return (
    <>
      <PageHeader title={routine.name.trim() || 'Routine'} back actions={<SaveIndicator status={status} />} />
      <Page className="flex flex-col gap-3">
        <div className="flex flex-col gap-2">
          <TextInput
            aria-label="Routine name"
            placeholder="Routine name"
            className="text-base font-semibold"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              dispatch({ type: 'rename', name: e.target.value })
            }}
          />
          <div className="flex min-h-10 flex-wrap items-center gap-2 text-sm text-muted">
            {routine.archived && <Badge tone="muted">Archived</Badge>}
            {isActive ? (
              <Badge>Active</Badge>
            ) : (
              !routine.archived && (
                <Button size="md" variant="ghost" className="-ml-2 text-accent" onClick={() => store.updateSettings({ activeRoutineId: routine.id })}>
                  Set as active
                </Button>
              )
            )}
          </div>
        </div>

        {routine.days.map((day, i) => (
          <DayCard
            key={day.id}
            day={day}
            index={i}
            count={routine.days.length}
            settings={settings}
            exercisesById={byId}
            exerciseMeta={exerciseMeta}
            expandedRow={expandedRow}
            onToggleRow={toggleRow}
            onAddExercise={() => setPickerDayId(day.id)}
            onDelete={() => deleteDay(day)}
            animateIn={!initialDayIds.has(day.id)}
            dispatch={dispatch}
          />
        ))}

        {routine.days.length === 0 && <p className="py-6 text-center text-sm text-muted">No days yet. Add one to start building.</p>}

        <Button
          size="lg"
          className="w-full border border-dashed border-border bg-transparent"
          onClick={() => dispatch({ type: 'addDay', day: { id: newId(), name: nextDayName(routine), exercises: [] } })}
        >
          <Icon name="plus" /> Add day
        </Button>
      </Page>

      <ExercisePicker
        open={pickerDayId != null}
        onClose={closePicker}
        onSelect={addExercise}
        title={`Add to ${routine.days.find((d) => d.id === pickerDayId)?.name.trim() || 'day'}`}
      />
      <ConfirmSheet
        open={dayToDelete != null}
        title={`Delete “${dayToDelete?.name.trim() || 'day'}”?`}
        message={`Its ${dayToDelete?.exercises.length} exercise(s) will be removed from this routine. Past workouts keep their data.`}
        onConfirm={() => dayToDelete && dispatch({ type: 'removeDay', dayId: dayToDelete.id })}
        onClose={() => setDayToDelete(null)}
      />
    </>
  )
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  return (
    // Fixed width so the header doesn't shift between the two labels; keyed so the swap fades.
    <span role="status" className={`min-w-14 text-right text-xs ${status === 'saved' ? 'text-muted' : 'text-warning'}`}>
      <span key={status} className="animate-fade-in">
        {status === 'saved' ? 'Saved' : 'Saving…'}
      </span>
    </span>
  )
}
