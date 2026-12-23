import { useMemo, useState } from 'react'
import type { Workout } from '../../domain/types'

const MAX_WEEKS = 20
/** Short histories skip the empty leading weeks; the grid never drops below this. */
const MIN_WEEKS = 12
const WEEK_MS = 7 * 86_400_000

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

interface Cell {
  date: Date
  count: number
  future: boolean
  today: boolean
}

/** GitHub-style grid of the last weeks (Mon → Sun columns), trimmed for a young history. Finished workouts only. */
export function TrainingHeatmap({ workouts, now }: { workouts: Workout[]; now?: number }) {
  const [mountedAt] = useState(() => Date.now())
  const { weeks, months, stats } = useMemo(() => build(workouts, now ?? mountedAt), [workouts, now, mountedAt])
  const weekCount = weeks.length

  return (
    <div>
      <div className="grid max-w-md grid-cols-[1.25rem_minmax(0,1fr)]">
        <span />
        <div
          className="mb-1 grid h-3 gap-[3px] text-xs leading-3 text-muted"
          style={{ gridTemplateColumns: `repeat(${weekCount}, minmax(0, 1fr))` }}
        >
          {months.map((m, i) => (
            <div key={i} className="overflow-visible whitespace-nowrap">
              {m}
            </div>
          ))}
        </div>
        <div aria-hidden className="grid grid-rows-7 gap-[3px] text-xs leading-5 text-muted">
          {['M', '', 'W', '', 'F', '', 'S'].map((d, i) => (
            <span key={i} className="h-5">{d}</span>
          ))}
        </div>
        <div
          className="grid grid-flow-col gap-[3px]"
          style={{ gridTemplateColumns: `repeat(${weekCount}, minmax(0, 1fr))`, gridTemplateRows: 'repeat(7, auto)' }}
          role="img"
          aria-label={`${stats.inRange} workouts in the last ${weekCount} weeks`}
        >
          {weeks.flat().map((c) => (
            <div
              key={c.date.getTime()}
              title={c.future ? undefined : `${c.date.toLocaleDateString()}: ${c.count || 'no'} workout${c.count === 1 ? '' : 's'}`}
              className={`h-5 rounded-[3px] ${
                c.future ? '' : c.count >= 2 ? 'bg-accent' : c.count === 1 ? 'bg-accent/65' : 'bg-surface-2'
              } ${c.today ? 'ring-1 ring-text/70' : ''}`}
            />
          ))}
        </div>
      </div>
      <div className="stat-grid mt-3 text-center">
        <Stat label="This week" value={stats.week} />
        <Stat label="This month" value={stats.month} />
        <Stat label="Total" value={stats.total} />
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-surface-2/60 px-2 py-1.5">
      <div className="text-lg font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  )
}

function build(workouts: Workout[], now: number) {
  const counts = new Map<string, number>()
  for (const w of workouts) {
    const k = dayKey(new Date(w.startedAt))
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }

  const t = new Date(now)
  const today = new Date(t.getFullYear(), t.getMonth(), t.getDate())
  const mondayOffset = (today.getDay() + 6) % 7
  const weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - mondayOffset)

  // A short history shows fewer empty leading columns (down to MIN_WEEKS) so cells stay readable at 360px.
  let weeksShown = MIN_WEEKS
  const earliest = workouts.reduce((min, w) => Math.min(min, w.startedAt), Infinity)
  if (earliest !== Infinity) {
    const e = new Date(earliest)
    const earliestWeek = new Date(e.getFullYear(), e.getMonth(), e.getDate() - ((e.getDay() + 6) % 7))
    weeksShown = Math.min(MAX_WEEKS, Math.max(MIN_WEEKS, Math.round((weekStart.getTime() - earliestWeek.getTime()) / WEEK_MS) + 1))
  }

  const first = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() - (weeksShown - 1) * 7)
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1)

  const weeks: Cell[][] = []
  const months: string[] = []
  let inRange = 0
  for (let c = 0; c < weeksShown; c++) {
    const col: Cell[] = []
    // First column gets its month unless a new month starts right after (labels would overlap).
    let label = c === 0 && first.getDate() <= 14 ? first.toLocaleDateString(undefined, { month: 'short' }) : ''
    for (let r = 0; r < 7; r++) {
      const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + c * 7 + r)
      const count = counts.get(dayKey(date)) ?? 0
      const future = date > today
      if (!future) inRange += count
      col.push({ date, count, future, today: date.getTime() === today.getTime() })
      if (date.getDate() === 1) {
        label = date.toLocaleDateString(undefined, { month: 'short' })
      }
    }
    weeks.push(col)
    months.push(label)
  }

  let week = 0
  let month = 0
  for (const w of workouts) {
    if (w.startedAt >= weekStart.getTime()) week++
    if (w.startedAt >= monthStart.getTime()) month++
  }
  return { weeks, months, stats: { week, month, total: workouts.length, inRange } }
}
