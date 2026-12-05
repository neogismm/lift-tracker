import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestUser, invite, signInAs, removeTestUsers, db, closeDb, applyOps, pull, findRow, workoutDoc, settingsDoc, type TestUser } from './helpers'

const users: TestUser[] = []
let alice: TestUser
let bob: TestUser
let aliceClient: Awaited<ReturnType<typeof signInAs>>
let bobClient: Awaited<ReturnType<typeof signInAs>>

beforeAll(async () => {
  alice = await createTestUser('db-rls-alice')
  bob = await createTestUser('db-rls-bob')
  users.push(alice, bob)
  await invite(alice)
  await invite(bob)
  aliceClient = await signInAs(alice)
  bobClient = await signInAs(bob)
})

afterAll(async () => {
  await removeTestUsers(users)
  await closeDb()
})

describe('row level security and invites', () => {
  it('isolates two users', async () => {
    const aKey = `a-only-${randomUUID()}`
    const bKey = `b-only-${randomUUID()}`
    await applyOps(aliceClient, [{ type: 'set', collection: 'workouts', key: aKey, data: workoutDoc(aKey) }])
    await applyOps(bobClient, [{ type: 'set', collection: 'workouts', key: bKey, data: workoutDoc(bKey) }])

    const aRows = await pull(aliceClient)
    const bRows = await pull(bobClient)
    expect(findRow(aRows, 'workouts', aKey)).toBeDefined()
    expect(findRow(aRows, 'workouts', bKey)).toBeUndefined()
    expect(findRow(bRows, 'workouts', bKey)).toBeDefined()
    expect(findRow(bRows, 'workouts', aKey)).toBeUndefined()

    // The plain table read (RLS policy) must be isolated too.
    const { data: leaked, error } = await bobClient.from('workouts').select('id').eq('id', aKey)
    expect(error).toBeNull()
    expect(leaked).toEqual([])
  })

  it('denies uninvited accounts (42501) and hides their own rows', async () => {
    const carol = await createTestUser('db-rls-carol')
    users.push(carol)
    const client = await signInAs(carol)
    const key = `carol-${randomUUID()}`

    // A row exists for Carol, inserted with the admin connection, but RLS must hide it.
    await db()`
      insert into public.workouts (user_id, id, data, updated_at)
      values (${carol.id}, ${key}, ${db().json(workoutDoc(key))}, ${Date.now()})
    `
    const { data: visible, error: selectError } = await client.from('workouts').select('id')
    expect(selectError).toBeNull()
    expect(visible).toEqual([])

    const write = await client.rpc('apply_ops', {
      ops: [{ type: 'set', collection: 'workouts', key, data: workoutDoc(key) }],
    })
    expect(write.error?.code).toBe('42501')

    const read = await client.rpc('pull_changes', { since: null })
    expect(read.error?.code).toBe('42501')
  })

  it('matches invite emails case-insensitively', async () => {
    const claims = JSON.stringify({ email: alice.email.toUpperCase() })
    const allowed = await db().begin(async (tx) => {
      await tx.unsafe('set local role authenticated')
      await tx`select set_config('request.jwt.claims', ${claims}, true)`
      const [row] = await tx`select public.is_allowed() as allowed`
      return row.allowed as boolean
    })
    expect(allowed).toBe(true)

    const stranger = JSON.stringify({ email: `Not-Invited-${randomUUID()}@Example.Test` })
    const denied = await db().begin(async (tx) => {
      await tx.unsafe('set local role authenticated')
      await tx`select set_config('request.jwt.claims', ${stranger}, true)`
      const [row] = await tx`select public.is_allowed() as allowed`
      return row.allowed as boolean
    })
    expect(denied).toBe(false)
  })
})

