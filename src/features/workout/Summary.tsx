import { useState } from 'react'
import { Button, Card } from '../../components/ui'
import { prExerciseCount, type PersonalRecord } from '../../domain/analytics'
import type { Exercise, Unit, Workout } from '../../domain/types'
import { displayWeight, formatDuration, formatWhole } from '../../domain/units'
import { isAutoName, type MuscleShare } from '../../domain/workoutName'
import { formatSets } from '../exercise-detail/formatSets'
import { RoutineSyncCard } from '../routine-sync/RoutineSyncCard'
import { ShareWorkoutButton } from '../share/ShareWorkoutButton'
import { PR_LABEL, formatPRValue, groupPRsByExercise, summarizeWorkout } from './logic'
import { NameSuggestionsCard } from './WorkoutName'

/** Small entrance stagger: 60 ms steps, capped so nothing waits long. */
const riseDelay = (step: number) => ({ animationDelay: `${Math.min(step, 5) * 60}ms` })

export function WorkoutSummary({
  workout,
  prs,
  unit,
  exercisesById,
  naming,
  onUpdateWorkout,
  onDone,
}: {
  workout: Workout
  prs: PersonalRecord[]
  unit: Unit
  exercisesById: Map<string, Exercise>
  /** Name suggestions; the card shows only while the workout had an automatic name at finish. */
  naming?: { names: string[]; shares: MuscleShare[]; onPick: (name: string) => void; onCustom: () => void }
  onUpdateWorkout: (fn: (w: Workout) => Workout) => void
  onDone: () => void
}) {
  const s = summarizeWorkout(workout, exercisesById)
  // Decided once, so the card stays put (showing the picked chip) after a rename.
  const [showNaming] = useState(() => isAutoName(workout.name) && (naming?.names.length ?? 0) > 0)
  // The same count as History: exercises with a record, volume on its own doesn't count.
  const prCount = prExerciseCount(prs)
  const name = (id: string) => exercisesById.get(id)?.name ?? 'Unknown exercise'

  return (
    <main className="pt-safe mx-auto flex min-h-dvh max-w-2xl flex-col gap-4 px-4 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
      <div className="flex animate-rise flex-col items-center gap-2 pt-4 text-center">
        <div className="flex h-14 w-14 animate-pop items-center justify-center rounded-full bg-accent text-accent-ink">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5L20 7" />
          </svg>
        </div>
        <h1 className="text-xl font-semibold">Workout complete</h1>
        <div className="text-sm text-muted">
          {workout.name} · {new Date(workout.startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
        </div>
      </div>

      <div className="stat-grid">
        <Stat label="Duration" value={formatDuration(s.durationMs / 1000)} delay={1} />
        <Stat label="Sets" value={String(s.sets)} delay={2} />
        <Stat label={`Volume (${unit})`} value={formatWhole(displayWeight(s.volumeKg, unit))} delay={3} />
      </div>

      {showNaming && naming && (
        <div className="animate-rise" style={riseDelay(4)}>
          <NameSuggestionsCard
            names={naming.names}
            shares={naming.shares}
            current={workout.name}
            onPick={naming.onPick}
            onCustom={naming.onCustom}
          />
        </div>
      )}

      {prs.length > 0 && (
        <div className="animate-rise" style={riseDelay(4)}>
          <Card className="ring-1 ring-warning/30">
            <div className="mb-2 flex items-center gap-1.5 font-semibold text-warning">
              <TrophyIcon />
              <span>{prCount === 0 ? 'Most volume yet' : prCount === 1 ? 'New personal record' : `${prCount} new personal records`}</span>
            </div>
            <ul className="flex flex-col gap-2.5">
              {groupPRsByExercise(prs).map((group) => (
                <li key={group.exerciseId} className="text-sm">
                  <div className="font-medium">{name(group.exerciseId)}</div>
                  <div className="text-muted">
                    {group.prs.map((pr, i) => (
                      <span key={`${pr.kind}-${i}`}>
                        {i > 0 && ' · '}
                        {PR_LABEL[pr.kind]}: <span className="text-text">{formatPRValue(pr.kind, pr.value, unit)}</span>
                        {pr.previous != null && <> (was {formatPRValue(pr.kind, pr.previous, unit)})</>}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      {workout.exercises.length > 0 && (
        <div className="animate-rise" style={riseDelay(5)}>
          <Card>
            <ul className="flex flex-col gap-2">
              {workout.exercises.map((e) => {
                const ex = exercisesById.get(e.exerciseId)
                const done = e.sets.filter((x) => x.done && x.type !== 'warmup')
                const line =
                  done.length === 0
                    ? '—'
                    : ex
                      ? `${formatSets(done, ex, unit)}${ex.perHand ? ' · per hand' : ''}`
                      : `${done.length} sets`
                return (
                  <li key={e.id} className="text-sm">
                    <div className="font-medium">{name(e.exerciseId)}</div>
                    <div className="text-muted">{line}</div>
                  </li>
                )
              })}
            </ul>
          </Card>
        </div>
      )}

      <RoutineSyncCard workout={workout} onUpdateWorkout={onUpdateWorkout} />

      <div className="mt-auto flex flex-col gap-2 pt-2">
        <ShareWorkoutButton workout={workout} prs={prs} />
        <Button variant="primary" size="lg" className="w-full" onClick={onDone}>
          Done
        </Button>
      </div>
    </main>
  )
}

function Stat({ label, value, delay }: { label: string; value: string; delay: number }) {
  return (
    <div className="animate-rise rounded-xl border border-border/60 bg-surface px-2 py-3 text-center" style={riseDelay(delay)}>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  )
}

function TrophyIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="shrink-0"
    >
      <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" />
      <path d="M17 5h2a2 2 0 0 1 0 4h-2M7 5H5a2 2 0 0 0 0 4h2" />
    </svg>
  )
}
