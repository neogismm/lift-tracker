import { describe, expect, it } from 'vitest'
import { dragCenterY, edgeScrollVelocity, insertionIndex, reorderSlots } from './reorder'

describe('reorderSlots', () => {
  it('moves the gap to the final index and hides the source item', () => {
    expect(reorderSlots(4, 0, 2)).toEqual([
      { kind: 'item', index: 1 },
      { kind: 'item', index: 2 },
      { kind: 'gap' },
      { kind: 'item', index: 3 },
    ])
    expect(reorderSlots(4, 3, 0)).toEqual([
      { kind: 'gap' },
      { kind: 'item', index: 0 },
      { kind: 'item', index: 1 },
      { kind: 'item', index: 2 },
    ])
  })

  it('keeps a gap in place when the index does not change', () => {
    expect(reorderSlots(3, 1, 1)).toEqual([{ kind: 'item', index: 0 }, { kind: 'gap' }, { kind: 'item', index: 2 }])
  })

  it('clamps the target and returns every item for an invalid source', () => {
    expect(reorderSlots(3, 0, 99)).toEqual([
      { kind: 'item', index: 1 },
      { kind: 'item', index: 2 },
      { kind: 'gap' },
    ])
    expect(reorderSlots(3, 0, -5)).toEqual([
      { kind: 'gap' },
      { kind: 'item', index: 1 },
      { kind: 'item', index: 2 },
    ])
    expect(reorderSlots(3, 9, 0)).toEqual([
      { kind: 'item', index: 0 },
      { kind: 'item', index: 1 },
      { kind: 'item', index: 2 },
    ])
    expect(reorderSlots(0, 0, 0)).toEqual([])
  })
})

describe('insertionIndex', () => {
  const centers = [50, 150, 350] // A, B, D when C is dragged

  it('counts the items whose midpoint is above the drag centre', () => {
    expect(insertionIndex(centers, 0)).toBe(0)
    expect(insertionIndex(centers, 100)).toBe(1)
    expect(insertionIndex(centers, 250)).toBe(2)
    expect(insertionIndex(centers, 1000)).toBe(3)
  })

  it('keeps the original index at rest and is monotonic', () => {
    expect(insertionIndex([150, 250, 350], 250)).toBe(1)
    let last = 0
    for (let y = 0; y < 500; y += 10) {
      const n = insertionIndex(centers, y)
      expect(n).toBeGreaterThanOrEqual(last)
      last = n
    }
  })
})

describe('dragCenterY', () => {
  it('converts a viewport pointer to the ghost centre in document space', () => {
    expect(dragCenterY(300, 20, 500, 120)).toBe(840)
    expect(dragCenterY(100, 0, 0, 80)).toBe(140)
  })
})

describe('edgeScrollVelocity', () => {
  it('is zero away from the edges', () => {
    expect(edgeScrollVelocity(400, 800)).toBe(0)
    expect(edgeScrollVelocity(84, 800)).toBe(0)
    expect(edgeScrollVelocity(716, 800)).toBe(0)
  })

  it('ramps up towards the edges and caps at max', () => {
    expect(edgeScrollVelocity(0, 800)).toBe(-16)
    expect(edgeScrollVelocity(42, 800)).toBe(-8)
    expect(edgeScrollVelocity(800, 800)).toBe(16)
    expect(edgeScrollVelocity(1200, 800)).toBe(16)
    expect(edgeScrollVelocity(-50, 800)).toBe(-16)
  })

  it('handles tiny viewports and disabled edges', () => {
    expect(edgeScrollVelocity(10, 100, 84, 16)).toBe(-13)
    expect(edgeScrollVelocity(10, 0)).toBe(0)
    expect(edgeScrollVelocity(10, 800, 0)).toBe(0)
  })
})
