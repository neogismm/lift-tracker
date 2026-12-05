import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  anonClient,
  applyOps,
  bodyweightDoc,
  closeDb,
  createTestUser,
  customExerciseDoc,
  db,
  exerciseMetaDoc,
  invite,
  removeTestUsers,
  routineDoc,
  signInAs,
  workoutDoc,
  type TestUser,
} from './helpers'

const users: TestUser[] = []
let user: TestUser
let client: Awaited<ReturnType<typeof signInAs>>

const workoutId = `view-workout-${randomUUID()}`
const goneWorkoutId = `view-gone-${randomUUID()}`
const bodyweightDate = '2026-12-01'
const goneBodyweightDate = '2026-11-30'

beforeAll(async () => {
  user = await createTestUser('db-schema')
  users.push(user)
  await invite(user, 'reporting test')
  client = await signInAs(user)

  const now = Date.now()
  await applyOps(client, [
    { type: 'set', collection: 'exercises', key: 'custom:test-curl', data: customExerciseDoc({ updatedAt: now }) },
    { type: 'set', collection: 'workouts', key: workoutId, data: workoutDoc(workoutId, { updatedAt: now }) },
    { type: 'set', collection: 'routines', key: 'routine-view', data: routineDoc('routine-view', { updatedAt: now }) },
    {
      type: 'set',
      collection: 'exerciseMeta',
      key: 'lib:Barbell_Bench_Press_-_Medium_Grip',
      data: exerciseMetaDoc(now),
    },
    {
      type: 'set',
      collection: 'bodyweight',
      key: `bw-${bodyweightDate}`,
      data: bodyweightDoc(bodyweightDate, 82.4, now),
    },
    {
      type: 'set',
      collection: 'workouts',
      key: goneWorkoutId,
      data: workoutDoc(goneWorkoutId, { updatedAt: now }),
    },
    {
      type: 'set',
      collection: 'bodyweight',
      key: `bw-${goneBodyweightDate}`,
      data: bodyweightDoc(goneBodyweightDate, 83, now),
    },
  ])
  await applyOps(client, [
    { type: 'delete', collection: 'workouts', key: goneWorkoutId, at: now + 1_000 },
    { type: 'delete', collection: 'bodyweight', key: `bw-${goneBodyweightDate}`, at: now + 1_000 },
  ])
})

afterAll(async () => {
  await removeTestUsers(users)
  await closeDb()
})

