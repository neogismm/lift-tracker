import { Button, Card } from '../../components/ui'
import type { PersonalRecord } from '../../domain/analytics'
import type { Exercise, Unit, Workout } from '../../domain/types'
import { displayWeight, formatDuration } from '../../domain/units'
import { PR_LABEL, formatPRValue, formatPrevious, summarizeWorkout } from './logic'

export function WorkoutSummary({
  workout,
  prs,
  unit,
  exercisesById,
  onDone,
}: {
  workout: Workout
  prs: PersonalRecord[]
  unit: Unit
  exercisesById: Map<string, Exercise>
  onDone: () => void
}) {
  const s = summarizeWorkout(workout, exercisesById)
  const name = (id: string) => exercisesById.get(id)?.name ?? 'Unknown exercise'

  return (
    <main className="pt-safe pb-safe mx-auto flex min-h-dvh max-w-2xl flex-col gap-4 px-4 py-6">
      <div className="flex flex-col items-center gap-2 pt-4 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-ink">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5L20 7" />
          </svg>
        </div>
        <h1 className="text-xl font-semibold">Workout complete</h1>
        <div className="text-sm text-muted">
          {workout.name} · {new Date(workout.startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Duration" value={formatDuration(s.durationMs / 1000)} />
        <Stat label="Sets" value={String(s.sets)} />
        <Stat label={`Volume (${unit})`} value={Math.round(displayWeight(s.volumeKg, unit)).toLocaleString()} />
      </div>

      {prs.length > 0 && (
        <Card>
          <div className="mb-2 font-semibold text-warning">
            {prs.length === 1 ? 'New personal record' : `${prs.length} new personal records`}
          </div>
          <ul className="flex flex-col gap-2">
            {prs.map((pr, i) => (
              <li key={`${pr.exerciseId}-${pr.kind}-${i}`} className="text-sm">
                <div className="font-medium">{name(pr.exerciseId)}</div>
                <div className="text-muted">
                  {PR_LABEL[pr.kind]}: <span className="text-text">{formatPRValue(pr.kind, pr.value, unit)}</span>
                  {pr.previous != null && <> (was {formatPRValue(pr.kind, pr.previous, unit)})</>}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {workout.exercises.length > 0 && (
        <Card>
          <ul className="flex flex-col gap-2">
            {workout.exercises.map((e) => {
              const ex = exercisesById.get(e.exerciseId)
              const done = e.sets.filter((x) => x.done && x.type !== 'warmup')
              return (
                <li key={e.id} className="text-sm">
                  <div className="font-medium">{name(e.exerciseId)}</div>
                  <div className="text-muted">
                    {ex ? done.map((x) => formatPrevious(x, ex.kind, unit)).join(', ') || '—' : `${done.length} sets`}
                    {ex?.kind === 'weight_reps' && done.length > 0 && ` · ${unit}${ex.perHand ? ' / hand' : ''}`}
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      <div className="mt-auto pt-2">
        <Button variant="primary" size="lg" className="w-full" onClick={onDone}>
          Done
        </Button>
      </div>
    </main>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border/60 bg-surface px-2 py-3 text-center">
      <div className="truncate text-lg font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  )
}
