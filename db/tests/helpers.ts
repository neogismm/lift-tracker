// Shared setup for the database integration tests (npm run test:db).
//
// Tests talk to the local Supabase stack. Connection details come from the environment when set,
// otherwise from `npx supabase status -o env`, so `npm run test:db` works out of the box after
// `npx supabase start`. They create throwaway auth users (invite-only still applies) and clean up.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import postgres from 'postgres'
import { defaultSettings } from '../../src/domain/defaults'
import type { ExportData, Routine, Workout } from '../../src/domain/types'

export interface Stack {
  url: string
  anonKey: string
  serviceKey: string
  dbUrl: string
}

export interface TestUser {
  id: string
  email: string
  password: string
}

export interface PullRow {
  collection: string
  key: string
  data: Record<string, unknown>
  deleted: boolean
  synced_at: string
}

function parseStatus(text: string): Record<string, string> {
  const values: Record<string, string> = {}
  for (const line of text.split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)="(.*)"$/.exec(line.trim())
    if (match) values[match[1]] = match[2]
  }
  return values
}

let cachedStack: Stack | undefined

/** Local stack connection info; env overrides make the tests usable against another stack too. */
export function stack(): Stack {
  if (cachedStack) return cachedStack
  let status: Record<string, string> = {}
  if (!process.env.SUPABASE_ANON_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.DATABASE_URL) {
    try {
      const output = execFileSync('npx', ['--yes', 'supabase', 'status', '-o', 'env'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      })
      status = parseStatus(output)
    } catch {
      throw new Error('Could not read the local Supabase stack. Run `npx supabase start` first.')
    }
  }
  const anonKey = process.env.SUPABASE_ANON_KEY ?? status.ANON_KEY
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? status.SERVICE_ROLE_KEY
  const dbUrl = process.env.DATABASE_URL ?? status.DB_URL
  const url = process.env.SUPABASE_URL ?? status.API_URL ?? 'http://127.0.0.1:54321'
  if (!anonKey || !serviceKey || !dbUrl) {
    throw new Error('Could not read the local Supabase stack. Is `npx supabase start` running?')
  }
  cachedStack = { url, anonKey, serviceKey, dbUrl }
  return cachedStack
}

let directSql: ReturnType<typeof postgres> | undefined

/** Direct Postgres connection (postgres superuser locally). Used for setup, teardown and checks. */
export function db(): ReturnType<typeof postgres> {
  directSql ??= postgres(stack().dbUrl, { max: 1, idle_timeout: 5, onnotice: () => {} })
  return directSql
}

export async function closeDb(): Promise<void> {
  await directSql?.end({ timeout: 5 })
  directSql = undefined
}

let adminClient: SupabaseClient | undefined

