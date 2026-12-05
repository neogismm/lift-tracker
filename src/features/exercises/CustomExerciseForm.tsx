import { useMemo, useState, type ReactNode } from 'react'
import { Button, TextInput } from '../../components/ui'
import { store, useExercises, useRoutines, useWorkouts } from '../../data/hooks'
import { EQUIPMENT, MUSCLES, type Equipment, type Exercise, type ExerciseKind, type Muscle } from '../../domain/types'
import { Chip } from './Chip'
import { buildCustomExercise, draftFrom, guessEquipment, guessKind, type CustomExerciseDraft } from './customExercise'
import { EQUIPMENT_LABEL, KIND_HINT, KIND_LABEL, muscleLabel } from './labels'
import { normalize } from './search'
import { exerciseUsage, withoutExercise } from './usage'

const KINDS: ExerciseKind[] = ['weight_reps', 'bodyweight_reps', 'duration', 'distance']

function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item]
}

function Section({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      {children}
      {hint && <div className="text-xs text-muted">{hint}</div>}
    </fieldset>
  )
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * Create / edit / delete a custom exercise. Saves through store.saveCustomExercise; names are
 * resolved by id everywhere, so renaming updates routines and history automatically.
 */
export function CustomExerciseForm({
  exercise,
  initialName = '',
  onSaved,
  onDeleted,
  onCancel,
}: {
  /** Edit this exercise; omit to create a new one. */
  exercise?: Exercise
  initialName?: string
  onSaved: (exercise: Exercise) => void
  onDeleted?: () => void
  onCancel: () => void
}) {
  const { all } = useExercises()
  const routines = useRoutines()
  const workouts = useWorkouts()
  const [draft, setDraft] = useState<CustomExerciseDraft>(() => draftFrom(exercise, initialName))
  // Fields the user picked explicitly; untouched ones follow guesses from the name / equipment.
  const [touched, setTouched] = useState({ kind: !!exercise, equipment: !!exercise, perHand: !!exercise })
  const [showSecondary, setShowSecondary] = useState(draft.secondaryMuscles.length > 0)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const usage = useMemo(
    () => (exercise ? exerciseUsage(exercise.id, routines, workouts) : undefined),
    [exercise, routines, workouts],
  )

  const trimmed = draft.name.trim()
  const duplicate = useMemo(() => {
    const key = normalize(trimmed)
    return key ? all.find((e) => e.id !== exercise?.id && normalize(e.name) === key) : undefined
  }, [all, exercise?.id, trimmed])

  function withEquipment(d: CustomExerciseDraft, equipment: Equipment, t = touched): CustomExerciseDraft {
    return {
      ...d,
      equipment,
      kind: t.kind ? d.kind : guessKind(equipment),
      perHand: t.perHand ? d.perHand : equipment === 'dumbbell',
    }
  }

  function setName(name: string) {
    setDraft((d) => {
      const guess = touched.equipment ? undefined : guessEquipment(name)
      return guess ? withEquipment({ ...d, name }, guess) : { ...d, name }
    })
  }

  function save() {
    if (!trimmed) return
    const saved = buildCustomExercise(draft, exercise)
    store.saveCustomExercise(saved)
    onSaved(saved)
  }

  function remove() {
    if (!exercise) return
    // Routines are templates: drop the exercise from them. Logged workouts are history: untouched.
    for (const r of usage?.routines ?? []) store.saveRoutine(withoutExercise(r, exercise.id))
    store.deleteCustomExercise(exercise.id)
    onDeleted?.()
  }

  if (confirmDelete && exercise) {
    return (
      <div className="flex flex-col gap-4 p-4">
        <div className="font-medium">Delete “{exercise.name}”?</div>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted">
          {usage && usage.routines.length > 0 ? (
            <li>
              It will be removed from {plural(usage.routines.length, 'routine')}: {usage.routines.map((r) => r.name).join(', ')}.
            </li>
          ) : (
            <li>It isn't used in any routine.</li>
          )}
          {usage && usage.workouts > 0 ? (
            <li>
              Sets logged in {plural(usage.workouts, 'workout')} are kept, but will no longer show this exercise's name.
              Consider renaming it instead.
            </li>
          ) : (
            <li>It hasn't been logged in any workout.</li>
          )}
          <li>This can't be undone.</li>
        </ul>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setConfirmDelete(false)}>
            Cancel
          </Button>
          <Button className="flex-1" variant="danger" onClick={remove}>
            Delete
          </Button>
        </div>
      </div>
    )
  }

  const kindChanged = exercise && draft.kind !== exercise.kind && (usage?.workouts ?? 0) > 0

  return (
    <form
      className="flex flex-col"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="flex flex-col gap-5 p-4">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">Name</span>
          <TextInput
            autoFocus={!exercise}
            enterKeyHint="done"
            placeholder="e.g. Cable Y-Raise"
            value={draft.name}
            onChange={(e) => setName(e.target.value)}
            // Enter dismisses the keyboard; the Create/Save button submits.
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                e.currentTarget.blur()
              }
            }}
            aria-invalid={!trimmed}
          />
          {duplicate && (
            <span className="text-xs text-warning">
              “{duplicate.name}” already exists{duplicate.isCustom ? ' in your exercises' : ' in the library'}.
            </span>
          )}
        </label>

        <Section label="Logged as" hint={kindChanged ? 'Sets you already logged keep their values.' : undefined}>
          <div className="grid grid-cols-2 gap-2">
            {KINDS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={draft.kind === k}
                onClick={() => {
                  setTouched((t) => ({ ...t, kind: true }))
                  setDraft((d) => ({ ...d, kind: k }))
                }}
                className={`flex min-h-14 flex-col items-start justify-center rounded-lg border px-3 py-2 text-left ${
                  draft.kind === k ? 'border-accent bg-accent/10' : 'border-border bg-surface-2 active:bg-border'
                }`}
              >
                <span className={`text-sm ${draft.kind === k ? 'font-medium text-accent' : ''}`}>{KIND_LABEL[k]}</span>
                <span className="text-xs text-muted">{KIND_HINT[k]}</span>
              </button>
            ))}
          </div>
        </Section>

        <Section label="Equipment">
          <div className="flex flex-wrap gap-2">
            {EQUIPMENT.map((eq) => (
              <Chip
                key={eq}
                selected={draft.equipment === eq}
                onClick={() => {
                  const t = { ...touched, equipment: true }
                  setTouched(t)
                  setDraft((d) => withEquipment(d, eq, t))
                }}
              >
                {EQUIPMENT_LABEL[eq]}
              </Chip>
            ))}
          </div>
        </Section>

        {draft.kind === 'weight_reps' && (
          <button
            type="button"
            role="switch"
            aria-checked={draft.perHand}
            onClick={() => {
              setTouched((t) => ({ ...t, perHand: true }))
              setDraft((d) => ({ ...d, perHand: !d.perHand }))
            }}
            className="flex items-center gap-3 rounded-lg border border-border bg-surface-2 px-3 py-2.5 text-left"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">Weight is per hand</span>
              <span className="block text-xs text-muted">Log one dumbbell's weight; volume counts both.</span>
            </span>
            <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${draft.perHand ? 'bg-accent' : 'bg-border'}`}>
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-text transition-all ${draft.perHand ? 'left-[22px]' : 'left-0.5'}`}
              />
            </span>
          </button>
        )}

        <Section label="Primary muscles">
          <div className="flex flex-wrap gap-2">
            {MUSCLES.map((m: Muscle) => (
              <Chip
                key={m}
                selected={draft.primaryMuscles.includes(m)}
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    primaryMuscles: toggle(d.primaryMuscles, m),
                    secondaryMuscles: d.secondaryMuscles.filter((x) => x !== m),
                  }))
                }
              >
                {muscleLabel(m)}
              </Chip>
            ))}
          </div>
        </Section>

        {showSecondary ? (
          <Section label="Secondary muscles">
            <div className="flex flex-wrap gap-2">
              {MUSCLES.filter((m) => !draft.primaryMuscles.includes(m)).map((m) => (
                <Chip
                  key={m}
                  selected={draft.secondaryMuscles.includes(m)}
                  onClick={() => setDraft((d) => ({ ...d, secondaryMuscles: toggle(d.secondaryMuscles, m) }))}
                >
                  {muscleLabel(m)}
                </Chip>
              ))}
            </div>
          </Section>
        ) : (
          <button type="button" className="self-start py-2 text-sm text-muted underline underline-offset-2" onClick={() => setShowSecondary(true)}>
            + Secondary muscles (optional)
          </button>
        )}

        {exercise && (
          <Button variant="danger" className="self-start" onClick={() => setConfirmDelete(true)}>
            Delete exercise
          </Button>
        )}
      </div>

      <div className="sticky bottom-0 flex gap-2 border-t border-border/60 bg-surface p-3">
        <Button className="flex-1" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" className="flex-1" disabled={!trimmed}>
          {exercise ? 'Save' : 'Create'}
        </Button>
      </div>
    </form>
  )
}
