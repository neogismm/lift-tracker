import { describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../domain/defaults'
import type { ExportData } from '../domain/types'
import { createLocalStore } from './localStore'
import { bodyweightIdFor } from './store'

function memStorage(): Storage {
  const m = new Map<string, string>()
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size
    },
  }
}

const entry = (date: string, weightKg: number) => ({ id: `caller-${date}`, date, weightKg, updatedAt: 0 })

const emptyExport = (): ExportData => ({
  version: 1,
  exportedAt: 0,
  settings: defaultSettings(),
  routines: [],
  workouts: [],
  customExercises: [],
  exerciseMeta: [],
})

describe('localStore bodyweight', () => {
  it('starts with an empty, ready snapshot', () => {
    const store = createLocalStore(memStorage())
    expect(store.getSnapshot()).toMatchObject({ ready: true, bodyweight: [] })
  })

  it('keeps one entry per date and sorts newest first', () => {
    const store = createLocalStore(memStorage())
    store.saveBodyweight(entry('2026-01-02', 80))
    store.saveBodyweight(entry('2026-01-04', 82))
    store.saveBodyweight(entry('2026-01-03', 81))

    expect(store.getSnapshot().bodyweight?.map((e) => e.date)).toEqual(['2026-01-04', '2026-01-03', '2026-01-02'])
    // The id is derived from the date, even if the caller passed another one.
    expect(store.getSnapshot().bodyweight?.map((e) => e.id)).toEqual([
      bodyweightIdFor('2026-01-04'),
      bodyweightIdFor('2026-01-03'),
      bodyweightIdFor('2026-01-02'),
    ])

    store.saveBodyweight(entry('2026-01-04', 82.5))
    const entries = store.getSnapshot().bodyweight!
    expect(entries).toHaveLength(3)
    expect(entries[0]).toMatchObject({ date: '2026-01-04', weightKg: 82.5 })
  })

  it('keeps Settings.bodyweightKg on the newest date, not the last write', () => {
    const store = createLocalStore(memStorage())
    store.saveBodyweight(entry('2026-01-04', 82))
    store.saveBodyweight(entry('2026-01-01', 85))
    expect(store.getSnapshot().settings.bodyweightKg).toBe(82)

    // Replacing an older day does not move the setting.
    store.saveBodyweight(entry('2026-01-01', 84))
    expect(store.getSnapshot().settings.bodyweightKg).toBe(82)

    // Replacing the newest day does.
    store.saveBodyweight(entry('2026-01-04', 81.2))
    expect(store.getSnapshot().settings.bodyweightKg).toBe(81.2)
  })

  it('deletes entries and moves the setting to the next newest', () => {
    const store = createLocalStore(memStorage())
    store.saveBodyweight(entry('2026-01-01', 85))
    store.saveBodyweight(entry('2026-01-04', 82))

    store.deleteBodyweight(bodyweightIdFor('2026-01-04'))
    expect(store.getSnapshot().bodyweight?.map((e) => e.date)).toEqual(['2026-01-01'])
    expect(store.getSnapshot().settings.bodyweightKg).toBe(85)

    store.deleteBodyweight(bodyweightIdFor('2026-01-01'))
    expect(store.getSnapshot().bodyweight).toEqual([])
    // Empty log: keep the last known value (old exports carry bodyweightKg without entries).
    expect(store.getSnapshot().settings.bodyweightKg).toBe(85)
  })

  it('notifies subscribers and persists to storage', () => {
    const storage = memStorage()
    const store = createLocalStore(storage)
    const listener = vi.fn()
    store.subscribe(listener)
    store.saveBodyweight(entry('2026-01-02', 80))
    expect(listener).toHaveBeenCalledTimes(1)

    const reopened = createLocalStore(storage)
    expect(reopened.getSnapshot().bodyweight).toEqual([expect.objectContaining({ date: '2026-01-02', weightKg: 80 })])
    expect(reopened.getSnapshot().settings.bodyweightKg).toBe(80)
  })
})

describe('localStore replaceAll', () => {
  it('imports bodyweight sorted and syncs bodyweightKg', async () => {
    const store = createLocalStore(memStorage())
    await store.replaceAll({
      ...emptyExport(),
      settings: { ...defaultSettings(), bodyweightKg: 99 },
      bodyweight: [entry('2026-01-01', 85), entry('2026-01-10', 82), entry('2026-01-05', 83)],
    })
    expect(store.getSnapshot().bodyweight?.map((e) => e.date)).toEqual(['2026-01-10', '2026-01-05', '2026-01-01'])
    expect(store.getSnapshot().settings.bodyweightKg).toBe(82)
  })

  it('accepts exports made before the bodyweight log existed', async () => {
    const store = createLocalStore(memStorage())
    store.saveBodyweight(entry('2026-01-01', 85))
    await store.replaceAll({ ...emptyExport(), settings: { ...defaultSettings(), bodyweightKg: 84 } })
    expect(store.getSnapshot().bodyweight).toEqual([])
    // No entries to sync from: keep the old export's setting.
    expect(store.getSnapshot().settings.bodyweightKg).toBe(84)
  })
})
