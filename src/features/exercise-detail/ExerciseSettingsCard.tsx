import { useEffect, useRef, useState } from 'react'
import { Button, Card, NumberInput } from '../../components/ui'
import { store, useData, useSettings } from '../../data/hooks'
import type { Exercise, ExerciseMeta } from '../../domain/types'
import { formatNumber } from '../../domain/units'
import { RestTimeSelect } from '../workout/RestTimeSelect'
import { DEFAULT_REST_SECONDS } from '../workout/rest'

const NOTES_DEBOUNCE_MS = 500

/** Notes, weight-step and rest-timer overrides, stored as ExerciseMeta. */
export function ExerciseSettingsCard({ exercise }: { exercise: Exercise }) {
  const meta = useData().exerciseMeta[exercise.id]
  const settings = useSettings()
  const unit = settings.unit

  // Latest meta for merging, so a notes save never clobbers a step change (and vice versa).
  const metaRef = useRef(meta)
  useEffect(() => {
    metaRef.current = meta
  }, [meta])

  const save = (patch: Partial<Omit<ExerciseMeta, 'exerciseId' | 'updatedAt'>>) => {
    const next: ExerciseMeta = { ...metaRef.current, ...patch, exerciseId: exercise.id, updatedAt: Date.now() }
    // Drop cleared fields instead of storing `undefined` (Firestore rejects undefined values).
    for (const k of Object.keys(next) as (keyof ExerciseMeta)[]) if (next[k] === undefined) delete next[k]
    metaRef.current = next
    store.saveExerciseMeta(next)
  }

  // ---- notes ----
  const [notes, setNotes] = useState(meta?.notes ?? '')
  const focused = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pending = useRef<string | undefined>(undefined)

  const flushNotes = () => {
    clearTimeout(timer.current)
    if (pending.current === undefined) return
    const value = pending.current.trim() ? pending.current : undefined
    pending.current = undefined
    if ((metaRef.current?.notes ?? undefined) !== value) save({ notes: value })
  }
  const flushRef = useRef(flushNotes)
  useEffect(() => {
    flushRef.current = flushNotes
  })
  useEffect(() => () => flushRef.current(), []) // save on unmount

  // Pick up changes from elsewhere (other device) when not editing.
  useEffect(() => {
    if (!focused.current && pending.current === undefined) setNotes(meta?.notes ?? '')
  }, [meta?.notes])

  // ---- step ----
  const defaultStep = settings.steps[unit][exercise.equipment]
  const override = meta?.step?.[unit]
  const [stepDraft, setStepDraft] = useState<number | undefined>(override)
  const [seenOverride, setSeenOverride] = useState(override)
  if (override !== seenOverride) {
    // Stored value changed (our commit or another device) → show it.
    setSeenOverride(override)
    setStepDraft(override)
  }

  const commitStep = (value: number | undefined) => {
    const step = { ...metaRef.current?.step }
    if (value == null || !(value >= 0) || value === defaultStep) delete step[unit]
    else step[unit] = value
    setStepDraft(step[unit])
    if (step[unit] === metaRef.current?.step?.[unit]) return
    save({ step: Object.keys(step).length > 0 ? step : undefined })
  }

  const showStep = exercise.kind !== 'distance'
  const perHand = exercise.perHand ? ' per hand' : ''

  return (
    <Card className="space-y-4">
      <div>
        <label htmlFor="exercise-notes" className="mb-1.5 block font-semibold">
          Notes
        </label>
        <textarea
          id="exercise-notes"
          rows={3}
          value={notes}
          placeholder="Seat height, grip, cues…"
          onFocus={() => (focused.current = true)}
          onChange={(e) => {
            setNotes(e.target.value)
            pending.current = e.target.value
            clearTimeout(timer.current)
            timer.current = setTimeout(flushNotes, NOTES_DEBOUNCE_MS)
          }}
          onBlur={() => {
            focused.current = false
            flushNotes()
          }}
          className="block w-full resize-y rounded-lg border border-border bg-surface-2 px-3 py-2 text-text placeholder:text-muted focus:border-accent focus:outline-none"
        />
      </div>

      {showStep && (
        <div>
          <label htmlFor="exercise-step" className="mb-1.5 block font-semibold">
            Weight step
          </label>
          <div className="flex items-center gap-2">
            <div className="relative w-32">
              <NumberInput
                id="exercise-step"
                enterKeyHint="done"
                value={stepDraft}
                onValueChange={setStepDraft}
                onBlur={() => commitStep(stepDraft)}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                placeholder={formatNumber(defaultStep)}
                className="pr-9"
              />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">{unit}</span>
            </div>
            {override != null && (
              <Button variant="ghost" onClick={() => commitStep(undefined)}>
                Use default
              </Button>
            )}
          </div>
          <p className="mt-1.5 text-xs text-muted">
            {override != null
              ? `Overrides the ${exercise.equipment} default of ${formatNumber(defaultStep)} ${unit}.`
              : `Using the ${exercise.equipment} default (${formatNumber(defaultStep)} ${unit}${perHand}).`}{' '}
            Used for suggestions and weight steppers.
          </p>
        </div>
      )}

      <div>
        <label htmlFor="exercise-rest" className="mb-1.5 block font-semibold">
          Rest timer
        </label>
        <RestTimeSelect
          id="exercise-rest"
          value={meta?.restSeconds}
          defaultSeconds={settings.restSeconds ?? DEFAULT_REST_SECONDS}
          onChange={(v) => save({ restSeconds: v })}
        />
        <p className="mt-1.5 text-xs text-muted">Starts when you log a set of this exercise.</p>
      </div>
    </Card>
  )
}
