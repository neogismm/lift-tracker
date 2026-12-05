import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parseImport } from '../../src/domain/exportImport'
import {
  applyOps,
  closeDb,
  createTestUser,
  db,
  removeTestUsers,
  seedOps,
  signInAs,
  stack,
  withoutExportedAt,
  workoutDoc,
  type TestUser,
} from './helpers'

const cliPath = fileURLToPath(new URL('../../scripts/db/cli.mjs', import.meta.url))
const users: TestUser[] = []
let alice: TestUser
let bob: TestUser
let tempDir: string
let exportFile: string
let secondExportFile: string

function runCli(args: string[]) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    encoding: 'utf8',
    env: { ...process.env, DATABASE_URL: stack().dbUrl },
    timeout: 60_000,
  })
}

beforeAll(async () => {
  alice = await createTestUser('db-cli-alice')
  bob = await createTestUser('db-cli-bob')
  users.push(alice, bob)
  const client = await signInAs(alice)
  const { stale } = await applyOps(client, seedOps())
  expect(stale).toEqual([])
  tempDir = mkdtempSync(join(tmpdir(), 'lift-tracker-db-'))
  exportFile = join(tempDir, 'alice.json')
  secondExportFile = join(tempDir, 'bob.json')
})

afterAll(async () => {
  await removeTestUsers(users)
  await closeDb()
  if (tempDir) rmSync(tempDir, { recursive: true, force: true })
})

describe('db CLI', () => {
  it('lists accounts with sign-in state and workout counts', () => {
    const result = runCli(['users', '--json'])
    expect(result.status, result.stderr).toBe(0)

    const rows = JSON.parse(result.stdout) as Array<Record<string, unknown>>
    const row = rows.find((account) => account.email === alice.email)
    expect(row).toBeDefined()
    expect(Object.keys(row as object)).toEqual(['email', 'user_id', 'created_at', 'last_sign_in_at', 'workouts'])
    expect(row?.workouts).toBe(1)
  })

  it('exports the app ExportData v1 format', () => {
    const result = runCli(['export', alice.email, exportFile])
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain(`Exported ${alice.email}`)

    const parsed = parseImport(readFileSync(exportFile, 'utf8'))
    expect(parsed.version).toBe(1)
    expect(parsed.workouts).toHaveLength(1)
    expect(parsed.routines).toHaveLength(1)
    expect(parsed.customExercises).toHaveLength(1)
    expect(parsed.exerciseMeta).toHaveLength(1)
    expect(parsed.bodyweight).toHaveLength(1)
    expect(parsed.settings.updatedAt).toBeGreaterThan(0)
    expect(parsed.workouts[0].exercises).toHaveLength(2)
  })

  it('exports a user with no data at all (every collection empty)', async () => {
    const empty = await createTestUser('db-cli-empty')
    users.push(empty)
    const file = join(tempDir, 'empty.json')
    const result = runCli(['export', empty.email, file])
    expect(result.status, result.stderr).toBe(0)
    const parsed = parseImport(readFileSync(file, 'utf8'))
    expect(parsed.workouts).toEqual([])
    expect(parsed.customExercises).toEqual([])
  })

  it('round-trips an export through import into another user', () => {
    const imported = runCli(['import', bob.email, exportFile, '--yes'])
    expect(imported.status, imported.stderr).toBe(0)
    expect(imported.stdout).toContain(`Imported into ${bob.email}`)

    const reexported = runCli(['export', bob.email, secondExportFile])
    expect(reexported.status, reexported.stderr).toBe(0)

    const a = withoutExportedAt(parseImport(readFileSync(exportFile, 'utf8')))
    const b = withoutExportedAt(parseImport(readFileSync(secondExportFile, 'utf8')))
    expect(b).toEqual(a)
  })

  it('tombstones documents that are not in the imported file', async () => {
    const client = await signInAs(bob)
    const extraId = `extra-${randomUUID()}`
    await applyOps(client, [{ type: 'set', collection: 'workouts', key: extraId, data: workoutDoc(extraId) }])

    const imported = runCli(['import', bob.email, exportFile, '--yes'])
    expect(imported.status, imported.stderr).toBe(0)

    const rows = await db()`
      select deleted, data from public.workouts where user_id = ${bob.id} and id = ${extraId}
    `
    expect(rows).toHaveLength(1)
    expect(rows[0].deleted).toBe(true)
    expect(rows[0].data).toEqual({})
  })

  it('refuses to replace data without --yes', async () => {
    const result = runCli(['import', alice.email, exportFile])
    expect(result.status).toBe(1)
    expect(result.stdout).toContain('Refusing to replace data without --yes')

    const [{ count }] = await db()`
      select count(*)::int as count from public.workouts where user_id = ${alice.id} and not deleted
    `
    expect(count).toBe(1)
  })

  it('refuses unknown users and invalid export files', async () => {
    const unknown = runCli(['import', `missing-${randomUUID()}@example.test`, exportFile, '--yes'])
    expect(unknown.status).toBe(1)
    expect(unknown.stderr).toContain('no auth.users account')

    const invalidFile = join(tempDir, 'invalid.json')
    writeFileSync(invalidFile, JSON.stringify({ version: 1, workouts: [{ name: 'no id' }] }))
    const invalid = runCli(['import', alice.email, invalidFile, '--yes'])
    expect(invalid.status).toBe(1)
    expect(invalid.stderr).toContain('invalid export file')
  })
})
