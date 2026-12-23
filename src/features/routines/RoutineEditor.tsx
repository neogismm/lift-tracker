import { useCallback, useReducer, useState } from 'react'
import { ExercisePicker } from '../../components/ExercisePicker'
import { Button, Page, PageHeader, TextInput } from '../../components/ui'
import { store, useData, useExercises } from '../../data/hooks'
import { newId } from '../../domain/ids'
import { MAX_NAME_LENGTH, type Routine, type RoutineDay } from '../../domain/types'
import { UndoToast } from '../workout/UndoToast'
import { useUndoNotice } from '../workout/useUndoNotice'
import { Badge, ConfirmSheet, Icon } from './bits'
import { DayCard } from './DayCard'
import { DragGhost } from './DragGhost'
import { newRoutineExercise, nextDayName, routineReducer, sanitizeRoutine } from './routineModel'
import { reorderSlots } from './reorder'
import { usePointerReorder } from './usePointerReorder'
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
  const undo = useUndoNotice(routine)
  const isActive = settings.activeRoutineId === routine.id
  // Days that existed when the editor opened must not animate in (the screen already fades in).
  const [initialDayIds] = useState(() => new Set(initial.days.map((d) => d.id)))
  const dayReorder = usePointerReorder(routine.days.length, (from, to) => {
    const day = routine.days[from]
    if (day) dispatch({ type: 'moveDay', dayId: day.id, delta: to - from })
  })
  const daySlots = dayReorder.drag
    ? reorderSlots(routine.days.length, dayReorder.drag.itemIndex, dayReorder.drag.targetIndex)
    : null
  const draggedDay = dayReorder.drag ? routine.days[dayReorder.drag.itemIndex] : undefined

  const closePicker = useCallback(() => setPickerDayId(null), [])
  const toggleRow = useCallback((rowId: string) => setExpandedRow((cur) => (cur === rowId ? null : rowId)), [])

  function addExercise(exerciseId: string) {
    if (!pickerDayId) return
    const exercise = byId.get(exerciseId)
    dispatch({ type: 'addExercise', dayId: pickerDayId, exercise: newRoutineExercise({ id: exerciseId, kind: exercise?.kind }, settings) })
  }

  function removeExercise(day: RoutineDay, rowId: string) {
    const index = day.exercises.findIndex((e) => e.id === rowId)
    const exercise = day.exercises[index]
    if (!exercise) return
    dispatch({ type: 'removeExercise', dayId: day.id, rowId })
    undo.show(
      `${byId.get(exercise.exerciseId)?.name ?? 'Exercise'} removed`,
      () => dispatch({ type: 'addExercise', dayId: day.id, exercise, index }),
      { keep: true, applies: (r) => r.days.some((d) => d.id === day.id) },
    )
  }

  function deleteDay(day: RoutineDay) {
    if (day.exercises.length === 0) dispatch({ type: 'removeDay', dayId: day.id })
    else setDayToDelete(day)
  }

  function renderDay(i: number) {
    const day = routine.days[i]
    return (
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
        onRemoveExercise={(rowId) => removeExercise(day, rowId)}
        onDelete={() => deleteDay(day)}
        onDragStart={(event) => dayReorder.beginDrag(event, i)}
        animateIn={!initialDayIds.has(day.id)}
        dispatch={dispatch}
      />
    )
  }

  return (
    <>
      <PageHeader title={routine.name.trim() || 'Routine'} back actions={<SaveIndicator status={status} />} />
      <Page className="flex flex-col gap-3">
        <div className="flex flex-col gap-2">
          <TextInput
            aria-label="Routine name"
            placeholder="Routine name"
            maxLength={MAX_NAME_LENGTH}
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

        <div ref={dayReorder.setContainer} className="flex flex-col gap-3">
          {daySlots
            ? daySlots.map((slot) =>
                slot.kind === 'gap' ? (
                  <div
                    key="gap"
                    aria-hidden
                    className="rounded-xl border border-dashed border-accent/50 bg-accent/5"
                    style={{ height: dayReorder.drag?.height }}
                  />
                ) : (
                  renderDay(slot.index)
                ),
              )
            : routine.days.map((_, i) => renderDay(i))}
        </div>

        {routine.days.length === 0 && <p className="py-6 text-center text-sm text-muted">No days yet. Add one to start building.</p>}

        <Button
          size="lg"
          className="w-full border border-dashed border-border bg-transparent"
          onClick={() => dispatch({ type: 'addDay', day: { id: newId(), name: nextDayName(routine), exercises: [] } })}
        >
          <Icon name="plus" /> Add day
        </Button>
      </Page>

      {draggedDay && dayReorder.drag && (
        <DragGhost drag={dayReorder.drag}>
          <div className="truncate text-sm font-semibold">{draggedDay.name.trim() || `Day ${dayReorder.drag.itemIndex + 1}`}</div>
          <div className="text-xs text-muted">
            {draggedDay.exercises.length} {draggedDay.exercises.length === 1 ? 'exercise' : 'exercises'}
          </div>
        </DragGhost>
      )}

      <ExercisePicker
        open={pickerDayId != null}
        onClose={closePicker}
        onSelect={addExercise}
        title={`Add to ${routine.days.find((d) => d.id === pickerDayId)?.name.trim() || 'day'}`}
      />
      <ConfirmSheet
        open={dayToDelete != null}
        title={`Delete “${dayToDelete?.name.trim() || 'day'}”?`}
        message={`Its ${dayToDelete?.exercises.length === 1 ? 'exercise' : `${dayToDelete?.exercises.length} exercises`} will be removed from this routine. Past workouts keep their data.`}
        onConfirm={() => dayToDelete && dispatch({ type: 'removeDay', dayId: dayToDelete.id })}
        onClose={() => setDayToDelete(null)}
      />
      <UndoToast notice={undo.notice} onDismiss={undo.dismiss} />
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
