import { useMemo } from 'react'
import { Link } from 'react-router'
import { Avatar } from './Avatar'
import { Badge, Card } from '../../components/ui'
import { detectAllPRs } from '../../domain/analytics'
import type { Exercise, ExerciseKind, Unit, Workout, WorkoutSet } from '../../domain/types'
import { displayWeight, formatDistance, formatDuration } from '../../domain/units'
import { profileName } from '../../domain/social'
import type { Person } from '../../domain/social'
import { paths } from '../../paths'
import { TrophyIcon } from '../history/HistoryRow'
import { formatDate, formatLoad } from '../history/format'
import { formatPRValue, groupPRsByExercise, PR_LABEL, setBadge, summarizeWorkout } from '../workout/logic'

type Tone = 'neutral' | 'accent' | 'warning' | 'danger'

/** Read-only view of one friend workout: stats, PRs and every exercise's logged sets. */
export function FriendWorkoutDetail({
  userId,
  person,
  workout,
  workouts,
  exercisesById,
  unit,
}: {
  userId: string
  person: Person
  workout: Workout
  workouts: Workout[]
  exercisesById: Map<string, Exercise>
  unit: Unit
}) {
  const s = useMemo(() => summarizeWorkout(workout, exercisesById), [workout, exercisesById])
  const prs = useMemo(() => detectAllPRs(workouts, exercisesById).get(workout.id) ?? [], [workouts, exercisesById, workout.id])
  const name = (id: string) => exercisesById.get(id)?.name ?? 'Unknown exercise'

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <Link to={paths.friend(userId)} className="flex items-center gap-3 active:opacity-80">
          <Avatar profile={person} />
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{profileName(person)}</div>
            <div className="truncate text-xs text-muted">
              {formatDate(workout.startedAt)} ·{' '}
              {new Date(workout.startedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
            </div>
          </div>
          <svg className="shrink-0 text-muted" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M9 18l6-6-6-6" />
          </svg>
        </Link>
      </Card>

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Duration" value={formatDuration(s.durationMs / 1000)} />
        <Stat label="Sets" value={String(s.sets)} />
        <Stat label={`Volume (${unit})`} value={Math.round(displayWeight(s.volumeKg, unit)).toLocaleString()} />
      </div>

      {prs.length > 0 && (
        <Card className="ring-1 ring-warning/30">
          <div className="mb-2 flex items-center gap-1.5 font-semibold text-warning">
            <TrophyIcon size={14} />
            <span>{prs.length === 1 ? 'New personal record' : `${prs.length} new personal records`}</span>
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
      )}

      {workout.exercises.map((entry) => {
        const exercise = exercisesById.get(entry.exerciseId)
        const kind: ExerciseKind = exercise?.kind ?? 'weight_reps'
        const rows = entry.sets
          .map((set, i) => ({ set, badge: setBadge(entry.sets, i) }))
          .filter(({ set }) => set.done)
        return (
          <Card key={entry.id} className="overflow-hidden p-0">
            <h2 className="px-4 pt-3 pb-2 font-semibold">{name(entry.exerciseId)}</h2>
            {rows.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-muted">No sets logged.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="sr-only">
                  <tr>
                    <th scope="col">Set</th>
                    <th scope="col">Values</th>
                    <th scope="col">RPE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {rows.map(({ set, badge }) => (
                    <tr key={set.id}>
                      <td className="w-14 py-2 pl-4">
                        <Badge tone={badgeTone(set)}>{badge}</Badge>
                      </td>
                      <td className="py-2 pr-4 font-medium tabular-nums">{setText(set, kind, unit)}</td>
                      <td className="w-20 py-2 pr-4 text-right text-xs tabular-nums text-muted">
                        {set.rpe != null ? `RPE ${set.rpe}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        )
      })}
    </div>
  )
}

function badgeTone(set: WorkoutSet): Tone {
  if (set.type === 'warmup') return 'warning'
  if (set.type === 'failure') return 'danger'
  if (set.type === 'drop') return 'accent'
  return 'neutral'
}

/** One set's values in the viewer's unit: load × reps, or duration/distance for those kinds. */
function setText(set: WorkoutSet, kind: ExerciseKind, unit: Unit): string {
  switch (kind) {
    case 'weight_reps':
      return `${set.weightKg != null ? formatLoad(set.weightKg, unit) : '–'} × ${set.reps ?? '–'}`
    case 'bodyweight_reps': {
      const load = set.weightKg == null || set.weightKg === 0 ? 'BW' : formatLoad(set.weightKg, unit, true)
      return `${load} × ${set.reps ?? '–'}`
    }
    case 'duration': {
      const hold = set.seconds != null ? formatDuration(set.seconds) : '–'
      return set.weightKg ? `${hold} · ${formatLoad(set.weightKg, unit, true)}` : hold
    }
    case 'distance': {
      const d = set.meters != null ? formatDistance(set.meters, unit) : '–'
      return set.seconds != null ? `${d} · ${formatDuration(set.seconds)}` : d
    }
  }
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border/60 bg-surface px-2 py-3 text-center">
      <div className="truncate text-lg font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  )
}
