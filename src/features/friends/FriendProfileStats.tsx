import { useMemo } from 'react'
import { Card } from '../../components/ui'
import { DEFAULT_WEEKLY_TARGET, weeklyStreak } from '../../domain/streak'
import type { Workout } from '../../domain/types'

const DAY = 86_400_000

/** Total workouts, workouts in the last 30 days, and the current weekly streak. */
export function FriendProfileStats({ workouts, now }: { workouts: Workout[]; now: number }) {
  const { total, last30, streak } = useMemo(() => {
    const finished = workouts.filter((w) => w.endedAt != null)
    const since = now - 30 * DAY
    return {
      total: finished.length,
      last30: finished.filter((w) => w.startedAt >= since).length,
      streak: weeklyStreak(workouts, DEFAULT_WEEKLY_TARGET, now),
    }
  }, [workouts, now])

  return (
    <Card className="grid grid-cols-3 gap-2 p-3 text-center">
      <Stat label="Workouts" value={String(total)} />
      <Stat label="Last 30 days" value={String(last30)} />
      <Stat label="Week streak" value={String(streak.current)} />
    </Card>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-surface-2/60 px-2 py-1.5">
      <div className="text-lg font-semibold tabular-nums">{value}</div>
      <div className="text-[11px] text-muted">{label}</div>
    </div>
  )
}
