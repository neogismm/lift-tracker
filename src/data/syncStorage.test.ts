// The IndexedDB adapter is thin but important: a reload must bring back the cache, outbox and
// cursor together. fake-indexeddb gives the adapter a real (in-memory) IndexedDB implementation.
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import type { CachedDoc, StoredOp } from './syncEngine'
import { clearSyncStorage, syncStorage } from './syncStorage'

const wire = (key: string): StoredOp => ({
  id: `op-${key}`,
  ops: [{ type: 'set', collection: 'routines', key, data: { id: key, name: key, updatedAt: 1 } }],
})

describe('syncStorage (IndexedDB)', () => {
  beforeEach(async () => {
    await clearSyncStorage()
  })

  it('round-trips cached documents, the ordered outbox and the cursor per user', async () => {
    const storage = syncStorage()
    const docs: CachedDoc[] = [
      { collection: 'routines', key: 'r1', data: { id: 'r1', name: 'A', updatedAt: 1 } },
      { collection: 'meta', key: 'settings', data: { unit: 'lb', updatedAt: 2 } },
    ]
    const outbox = [wire('r1'), wire('r2')]
    await storage.save('user-1', docs, outbox, '2026-12-01T10:00:00.000+00:00')
    await storage.save('user-2', [{ collection: 'workouts', key: 'w1', data: { id: 'w1' } }], [], null)

    const loaded = await storage.load('user-1')
    expect(loaded?.cursor).toBe('2026-12-01T10:00:00.000+00:00')
    expect(loaded?.outbox).toEqual(outbox)
    expect(loaded?.docs).toEqual(expect.arrayContaining(docs))
    expect(loaded?.docs).toHaveLength(2)

    expect(await storage.load('nobody')).toBeNull()
  })

  it('replaces documents, removes deleted ones and forgets everything on clear', async () => {
    const storage = syncStorage()
    await storage.save(
      'user-1',
      [
        { collection: 'routines', key: 'r1', data: { id: 'r1', name: 'A' } },
        { collection: 'routines', key: 'r2', data: { id: 'r2', name: 'B' } },
      ],
      [wire('r1')],
      null,
    )

    await storage.save('user-1', [{ collection: 'routines', key: 'r2', data: null }], [wire('r1'), wire('r2')], 'cursor-1')
    const loaded = await storage.load('user-1')
    expect(loaded?.docs).toEqual([{ collection: 'routines', key: 'r1', data: { id: 'r1', name: 'A' } }])
    expect(loaded?.outbox).toEqual([wire('r1'), wire('r2')])
    expect(loaded?.cursor).toBe('cursor-1')

    await clearSyncStorage()
    expect(await storage.load('user-1')).toBeNull()
  })
})
