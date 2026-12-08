import { useMemo, useState } from 'react'
import { Button, Card, EmptyState } from '../../components/ui'
import { detectAllPRs, prExerciseCount } from '../../domain/analytics'
import type { Exercise, Unit, Workout } from '../../domain/types'
import { formatMonth } from '../history/format'
import { TrainingHeatmap } from '../history/TrainingHeatmap'
import { FriendProfileWorkoutRow } from './FriendProfileWorkoutRow'

const PAGE = 50

/** A friend's finished workouts: heatmap, month groups and a "Show more" page step. */
export function FriendProfileWorkouts({
  userId,
  workouts,
  exercisesById,
  unit,
}: {
  userId: string
  workouts: Workout[]
  exercisesById: Map<string, Exercise>
  unit: Unit
}) {
  const [limit, setLimit] = useState(PAGE)

  const finished = useMemo(
    () => workouts.filter((w) => w.endedAt != null).sort((a, b) => b.startedAt - a.startedAt),
    [workouts],
  )
  const prs = useMemo(() => detectAllPRs(workouts, exercisesById), [workouts, exercisesById])
  const groups = useMemo(() => groupByMonth(finished.slice(0, limit)), [finished, limit])

  if (finished.length === 0) {
    return <EmptyState title="No workouts yet">Finished workouts will show up here.</EmptyState>
  }

  return (
    <div className="space-y-5">
      <Card>
        <TrainingHeatmap workouts={finished} />
      </Card>

      {groups.map((g) => (
        <section key={g.key}>
          <h2 className="mb-2 flex items-baseline justify-between px-1">
            <span className="text-sm font-semibold">{g.label}</span>
            <span className="text-xs text-muted">
              {g.workouts.length} workout{g.workouts.length === 1 ? '' : 's'}
            </span>
          </h2>
          <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60 bg-surface">
            {g.workouts.map((w) => (
              <li key={w.id}>
                <FriendProfileWorkoutRow
                  userId={userId}
                  workout={w}
                  exercisesById={exercisesById}
                  unit={unit}
                  prCount={prExerciseCount(prs.get(w.id) ?? [])}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}

      {finished.length > limit && (
        <Button className="w-full" onClick={() => setLimit((l) => l + PAGE)}>
          Show more ({finished.length - limit} older)
        </Button>
      )}
    </div>
  )
}

/** Same grouping as History: runs of workouts in the same month, in list order. */
function groupByMonth(workouts: Workout[]) {
  const groups: { key: string; label: string; workouts: Workout[] }[] = []
  for (const w of workouts) {
    const d = new Date(w.startedAt)
    const key = `${d.getFullYear()}-${d.getMonth()}`
    const last = groups[groups.length - 1]
    if (last?.key === key) last.workouts.push(w)
    else groups.push({ key, label: formatMonth(w.startedAt), workouts: [w] })
  }
  return groups
}
