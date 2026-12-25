// Muscle areas: a finer split than `Muscle` ("upper chest", "rear delts") for spotting gaps in someone's
// training. Derived from the exercise's name and primary muscle, never stored, so custom exercises and
// old data work without a migration. One main area per exercise.
import type { Exercise, Muscle } from './types'

export type MuscleArea =
  | 'chest.upper'
  | 'chest.mid'
  | 'chest.lower'
  | 'back.lats'
  | 'back.mid'
  | 'back.traps'
  | 'back.lower'
  | 'shoulders.front'
  | 'shoulders.side'
  | 'shoulders.rear'
  | 'triceps.long'
  | 'triceps.outer'
  | 'biceps.main'
  | 'biceps.brachialis'
  | 'legs.quads'
  | 'legs.hinge'
  | 'legs.curl'
  | 'legs.glutes'
  | 'legs.calves'
  | 'core.abs'
  | 'core.obliques'
  | 'other.forearms'
  | 'other.neck'
  | 'other.hips'

export type AreaGroup = 'chest' | 'back' | 'shoulders' | 'triceps' | 'biceps' | 'legs' | 'core' | 'other'

export function areaGroup(area: MuscleArea): AreaGroup {
  return area.slice(0, area.indexOf('.')) as AreaGroup
}

/** Rows of the coverage grid. Hinges and leg curls share one cell; "other" areas aren't shown. */
export const AREA_ROWS: readonly { label: string; cells: readonly { label: string; areas: readonly MuscleArea[] }[] }[] = [
  {
    label: 'Chest',
    cells: [
      { label: 'Upper', areas: ['chest.upper'] },
      { label: 'Mid', areas: ['chest.mid'] },
      { label: 'Lower', areas: ['chest.lower'] },
    ],
  },
  {
    label: 'Back',
    cells: [
      { label: 'Lats', areas: ['back.lats'] },
      { label: 'Mid', areas: ['back.mid'] },
      { label: 'Traps', areas: ['back.traps'] },
      { label: 'Lower', areas: ['back.lower'] },
    ],
  },
  {
    label: 'Shoulders',
    cells: [
      { label: 'Front', areas: ['shoulders.front'] },
      { label: 'Side', areas: ['shoulders.side'] },
      { label: 'Rear', areas: ['shoulders.rear'] },
    ],
  },
  {
    label: 'Triceps',
    cells: [
      { label: 'Long head', areas: ['triceps.long'] },
      { label: 'Outer', areas: ['triceps.outer'] },
    ],
  },
  {
    label: 'Biceps',
    cells: [
      { label: 'Biceps', areas: ['biceps.main'] },
      { label: 'Brachialis', areas: ['biceps.brachialis'] },
    ],
  },
  {
    label: 'Legs',
    cells: [
      { label: 'Quads', areas: ['legs.quads'] },
      { label: 'Hams', areas: ['legs.hinge', 'legs.curl'] },
      { label: 'Glutes', areas: ['legs.glutes'] },
      { label: 'Calves', areas: ['legs.calves'] },
    ],
  },
  {
    label: 'Core',
    cells: [
      { label: 'Abs', areas: ['core.abs'] },
      { label: 'Obliques', areas: ['core.obliques'] },
    ],
  },
]

/** Timed library entries that are real strength work. The rest are stretches, drills and cardio. */
const HOLDS = new Set(
  [
    'Plank',
    'Side_Bridge',
    'extra_hollow_body_hold',
    'extra_dead_hang',
    'Farmers_Walk',
    'extra_wall_sit',
    'Plate_Pinch',
    'Rickshaw_Carry',
    'Yoke_Walk',
    'Sled_Push',
    'Superman',
    'Crucifix',
  ].map((id) => `lib:${id}`),
)

const NOT_LIFTING =
  /stretch|mobility|warm.?up|cool.?down|cardio|treadmill|elliptical|stair|cross.?trainer|foam roll|yoga|pilates|hiit|boxing|\b(run|running|jog|jogging|walk|walking|hike|hiking|bike|biking|cycle|cycling|spinning|rower|rowing|swim|swimming|jump rope|skipping|sprints?|basketball|football|tennis)\b/

/** False for cardio, stretches and warm-up drills, which don't belong in a drafted routine. */
export function isLift(exercise: Exercise): boolean {
  if (exercise.kind === 'distance') return false
  if (exercise.kind === 'duration') {
    if (!exercise.isCustom) return HOLDS.has(exercise.id)
    const n = exercise.name.toLowerCase()
    return /farmer|suitcase|yoke|carry/.test(n) || !NOT_LIFTING.test(n)
  }
  return true
}

