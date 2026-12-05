import { estimate1RM } from '../../domain/oneRepMax'
import type { Exercise, Unit, WorkoutSet } from '../../domain/types'
import { formatDistance, formatDuration } from '../../domain/units'
import { formatLoad, formatPace } from '../history/format'

export function bestE1rm(sets: WorkoutSet[]): number | undefined {
  let best: number | undefined
  for (const s of sets) {
    if (s.type !== 'working' && s.type !== 'failure') continue
    const e = estimate1RM(s.weightKg ?? 0, s.reps ?? 0)
    if (e != null && (best == null || e > best)) best = e
  }
  return best
}

/** "60 kg × 8, 8, 7 · drop 40 kg × 12" — warmups left out. */
export function formatSets(sets: WorkoutSet[], exercise: Exercise, unit: Unit): string {
  const shown = sets.filter((s) => s.type !== 'warmup')
  if (shown.length === 0) return `${sets.length} warmup set${sets.length === 1 ? '' : 's'}`

  if (exercise.kind === 'distance') {
    return shown
      .map((s) => {
        const parts = [s.meters ? formatDistance(s.meters, unit) : undefined, s.seconds ? formatDuration(s.seconds) : undefined]
        const pace = s.meters && s.seconds ? ` (${formatPace(s.seconds / (s.meters / 1000), unit)})` : ''
        return parts.filter(Boolean).join(' in ') + pace
      })
      .join(' · ')
  }

  const groups: { load: string; drop: boolean; values: string[] }[] = []
  for (const s of shown) {
    const w = s.weightKg ?? 0
    const load =
      exercise.kind === 'weight_reps'
        ? formatLoad(w, unit)
        : w !== 0
          ? formatLoad(w, unit, true)
          : exercise.kind === 'bodyweight_reps'
            ? 'BW'
            : ''
    const value = exercise.kind === 'duration' ? formatDuration(s.seconds ?? 0) : String(s.reps ?? '–')
    const drop = s.type === 'drop'
    const last = groups[groups.length - 1]
    if (last && last.load === load && last.drop === drop) last.values.push(value)
    else groups.push({ load, drop, values: [value] })
  }
  return groups
    .map((g) => `${g.drop ? 'drop ' : ''}${g.load ? `${g.load} × ` : ''}${g.values.join(', ')}`)
    .join(' · ')
}
