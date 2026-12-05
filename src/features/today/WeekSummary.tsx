import { trainedDaysThisWeek, workoutsThisWeek } from './summary'
import type { Workout } from '../../domain/types'

const LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

/** "This week: N workouts" with a Mon–Sun strip of trained days. */
export function WeekSummary({ workouts, now }: { workouts: Workout[]; now: number }) {
  const count = workoutsThisWeek(workouts, now).length
  const trained = trainedDaysThisWeek(workouts, now)
  const today = (new Date(now).getDay() + 6) % 7

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-surface px-4 py-3">
      <div>
        <div className="text-xs text-muted">This week</div>
        <div className="text-lg font-semibold tabular-nums">
          {count} <span className="text-sm font-normal text-muted">{count === 1 ? 'workout' : 'workouts'}</span>
        </div>
      </div>
      <ol className="flex gap-1.5" aria-label="Days trained this week">
        {LABELS.map((label, i) => (
          <li key={i} className="flex flex-col items-center gap-1">
            <span
              className={`h-2.5 w-2.5 rounded-full transition-colors duration-200 ${trained[i] ? 'bg-accent' : i === today ? 'border border-muted' : 'bg-surface-2'}`}
              aria-label={trained[i] ? 'trained' : undefined}
            />
            <span className={`text-[10px] ${i === today ? 'font-semibold text-text' : 'text-muted'}`}>{label}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