export function admin(): SupabaseClient {
  adminClient ??= createClient(stack().url, stack().serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return adminClient
}

export function anonClient(): SupabaseClient {
  return createClient(stack().url, stack().anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
}

/** Creates a confirmed auth user with a unique email. Caller must clean it up (afterAll). */
export async function createTestUser(prefix = 'db-test'): Promise<TestUser> {
  const email = `${prefix}-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}@example.test`
  const password = `pw-${randomUUID()}`
  const { data, error } = await admin().auth.admin.createUser({ email, password, email_confirm: true })
  if (error || !data.user) throw new Error(`createUser failed: ${error?.message ?? 'no user'}`)
  return { id: data.user.id, email: data.user.email ?? email, password }
}

export async function signInAs(user: TestUser): Promise<SupabaseClient> {
  const client = anonClient()
  const { error } = await client.auth.signInWithPassword({ email: user.email, password: user.password })
  if (error) throw new Error(`signIn failed for ${user.email}: ${error.message}`)
  return client
}

export async function invite(user: TestUser | string, note?: string): Promise<void> {
  const email = (typeof user === 'string' ? user : user.email).toLowerCase()
  await db()`
    insert into public.allowed_users (email, note) values (${email}, ${note ?? null})
    on conflict (email) do update set note = coalesce(excluded.note, public.allowed_users.note)
  `
}

/** Best-effort cleanup: invite row and auth user (documents cascade). */
export async function cleanupUser(user: TestUser): Promise<void> {
  try {
    await db()`delete from public.allowed_users where email = ${user.email.toLowerCase()}`
  } catch {
    // The DB may already be gone; deleting the auth user is the important part.
  }
  try {
    await admin().auth.admin.deleteUser(user.id)
  } catch {
    // Already deleted or the stack stopped mid-run.
  }
}

interface StaleOp {
  collection: string
  key: string
}

export async function applyOps(client: SupabaseClient, ops: unknown[]): Promise<{ stale: StaleOp[] }> {
  const { data, error } = await client.rpc('apply_ops', { ops })
  if (error) throw new Error(`apply_ops failed: ${error.message} (${error.code ?? 'no code'})`)
  return data as { stale: StaleOp[] }
}

export async function pull(client: SupabaseClient, since: string | null = null): Promise<PullRow[]> {
  const { data, error } = await client.rpc('pull_changes', { since })
  if (error) throw new Error(`pull_changes failed: ${error.message} (${error.code ?? 'no code'})`)
  return (data ?? []) as PullRow[]
}

export function findRow(rows: PullRow[], collection: string, key: string): PullRow | undefined {
  return rows.find((row) => row.collection === collection && row.key === key)
}

export function workoutDoc(id: string, overrides: Record<string, unknown> = {}): Workout {
  const now = Date.now()
  return {
    id,
    name: `Workout ${id}`,
    startedAt: now,
    endedAt: now + 3_600_000,
    exercises: [
      {
        id: `${id}-exercise-1`,
        exerciseId: 'lib:Barbell_Bench_Press_-_Medium_Grip',
        sets: [
          { id: `${id}-set-1`, type: 'warmup', weightKg: 40, reps: 10, done: true, completedAt: now + 60_000 },
          { id: `${id}-set-2`, type: 'working', weightKg: 80, reps: 5, rpe: 8, done: true, completedAt: now + 120_000 },
          { id: `${id}-set-3`, type: 'working', weightKg: 80, reps: 5, done: false },
        ],
      },
      {
        id: `${id}-exercise-2`,
        exerciseId: 'custom:test-curl',
        sets: [{ id: `${id}-set-4`, type: 'working', weightKg: 20, reps: 10, done: true }],
      },
    ],
    updatedAt: now,
    ...overrides,
  }
}

export function routineDoc(id: string, overrides: Record<string, unknown> = {}): Routine {
  const now = Date.now()
  return {
    id,
    name: `Routine ${id}`,
    days: [
      {
        id: `${id}-day-1`,
        name: 'Push',
        exercises: [
          {
            id: `${id}-exercise-1`,
            exerciseId: 'lib:Barbell_Bench_Press_-_Medium_Grip',
            sets: 3,
            repMin: 5,
            repMax: 8,
          },
        ],
      },
    ],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

export function settingsDoc(updatedAt: number, overrides: Record<string, unknown> = {}) {
  return { ...defaultSettings(), updatedAt, ...overrides }
}

export function customExerciseDoc(overrides: Record<string, unknown> = {}) {
  const now = Date.now()
  return {
    id: 'custom:test-curl',
    name: 'Test Curl',
    kind: 'weight_reps',
    equipment: 'dumbbell',
    primaryMuscles: ['biceps'],
    secondaryMuscles: [],
    perHand: true,
    isCustom: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

export function exerciseMetaDoc(updatedAt: number, overrides: Record<string, unknown> = {}) {
  return {
    exerciseId: 'lib:Barbell_Bench_Press_-_Medium_Grip',
    notes: 'elbows tucked',
    goal: { weightKg: 100, reps: 5, createdAt: updatedAt },
    step: { kg: 2.5, lb: 5 },
    updatedAt,
    ...overrides,
  }
}

export function bodyweightDoc(date: string, weightKg: number, updatedAt = Date.now()) {
  return { id: `bw-${date}`, date, weightKg, updatedAt }
}

/** Full seed used by the CLI round-trip test. */
export function seedOps(): unknown[] {
  const now = Date.now()
  const bodyweightDate = new Date(now).toISOString().slice(0, 10)
  return [
    { type: 'set', collection: 'meta', key: 'settings', data: settingsDoc(now) },
    { type: 'set', collection: 'routines', key: 'routine-1', data: routineDoc('routine-1', { updatedAt: now }) },
    { type: 'set', collection: 'workouts', key: 'workout-1', data: workoutDoc('workout-1', { updatedAt: now }) },
    { type: 'set', collection: 'exercises', key: 'custom:test-curl', data: customExerciseDoc({ updatedAt: now }) },
    { type: 'set', collection: 'exerciseMeta', key: 'lib:Barbell_Bench_Press_-_Medium_Grip', data: exerciseMetaDoc(now) },
    { type: 'set', collection: 'bodyweight', key: `bw-${bodyweightDate}`, data: bodyweightDoc(bodyweightDate, 82.4, now) },
  ]
}

export function withoutExportedAt(data: ExportData): Omit<ExportData, 'exportedAt'> {
  const { exportedAt: _exportedAt, ...rest } = data
  return rest
}

export function removeTestUsers(users: TestUser[]): Promise<void[]> {
  return Promise.all(users.map((user) => cleanupUser(user)))
}
