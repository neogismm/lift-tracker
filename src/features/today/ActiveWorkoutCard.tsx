import { useNavigate } from 'react-router'
import { Button, Card } from '../../components/ui'
import { formatDuration } from '../../domain/units'
import type { Workout } from '../../domain/types'
import { paths } from '../../paths'
import { doneSetCount } from './summary'
import { useNow } from './useNow'

/** Big "Resume" card for the in-progress workout. */
export function ActiveWorkoutCard({ workout, onDiscard }: { workout: Workout; onDiscard: () => void }) {
  const navigate = useNavigate()
  const now = useNow(1000)
  const elapsed = formatDuration((now - workout.startedAt) / 1000)
  const sets = doneSetCount(workout)
  const exercises = workout.exercises.length

  return (
    <Card className="border-accent/50 bg-accent/5">
      <div className="-mt-1 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium tracking-wide text-accent uppercase">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
            </span>
            In progress
          </div>
          <div className="mt-0.5 truncate text-sm text-muted">
            {exercises} {exercises === 1 ? 'exercise' : 'exercises'} · {sets} {sets === 1 ? 'set' : 'sets'} logged
          </div>
        </div>
        <Button variant="ghost" className="-mr-2 shrink-0" onClick={onDiscard}>
          Discard
        </Button>
      </div>
      <Button variant="primary" size="lg" className="mt-3 w-full" onClick={() => navigate(paths.workout(workout.id))}>
        <span className="truncate text-lg">Resume {workout.name}</span>
        <span className="shrink-0 text-lg tabular-nums opacity-80">· {elapsed}</span>
      </Button>
    </Card>
  )
}
