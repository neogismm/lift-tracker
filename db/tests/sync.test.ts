import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  anonClient,
  createTestUser,
  signInAs,
  removeTestUsers,
  db,
  closeDb,
  applyOps,
  pull,
  findRow,
  workoutDoc,
  settingsDoc,
  type TestUser,
} from './helpers'

const users: TestUser[] = []
let alice: TestUser
let bob: TestUser
let aliceClient: Awaited<ReturnType<typeof signInAs>>
let bobClient: Awaited<ReturnType<typeof signInAs>>

beforeAll(async () => {
  alice = await createTestUser('db-rls-alice')
  bob = await createTestUser('db-rls-bob')
  users.push(alice, bob)
  aliceClient = await signInAs(alice)
  bobClient = await signInAs(bob)
})

afterAll(async () => {
  await removeTestUsers(users)
  await closeDb()
})

describe('per-user isolation', () => {
  it('lets any signed-in user write and pull their own documents', async () => {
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

  it("cannot read or change another user's rows through the tables", async () => {
    const key = `protected-${randomUUID()}`
    await applyOps(aliceClient, [
      { type: 'set', collection: 'workouts', key, data: workoutDoc(key, { name: 'alice original' }) },
    ])

    // Bob's direct update matches no row, so it changes nothing and reports no error.
    const update = await bobClient.from('workouts').update({ data: { hacked: true } }).eq('id', key).select('id')
    expect(update.error).toBeNull()
    expect(update.data).toEqual([])

    // Bob cannot insert a row owned by Alice: the policy's WITH CHECK rejects it.
    const insert = await bobClient
      .from('workouts')
      .insert({ user_id: alice.id, id: `hack-${randomUUID()}`, data: workoutDoc('hack'), updated_at: Date.now() })
    expect(insert.error?.code).toBe('42501')

    const [stored] = await db()`
      select data from public.workouts where user_id = ${alice.id} and id = ${key}
    `
    expect(stored.data.name).toBe('alice original')
    expect(stored.data).not.toHaveProperty('hacked')
  })

  it('rejects anon calls to apply_ops and pull_changes with 42501', async () => {
    const anon = anonClient()
    const key = `anon-${randomUUID()}`

    const write = await anon.rpc('apply_ops', {
      ops: [{ type: 'set', collection: 'workouts', key, data: workoutDoc(key) }],
    })
    expect(write.error?.code).toBe('42501')

    const read = await anon.rpc('pull_changes', { since: null })
    expect(read.error?.code).toBe('42501')

    const [{ count }] = await db()`select count(*)::int as count from public.workouts where id = ${key}`
    expect(count).toBe(0)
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

  it('rejects a document over 256 KB with 22023 and writes nothing', async () => {
    const smallKey = `small-${randomUUID()}`
    const bigKey = `big-${randomUUID()}`
    const oversized = { ...workoutDoc(bigKey), notes: 'x'.repeat(300_000) }

    const { error } = await aliceClient.rpc('apply_ops', {
      ops: [
        { type: 'set', collection: 'workouts', key: smallKey, data: workoutDoc(smallKey) },
        { type: 'set', collection: 'workouts', key: bigKey, data: oversized },
      ],
    })
    expect(error?.code).toBe('22023')

    // The whole call is one transaction: neither the oversized document nor the valid one landed.
    const rows = await db()`
      select id from public.workouts where user_id = ${alice.id} and id in (${smallKey}, ${bigKey})
    `
    expect(rows).toEqual([])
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
