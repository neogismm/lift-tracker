// Names for drafted days: the user's own if they repeat one, else what the day trains.
import { areaGroup, type MuscleArea } from '../muscleAreas'
import { isAutoName } from '../workoutName'

type Label = 'Chest' | 'Back' | 'Shoulders' | 'Biceps' | 'Triceps' | 'Legs'
/** A muscle makes the name with at least this share of the day's sets. */
const NAMED = 0.15

interface NamedExercise {
  area?: MuscleArea
  sets: number
}

/**
 * Sets per label. Core and forearms never name a day. Rear delts and traps go with whatever they're
 * trained with, and so does the deadlift on a back day.
 */
function labelSets(exercises: readonly NamedExercise[]): Map<Label, number> {
  const pulls = exercises.some((e) => e.area === 'back.lats' || e.area === 'back.mid')
  const backDay = pulls && !exercises.some((e) => e.area && /^chest|front$|quads|curl$/.test(e.area))
  const out = new Map<Label, number>()
  for (const { area, sets } of exercises) {
    if (!area) continue
    const group = areaGroup(area)
    let label: Label
    if (area === 'shoulders.rear' || area === 'back.traps') label = pulls ? 'Back' : 'Shoulders'
    else if (area === 'legs.hinge' && backDay) label = 'Back'
    else if (group === 'core' || group === 'other') continue
    else label = (group[0].toUpperCase() + group.slice(1)) as Label
    out.set(label, (out.get(label) ?? 0) + sets)
  }
  return out
}

/** "Chest & Biceps", "Push", "Arms", "Full body"… */
export function describeDay(exercises: readonly NamedExercise[]): string {
  const sets = labelSets(exercises)
  const total = [...sets.values()].reduce((a, b) => a + b, 0)
  if (total === 0) return exercises.some((e) => e.area?.startsWith('core')) ? 'Core' : 'Workout'
  const named = [...sets.entries()].filter(([, n]) => n / total >= NAMED).sort((a, b) => b[1] - a[1])
  let labels: string[] = named.map(([l]) => l)
  const has = (l: Label) => labels.includes(l)

  if (has('Legs') && sets.has('Chest') && sets.has('Back')) return 'Full body'
  if (has('Legs')) return labels.length === 1 ? 'Legs' : labels.length === 2 ? labels.join(' & ') : 'Full body'
  if (sets.has('Chest') && sets.has('Back') && sets.has('Shoulders')) return 'Upper body'
  if (sets.has('Chest') && sets.has('Shoulders') && sets.has('Triceps') && !has('Back') && !has('Biceps')) return 'Push'
  if (has('Biceps') && has('Triceps')) labels = [...labels.filter((l) => l !== 'Biceps' && l !== 'Triceps'), 'Arms']
  return labels.length <= 2 ? labels.join(' & ') : 'Upper body'
}

/** The name the user gave at least half of these workouts, and more than one. */
function usualName(workoutNames: readonly string[]): string | undefined {
  const used = new Map<string, number>()
  for (const raw of workoutNames) {
    const name = raw.trim()
    if (!isAutoName(name)) used.set(name, (used.get(name) ?? 0) + 1)
  }
  const [best] = [...used.entries()].sort((a, b) => b[1] - a[1])
  return best && best[1] >= 2 && best[1] >= workoutNames.length / 2 ? best[0] : undefined
}

/** One name per day; days that would share a name become "Upper body A" and "Upper body B". */
export function nameDays(days: readonly { exercises: readonly NamedExercise[]; workoutNames: readonly string[] }[]): string[] {
  const names = days.map((d) => usualName(d.workoutNames) ?? describeDay(d.exercises))
  // "Push" next to "Back & Biceps" reads oddly.
  const paired = names.includes('Push') ? names.map((n) => (n === 'Back & Biceps' ? 'Pull' : n)) : names
  return paired.map((name, i) => {
    if (paired.filter((n) => n === name).length === 1) return name
    return `${name} ${'ABCDEF'[paired.slice(0, i).filter((n) => n === name).length]}`
  })
}
