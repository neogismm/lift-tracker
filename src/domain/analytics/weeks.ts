// Week bucketing for progress charts. Weeks are Mon–Sun in the user's local timezone
// (the same calendar the weekly streak uses), so DST changes never split a week.

export const DAY_MS = 86_400_000

/** Local Monday 00:00 of the week containing `ms`. */
export function startOfWeek(ms: number): number {
  const d = new Date(ms)
  const mondayOffset = (d.getDay() + 6) % 7
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - mondayOffset).getTime()
}

/** `ms` moved by whole local weeks (local date arithmetic keeps midnight across DST). */
export function addWeeks(ms: number, weeks: number): number {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + weeks * 7).getTime()
}

/** `count` week starts, oldest first, ending with the week containing `now`. */
export function recentWeekStarts(now: number, count: number): number[] {
  const current = startOfWeek(now)
  const out: number[] = []
  for (let i = count - 1; i >= 0; i--) out.push(addWeeks(current, -i))
  return out
}