describe('apply_ops', () => {
  it('keeps the newest set, reports stale writes, tombstones, then revives', async () => {
    const key = `w-${randomUUID()}`
    const newest = await applyOps(aliceClient, [
      {
        type: 'set',
        collection: 'workouts',
        key,
        data: workoutDoc(key, { name: 'newest', updatedAt: 5_000 }),
      },
    ])
    expect(newest.stale).toEqual([])

    const stale = await applyOps(aliceClient, [
      {
        type: 'set',
        collection: 'workouts',
        key,
        data: workoutDoc(key, { name: 'older', updatedAt: 4_000 }),
      },
    ])
    expect(stale.stale).toEqual([{ collection: 'workouts', key }])
    expect(findRow(await pull(aliceClient), 'workouts', key)?.data.name).toBe('newest')

    await applyOps(aliceClient, [{ type: 'delete', collection: 'workouts', key, at: 6_000 }])
    const tombstone = await db()`select deleted, data from public.workouts where user_id = ${alice.id} and id = ${key}`
    expect(tombstone[0].deleted).toBe(true)
    expect(tombstone[0].data).toEqual({})
    expect(findRow(await pull(aliceClient), 'workouts', key)).toBeUndefined()

    const revived = await applyOps(aliceClient, [
      {
        type: 'set',
        collection: 'workouts',
        key,
        data: workoutDoc(key, { name: 'revived', updatedAt: 7_000 }),
      },
    ])
    expect(revived.stale).toEqual([])
    const row = findRow(await pull(aliceClient), 'workouts', key)
    expect(row?.deleted).toBe(false)
    expect(row?.data.name).toBe('revived')
  })

  it('merge deletes null fields and keeps the newest updatedAt', async () => {
    await applyOps(aliceClient, [
      {
        type: 'set',
        collection: 'meta',
        key: 'settings',
        data: settingsDoc(1_000, { bodyweightKg: 80 }),
      },
    ])
    await applyOps(aliceClient, [
      { type: 'merge', collection: 'meta', key: 'settings', data: { bodyweightKg: null, updatedAt: 900 } },
    ])
    let settings = findRow(await pull(aliceClient), 'meta', 'settings')
    expect(settings?.data).not.toHaveProperty('bodyweightKg')
    expect(settings?.data.updatedAt).toBe(1_000)
    const stored = await db()`select updated_at from public.settings where user_id = ${alice.id}`
    expect(stored[0].updated_at).toBe('1000')

    await applyOps(aliceClient, [
      { type: 'merge', collection: 'meta', key: 'settings', data: { weeklyTarget: 4, updatedAt: 2_000 } },
    ])
    settings = findRow(await pull(aliceClient), 'meta', 'settings')
    expect(settings?.data.weeklyTarget).toBe(4)
    expect(settings?.data.updatedAt).toBe(2_000)
  })
})

describe('pull_changes', () => {
  it('excludes tombstones from a full pull, includes them from a cursor, and replays the last minute', async () => {
    const baselineKey = `cursor-${randomUUID()}`
    await applyOps(aliceClient, [
      { type: 'set', collection: 'workouts', key: baselineKey, data: workoutDoc(baselineKey) },
    ])
    const baseline = await pull(aliceClient)
    const cursor = baseline.map((row) => row.synced_at).sort().at(-1) as string
    expect(cursor).toBeTruthy()

    await applyOps(aliceClient, [
      { type: 'delete', collection: 'workouts', key: baselineKey, at: Date.now() + 10_000 },
    ])
    const withTombstones = await pull(aliceClient, cursor)
    expect(findRow(withTombstones, 'workouts', baselineKey)?.deleted).toBe(true)
    expect(findRow(await pull(aliceClient), 'workouts', baselineKey)).toBeUndefined()

    // Two live rows with controlled sync times: 30s ago is inside the 1-minute overlap, 2min is not.
    const oldKey = `old-${randomUUID()}`
    const recentKey = `recent-${randomUUID()}`
    await applyOps(aliceClient, [
      { type: 'set', collection: 'workouts', key: oldKey, data: workoutDoc(oldKey) },
      { type: 'set', collection: 'workouts', key: recentKey, data: workoutDoc(recentKey) },
    ])
    await db().begin(async (tx) => {
      await tx.unsafe('set local session_replication_role = replica')
      await tx`update public.workouts set synced_at = now() - interval '2 minutes' where user_id = ${alice.id} and id = ${oldKey}`
      await tx`update public.workouts set synced_at = now() - interval '30 seconds' where user_id = ${alice.id} and id = ${recentKey}`
    })

    const replay = await pull(aliceClient, new Date().toISOString())
    expect(findRow(replay, 'workouts', recentKey)).toBeDefined()
    expect(findRow(replay, 'workouts', oldKey)).toBeUndefined()
  })
})
