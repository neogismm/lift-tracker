import type { PastWeeklyTarget, Workout } from '../../domain/types'
import { weeklyStreak } from '../../domain/streak'
import { trainedDaysThisWeek, workoutsThisWeek } from './summary'

const LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const RING_R = 20
const RING_C = 2 * Math.PI * RING_R

/** This week's progress ring, Mon–Sun dots and weekly streak. Tap to change the target. */
export function WeeklyCard({
  workouts,
  now,
  target,
  pastTargets,
  onOpen,
}: {
  workouts: Workout[]
  now: number
  target: number
  /** Targets of earlier weeks (Settings.pastWeeklyTargets). */
  pastTargets?: PastWeeklyTarget[]
  onOpen: () => void
}) {
  const done = workoutsThisWeek(workouts, now).length
  const trained = trainedDaysThisWeek(workouts, now)
  const streak = weeklyStreak(workouts, target, now, pastTargets)
  const today = (new Date(now).getDay() + 6) % 7
  const met = done >= target
  const ratio = target > 0 ? Math.min(1, done / target) : 0

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`This week: ${done} of ${target} workouts, ${streak.current}-week streak. Set weekly target`}
      className="w-full animate-fade-in rounded-xl border border-border/60 bg-surface p-4 text-left transition-colors active:bg-surface-2"
    >
      <div className="flex items-center gap-3.5">
        <div className="relative h-14 w-14 shrink-0">
          <svg viewBox="0 0 52 52" className="h-14 w-14 -rotate-90" aria-hidden="true">
            <circle cx="26" cy="26" r={RING_R} fill="none" strokeWidth="5" className="stroke-field" />
            <circle
              cx="26"
              cy="26"
              r={RING_R}
              fill="none"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={RING_C}
              strokeDashoffset={RING_C * (1 - ratio)}
              className={`transition-[stroke-dashoffset] duration-500 ${met ? 'stroke-success' : 'stroke-accent'}`}
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold tabular-nums">
            {done}/{target}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="text-[0.9375rem] leading-tight font-semibold">
            {met ? 'Weekly target met' : `${target - done} more ${target - done === 1 ? 'workout' : 'workouts'} this week`}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
            <span className="inline-flex items-center gap-1">
              <FlameIcon className="h-3.5 w-3.5 shrink-0 text-warning" />
              <span>
                {streak.current === 0 ? (
                  'No streak yet'
                ) : (
                  <>
                    <span className="font-semibold text-text tabular-nums">{streak.current}</span>-week streak
                  </>
                )}
              </span>
            </span>
            <span aria-hidden="true" className="text-border">
              ·
            </span>
            <span>
              Best <span className="font-medium text-text tabular-nums">{streak.best}</span>
            </span>
          </div>
        </div>

        <ChevronIcon className="shrink-0 text-muted" />
      </div>

      <ol className="mt-3 flex items-center justify-between gap-1" aria-label="Days trained this week">
        {LABELS.map((label, i) => (
          <li key={i} className="flex flex-col items-center gap-1">
            <span
              className={`h-2.5 w-2.5 rounded-full transition-colors duration-200 ${
                trained[i] ? 'bg-accent' : i === today ? 'border border-muted' : 'bg-surface-2'
              }`}
              aria-label={trained[i] ? 'trained' : undefined}
            />
            <span className={`text-xs ${i === today ? 'font-semibold text-text' : 'text-muted'}`}>{label}</span>
          </li>
        ))}
      </ol>
    </button>
  )
}

function FlameIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
    </svg>
  )
}

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 18l6-6-6-6" />
    </svg>
  )
}
