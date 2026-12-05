// Dev-only demo data (~8 weeks of realistic history) for testing screens locally.
// Load it by opening the app with ?demo (dev server only). It REPLACES all local data.
import { defaultSettings } from '../domain/defaults'
import { newId } from '../domain/ids'
import type { ExportData, Routine, RoutineExercise, Workout, WorkoutSet } from '../domain/types'

const DAY = 86_400_000

function rx(exerciseId: string, sets: number, repMin: number, repMax: number, extra: Partial<RoutineExercise> = {}): RoutineExercise {
  return { id: newId(), exerciseId, sets, repMin, repMax, ...extra }
}

export function demoData(now = Date.now()): ExportData {
  const routine: Routine = {
    id: newId(),
    name: 'Push Pull Legs',
    createdAt: now - 60 * DAY,
    updatedAt: now - 60 * DAY,
    days: [
      {
        id: newId(),
        name: 'Push',
        exercises: [
          rx('lib:Barbell_Bench_Press_-_Medium_Grip', 3, 5, 10),
          rx('lib:Dumbbell_Shoulder_Press', 3, 5, 10),
          rx('lib:Side_Lateral_Raise', 3, 8, 15),
          rx('lib:Dips_-_Triceps_Version', 3, 5, 10),
        ],
      },
      {
        id: newId(),
        name: 'Pull',
        exercises: [
          rx('lib:Pullups', 3, 5, 10),
          rx('lib:Bent_Over_Barbell_Row', 3, 5, 10),
          rx('lib:Hammer_Curls', 3, 8, 12),
          rx('lib:Plank', 3, 0, 0, { targetSeconds: 60 }),
        ],
      },
      {
        id: newId(),
        name: 'Legs',
        exercises: [
          rx('lib:Barbell_Squat', 3, 5, 10),
          rx('lib:Romanian_Deadlift', 3, 5, 10),
          rx('lib:Standing_Calf_Raises', 3, 8, 15),
          rx('lib:Running_Treadmill', 1, 0, 0),
        ],
      },
    ],
  }

  // Starting loads (kg) per exercise; progress with double progression.
  const start: Record<string, number> = {
    'lib:Barbell_Bench_Press_-_Medium_Grip': 60,
    'lib:Dumbbell_Shoulder_Press': 16,
    'lib:Side_Lateral_Raise': 8,
    'lib:Dips_-_Triceps_Version': 0,
    'lib:Pullups': 0,
    'lib:Bent_Over_Barbell_Row': 50,
    'lib:Hammer_Curls': 12,
    'lib:Barbell_Squat': 80,
    'lib:Romanian_Deadlift': 70,
    'lib:Standing_Calf_Raises': 60,
  }
  const state = new Map<string, { w: number; r: number }>()

  const workouts: Workout[] = []
  const sessions = 24 // ~8 weeks, every ~2.3 days
  for (let i = 0; i < sessions; i++) {
    const day = routine.days[i % 3]
    const startedAt = now - (sessions - i) * 2.3 * DAY + 18 * 3600_000
    const exercises = day.exercises.map((re) => {
      const sets: WorkoutSet[] = []
      const done = (p: Partial<WorkoutSet>): WorkoutSet => ({ id: newId(), type: 'working', done: true, completedAt: startedAt, ...p })
      if (re.exerciseId === 'lib:Plank') {
        const secs = 40 + Math.floor(i / 3) * 5
        for (let s = 0; s < re.sets; s++) sets.push(done({ seconds: secs }))
      } else if (re.exerciseId === 'lib:Running_Treadmill') {
        sets.push(done({ meters: 3000 + Math.floor(i / 3) * 250, seconds: 1080 + Math.floor(i / 3) * 60 }))
      } else {
        const st = state.get(re.exerciseId) ?? { w: start[re.exerciseId] ?? 20, r: re.repMin + 1 }
        if (st.w >= 40) sets.push(done({ type: 'warmup', weightKg: Math.round(st.w * 0.5), reps: 8 }))
        for (let s = 0; s < re.sets; s++) {
          sets.push(done({ weightKg: st.w || undefined, reps: Math.max(re.repMin, st.r - (s === re.sets - 1 && i % 4 === 1 ? 1 : 0)), rpe: s === re.sets - 1 ? 8.5 : undefined }))
        }
        const step = re.exerciseId.includes('Dumbbell') || re.exerciseId.includes('Curls') || re.exerciseId.includes('Raise') ? 2 : 2.5
        state.set(re.exerciseId, st.r >= re.repMax ? { w: st.w + step, r: re.repMin } : { w: st.w, r: st.r + 1 })
      }
      return {
        id: newId(),
        exerciseId: re.exerciseId,
        routineExerciseId: re.id,
        target: { sets: re.sets, repMin: re.repMin, repMax: re.repMax, targetSeconds: re.targetSeconds },
        sets,
      }
    })
    workouts.push({
      id: newId(),
      name: day.name,
      routineId: routine.id,
      routineDayId: day.id,
      startedAt,
      endedAt: startedAt + 65 * 60_000,
      updatedAt: startedAt,
      exercises,
    })
  }

  return {
    version: 1,
    exportedAt: now,
    settings: { ...defaultSettings(), activeRoutineId: routine.id, bodyweightKg: 80 },
    routines: [routine],
    workouts,
    customExercises: [],
    exerciseMeta: [],
  }
}