describe('reporting views', () => {
  it('flatten workouts, sets, bodyweight, routines and exercise metadata', async () => {
    const [workout] = await db()`
      select * from reporting.workouts where user_id = ${user.id} and workout_id = ${workoutId}
    `
    expect(workout).toBeDefined()
    expect(workout.email).toBe(user.email)
    expect(Number(workout.exercise_count)).toBe(2)
    expect(Number(workout.set_count)).toBe(4)
    expect(Number(workout.completed_set_count)).toBe(3)
    expect(Number(workout.volume_kg)).toBe(1_200) // 40×10 + 80×5 + 20×10×2 (per-hand curl)
    expect(Number(workout.working_volume_kg)).toBe(800) // excludes the warm-up set

    const sets = await db()`
      select * from reporting.sets where user_id = ${user.id} and workout_id = ${workoutId}
      order by exercise_position, set_number
    `
    expect(sets).toHaveLength(4)
    expect(sets.map((set) => set.exercise_name)).toEqual([
      'Bench Press (Barbell)',
      'Bench Press (Barbell)',
      'Bench Press (Barbell)',
      'Test Curl',
    ])
    expect(sets[3].per_hand).toBe(true)
    expect(Number(sets[1].weight_kg)).toBe(80)
    expect(sets[1].set_type).toBe('working')
    expect(sets[2].done).toBe(false)

    const [bodyweight] = await db()`
      select * from reporting.bodyweight where user_id = ${user.id} and date = ${bodyweightDate}::date
    `
    expect(Number(bodyweight.weight_kg)).toBe(82.4)

    // Tombstones never show up in reporting.
    const [{ count: goneWorkouts }] = await db()`
      select count(*)::int as count from reporting.workouts where user_id = ${user.id} and workout_id = ${goneWorkoutId}
    `
    const [{ count: goneBodyweight }] = await db()`
      select count(*)::int as count from reporting.bodyweight where user_id = ${user.id} and date = ${goneBodyweightDate}::date
    `
    expect(goneWorkouts).toBe(0)
    expect(goneBodyweight).toBe(0)

    const [routine] = await db()`select * from reporting.routines where user_id = ${user.id} and routine_id = 'routine-view'`
    expect(Number(routine.day_count)).toBe(1)
    expect(Number(routine.exercise_count)).toBe(1)
    const [routineExercise] = await db()`
      select * from reporting.routine_exercises where user_id = ${user.id} and routine_id = 'routine-view'
    `
    expect(routineExercise.exercise_name).toBe('Bench Press (Barbell)')
    expect(Number(routineExercise.rep_max)).toBe(8)

    const [meta] = await db()`
      select * from reporting.exercise_notes_goals
      where user_id = ${user.id} and exercise_id = 'lib:Barbell_Bench_Press_-_Medium_Grip'
    `
    expect(meta.notes).toBe('elbows tucked')
    expect(Number(meta.goal_weight_kg)).toBe(100)
    expect(Number(meta.step_kg)).toBe(2.5)

    const [reportingUser] = await db()`select * from reporting.users where user_id = ${user.id}`
    expect(reportingUser.invited).toBe(true)
  })

  it('is populated with the bundled exercise library', async () => {
    const [{ count }] = await db()`select count(*)::int as count from reporting.exercise_library`
    expect(count).toBeGreaterThan(800)
    const [bench] = await db()`
      select * from reporting.exercise_library where id = 'lib:Barbell_Bench_Press_-_Medium_Grip'
    `
    expect(bench.name).toBe('Bench Press (Barbell)')
    expect(bench.kind).toBe('weight_reps')
    expect(bench.primary_muscles).toContain('chest')
  })
})

describe('API exposure', () => {
  it('does not expose allowed_users to anon or authenticated', async () => {
    const anon = anonClient()
    const anonResult = await anon.from('allowed_users').select('*')
    expect(anonResult.error?.code).toBe('42501')

    const authedResult = await client.from('allowed_users').select('*')
    expect(authedResult.error?.code).toBe('42501')
  })

  it('does not expose the reporting schema to anon or authenticated', async () => {
    const anon = anonClient()
    const anonResult = await anon.schema('reporting').from('workouts').select('*')
    expect(anonResult.error?.code).toBe('PGRST106')

    const authedResult = await client.schema('reporting').from('workouts').select('*')
    expect(authedResult.error?.code).toBe('PGRST106')
  })

  it('revokes schema/table privileges and keeps reporting read-only', async () => {
    const [privileges] = await db()`
      select
        has_schema_privilege('anon', 'reporting', 'usage') as anon_schema,
        has_schema_privilege('authenticated', 'reporting', 'usage') as auth_schema,
        has_table_privilege('anon', 'reporting.workouts', 'select') as anon_select,
        has_table_privilege('authenticated', 'reporting.sets', 'select') as auth_select,
        has_table_privilege('authenticated', 'reporting.workouts', 'insert') as auth_insert,
        has_table_privilege('authenticated', 'public.allowed_users', 'select') as auth_allowed
    `
    expect(privileges).toEqual({
      anon_schema: false,
      auth_schema: false,
      anon_select: false,
      auth_select: false,
      auth_insert: false,
      auth_allowed: false,
    })
  })

  it('publishes all six document tables on supabase_realtime', async () => {
    const rows = await db()`
      select tablename from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
      order by tablename
    `
    expect(rows.map((row) => row.tablename)).toEqual([
      'bodyweight',
      'custom_exercises',
      'exercise_meta',
      'routines',
      'settings',
      'workouts',
    ])
  })
})