/** Primary muscle for custom exercises saved without one, read from the name. */
function muscleFromName(name: string): Muscle | undefined {
  if (/wrist|forearm/.test(name)) return 'forearms'
  if (/tricep|push-?down|skull|kick-?back|bench dip/.test(name)) return 'triceps'
  if (/leg curl|hamstring|romanian|\brdl\b|deadlift|good morning/.test(name)) return 'hamstrings'
  if (/calf|calves/.test(name)) return 'calves'
  if (/squat|leg press|leg extension|lunge|quad/.test(name)) return 'quadriceps'
  if (/hip thrust|glute/.test(name)) return 'glutes'
  if (/shrug|\btraps?\b/.test(name)) return 'traps'
  if (/shoulder|lateral raise|overhead press|military|arnold|delt|face pull|upright row|reverse (fly|pec)/.test(name)) return 'shoulders'
  if (/pull-?down|pull-?up|chin-?up|\blats?\b/.test(name)) return 'lats'
  // Before the chest: "chest-supported row", "incline bench row".
  if (/\brows?\b/.test(name)) return 'middle back'
  if (/bench|chest|\bpec\b|push-?up|\bfly|\bflye|crossover|\bdips?\b/.test(name)) return 'chest'
  if (/bicep|curl/.test(name)) return 'biceps'
  if (/crunch|sit-?up|plank|(leg|knee) raise|\babs?\b/.test(name)) return 'abdominals'
  // Last: usually it says how something is held ("wide grip pulldown").
  if (/grip/.test(name)) return 'forearms'
  return undefined
}

/** The main area an exercise trains, or undefined when there's no telling. */
export function areaOf(exercise: Exercise): MuscleArea | undefined {
  if (!isLift(exercise)) return undefined
  const n = exercise.name.toLowerCase()
  const muscle = exercise.primaryMuscles[0] ?? muscleFromName(n)
  switch (muscle) {
    case 'chest':
      // Push-ups work the other way round: feet up is the incline version.
      if (/push-?up/.test(n)) return /decline|feet (up|elevated)/.test(n) ? 'chest.upper' : /incline/.test(n) ? 'chest.lower' : 'chest.mid'
      if (/incline|low (cable )?crossover|low.to.high/.test(n)) return 'chest.upper'
      return /decline|\bdips?\b|high.to.low/.test(n) ? 'chest.lower' : 'chest.mid'
    case 'lats':
      return 'back.lats'
    case 'middle back':
      return /\bchin/.test(n) ? 'back.lats' : 'back.mid'
    case 'traps':
      return /upright row/.test(n) ? 'shoulders.side' : 'back.traps'
    case 'lower back':
      return /deadlift|rack pull|good morning/.test(n) ? 'legs.hinge' : 'back.lower'
    case 'shoulders':
      if (/rotation/.test(n)) return undefined
      if (/rear|reverse|face pull|pull.?apart|back fly|row to neck|bent.?over/.test(n)) return 'shoulders.rear'
      if (/press|jerk|front/.test(n) && !/lateral/.test(n)) return 'shoulders.front'
      return /lateral|side|upright/.test(n) ? 'shoulders.side' : 'shoulders.front'
    case 'triceps':
      // The library files powerlifting and floor presses under triceps.
      if (/(bench|floor|board|pin) press/.test(n) && !/close|triceps/.test(n)) return 'chest.mid'
      return /overhead|skull|lying|french|triceps extension|seated triceps press/.test(n) ? 'triceps.long' : 'triceps.outer'
    case 'biceps':
      return /hammer|reverse|zottman/.test(n) ? 'biceps.brachialis' : 'biceps.main'
    case 'quadriceps':
      if (/adduction/.test(n)) return 'other.hips'
      // Trap bar and machine deadlifts.
      return /deadlift/.test(n) ? 'legs.hinge' : 'legs.quads'
    case 'hamstrings':
      if (/split squat|lunge/.test(n)) return 'legs.quads'
      return /curl|ham raise|slide/.test(n) ? 'legs.curl' : 'legs.hinge'
    case 'glutes':
      return /swing|pull.?through/.test(n) ? 'legs.hinge' : 'legs.glutes'
    case 'calves':
      return 'legs.calves'
    case 'abdominals':
      return /side|oblique|twist|bicycle|windmill|wood ?chop|pallof|rotation|cross-body/.test(n) ? 'core.obliques' : 'core.abs'
    case 'forearms':
      return 'other.forearms'
    case 'neck':
      return 'other.neck'
    case 'abductors':
    case 'adductors':
      return 'other.hips'
    case undefined:
      return undefined
  }
}

/** Every area an exercise covers: its main one, plus glutes and lower back when they do a real share. */
export function areasCovered(exercise: Exercise): MuscleArea[] {
  const main = areaOf(exercise)
  if (!main) return []
  const out: MuscleArea[] = [main]
  if (exercise.secondaryMuscles.includes('glutes') && main !== 'legs.glutes') out.push('legs.glutes')
  if (exercise.secondaryMuscles.includes('lower back') && main !== 'back.lower') out.push('back.lower')
  return out
}
