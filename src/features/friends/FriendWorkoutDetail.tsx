import { useMemo } from 'react'
import { Link } from 'react-router'
import { Avatar } from './Avatar'
import { Card } from '../../components/ui'
import { detectAllPRs, prExerciseCount } from '../../domain/analytics'
import type { Exercise, ExerciseKind, Unit, Workout } from '../../domain/types'
import { profileName } from '../../domain/social'
import type { Person } from '../../domain/social'
import { paths } from '../../paths'
import { ExerciseThumb } from '../exercises/ExerciseThumb'
import { TrophyIcon } from '../history/HistoryRow'
import { formatDate } from '../history/format'
import { formatMinutes, formatPRValue, formatVolume, groupPRsByExercise, PR_LABEL, setBadge, summarizeWorkout } from '../workout/logic'
import { ReadOnlySetRow } from '../workout/SetRow'
import { StatTile } from '../workout/StatTile'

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
  const prSetIds = useMemo(() => new Set(prs.map((pr) => pr.setId)), [prs])
  const prCount = prExerciseCount(prs)
  const name = (id: string) => exercisesById.get(id)?.name ?? 'Unknown exercise'

  return (
    <div className="space-y-3">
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

      <div className="stat-grid">
        <StatTile label="Duration" value={formatMinutes(s.durationMs / 60_000)} />
        <StatTile label="Volume" value={formatVolume(s.volumeKg, unit)} />
        <StatTile label="Sets" value={String(s.sets)} />
      </div>

      {prs.length > 0 && (
        <Card className="ring-1 ring-warning/30">
          <div className="mb-2 flex items-center gap-1.5 font-semibold text-warning">
            <TrophyIcon size={14} />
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
      )}

      {workout.exercises.map((entry) => {
        const exercise = exercisesById.get(entry.exerciseId)
        const kind: ExerciseKind = exercise?.kind ?? 'weight_reps'
        const rows = entry.sets
          .map((set, i) => ({ set, badge: setBadge(entry.sets, i) }))
          .filter(({ set }) => set.done)
        return (
          <Card key={entry.id} className="px-3 pt-3 pb-1.5">
            <div className="flex items-center gap-2.5">
              {exercise && <ExerciseThumb exercise={exercise} />}
              <h2 className="line-clamp-2 min-w-0 flex-1 text-[0.9375rem] font-semibold tracking-[-0.01em]">{name(entry.exerciseId)}</h2>
            </div>
            {rows.length === 0 ? (
              <p className="py-3 text-sm text-muted">No sets logged.</p>
            ) : (
              <ul className="mt-2 flex flex-col">
                {rows.map(({ set, badge }, i) => (
                  <ReadOnlySetRow key={set.id} kind={kind} set={set} badge={badge} unit={unit} pr={prSetIds.has(set.id)} divider={i > 0} />
                ))}
              </ul>
            )}
          </Card>
        )
      })}
    </div>
  )
}
