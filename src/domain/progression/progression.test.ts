import { describe, expect, it } from 'vitest'
import type { ExerciseSession } from '../history'
import { unitToKg } from '../units'
import { exercise, hold, input, reps, seconds, session, sessions, set, sets, weights } from './fixtures'
import { suggestNext, type SuggestInput } from './index'

const suggest = (over: Partial<SuggestInput>) => suggestNext(input(over))
const lb = (v: number) => unitToKg(v, 'lb')

describe('rule 1: no suggestion', () => {
  it('returns null without history', () => {
    expect(suggest({ history: [] })).toBeNull()
  })

  it('returns null for distance exercises', () => {
    const history = sessions([{ ...set(undefined, undefined), meters: 3000, seconds: 1200 }])
    expect(suggest({ exercise: exercise('distance'), history })).toBeNull()
  })

  it('treats warmup-only and drop-only sessions as no history', () => {
    const warm = [set(40, 10, { type: 'warmup' }), set(50, 5, { type: 'warmup' })]
    const drop = [set(50, 12, { type: 'drop' })]
    expect(suggest({ history: sessions(warm, drop) })).toBeNull()
  })

  it('ignores sets without reps and sets not ticked done', () => {
    const notDone: ExerciseSession = { ...session(2, []), sets: [set(60, 10, { done: false })] }
    expect(suggest({ history: [notDone, ...sessions([set(60, undefined)])] })).toBeNull()
  })

  it('skips a warmup-only session and uses the one before it', () => {
    const s = suggest({ history: sessions([set(40, 10, { type: 'warmup' })], sets(3, 60, 8)) })
    expect(s?.kind).toBe('add_reps')
    expect(reps(s)).toEqual([9, 9, 9])
  })
})

describe('rule 5: in range → add reps', () => {
  it('adds one rep per set at the same weight', () => {
    const s = suggest({ history: sessions(sets(3, 60, 8)) })
    expect(s).toEqual({
      kind: 'add_reps',
      sets: [
        { weightKg: 60, reps: 9 },
        { weightKg: 60, reps: 9 },
        { weightKg: 60, reps: 9 },
      ],
      reason: '3×8 @ 60 kg → +1 rep per set (max 10)',
    })
  })

  it('handles different reps per set and caps at repMax', () => {
    const s = suggest({ history: sessions([set(60, 10), set(60, 9), set(60, 8)]) })
    expect(reps(s)).toEqual([10, 10, 9])
    expect(s?.reason).toBe('10/9/8 @ 60 kg → +1 rep per set (max 10)')
    expect(reps(suggest({ history: sessions([set(60, 8), set(60, 7), set(60, 6)]) }))).toEqual([9, 8, 7])
  })

  it('caps sets that went past repMax while others fell short', () => {
    expect(reps(suggest({ history: sessions([set(60, 12), set(60, 10), set(60, 8)]) }))).toEqual([10, 10, 9])
  })

  it('one session below repMin is not a deload yet', () => {
    const s = suggest({ history: sessions([set(60, 6), set(60, 5), set(60, 4)]) })
    expect(s?.kind).toBe('add_reps')
    expect(reps(s)).toEqual([7, 6, 5])
  })
})

describe('rule 4: hit the top → add weight', () => {
  it('kg: +1 step (2.5), reps back to repMin', () => {
    const s = suggest({ history: sessions(sets(3, 60, 10)) })
    expect(s).toEqual({
      kind: 'add_weight',
      sets: [
        { weightKg: 62.5, reps: 5 },
        { weightKg: 62.5, reps: 5 },
        { weightKg: 62.5, reps: 5 },
      ],
      reason: '3×10 @ 60 kg → +2.5 kg',
    })
  })

  it('lb: +5 lb, returned in kg as an exact lb multiple', () => {
    const s = suggest({ unit: 'lb', step: 5, history: sessions(sets(3, lb(135), 10)) })
    expect(s?.kind).toBe('add_weight')
    expect(weights(s, 'lb')).toEqual([140, 140, 140])
    expect(s?.sets[0].weightKg).toBe(lb(140))
    expect(s?.reason).toBe('3×10 @ 135 lb → +5 lb')
  })

  it('uses the exercise step (dumbbell 2 kg)', () => {
    const s = suggest({ step: 2, exercise: exercise('weight_reps', { equipment: 'dumbbell', perHand: true }), history: sessions(sets(3, 20, 10)) })
    expect(weights(s)).toEqual([22, 22, 22])
  })

  it('reps past the top count as hitting it', () => {
    expect(suggest({ history: sessions([set(60, 12), set(60, 11), set(60, 10)]) })?.kind).toBe('add_weight')
  })

  it('RPE ≤ 7 on the last set → +2 steps', () => {
    const s = suggest({ history: sessions([...sets(2, 60, 10), set(60, 10, { rpe: 7 })]) })
    expect(weights(s)).toEqual([65, 65, 65])
    expect(s?.reason).toBe('3×10 @ 60 kg at RPE 7 → +5 kg')
  })

  it('only the last set’s RPE counts', () => {
    const s = suggest({ history: sessions([set(60, 10, { rpe: 6 }), set(60, 10), set(60, 10, { rpe: 8 })]) })
    expect(weights(s)).toEqual([62.5, 62.5, 62.5])
  })

  it('RPE ≤ 7 but +2 steps unrealistic → +1 step', () => {
    // 20×10 → e1RM 26.7: 25 kg ≈ 2 reps (no), 22.5 kg ≈ 5 reps (ok)
    const s = suggest({ history: sessions([...sets(2, 20, 10), set(20, 10, { rpe: 7 })]) })
    expect(s?.kind).toBe('add_weight')
    expect(weights(s)).toEqual([22.5, 22.5, 22.5])
  })

  it('RPE 10 at the top → repeat once', () => {
    const s = suggest({ history: sessions([...sets(2, 60, 10), set(60, 10, { rpe: 10 })]) })
    expect(s).toEqual({
      kind: 'repeat',
      sets: [
        { weightKg: 60, reps: 10 },
        { weightKg: 60, reps: 10 },
        { weightKg: 60, reps: 10 },
      ],
      reason: '3×10 @ 60 kg was max effort → repeat once',
    })
  })

  it('a failure-type last set → repeat once', () => {
    expect(suggest({ history: sessions([...sets(2, 60, 10), set(60, 10, { type: 'failure' })]) })?.kind).toBe('repeat')
  })

  it('…then jumps next time even if it was max effort again', () => {
    const top10 = () => [...sets(2, 60, 10), set(60, 10, { rpe: 10 })]
    const s = suggest({ history: sessions(top10(), top10()) })
    expect(s?.kind).toBe('add_weight')
    expect(weights(s)).toEqual([62.5, 62.5, 62.5])
  })

  it('previous session at the top with a lighter weight was not a repeat', () => {
    const s = suggest({ history: sessions([...sets(2, 60, 10), set(60, 10, { rpe: 10 })], sets(3, 57.5, 10)) })
    expect(s?.kind).toBe('repeat')
  })

  it('needs every prescribed set at the top', () => {
    const s = suggest({ history: sessions([set(60, 10)]) })
    expect(s?.kind).toBe('add_reps')
    expect(weights(s)).toEqual([60, 60, 60])
    expect(reps(s)).toEqual([10, 10, 10])
    expect(s?.reason).toBe('1×10 @ 60 kg → 10 reps on all 3 sets first')
    // …but one set is enough when one set is prescribed.
    const one = suggest({ target: { sets: 1, repMin: 5, repMax: 10 }, history: sessions([set(60, 10)]) })
    expect(one?.sets).toEqual([{ weightKg: 62.5, reps: 5 }])
  })

  it('mixed weights: sets below the heaviest do not hit the top', () => {
    const s = suggest({ history: sessions([set(60, 10), set(60, 10), set(57.5, 10)]) })
    expect(s?.kind).toBe('add_reps')
    expect(weights(s)).toEqual([60, 60, 60])
    // 57.5×10 ≈ 8 reps at 60
    expect(reps(s)).toEqual([10, 10, 8])
    expect(s?.reason).toBe('Mixed weights last time → all sets @ 60 kg')
  })

  it('every working set must reach the top, including extra ones', () => {
    const s = suggest({ history: sessions([...sets(3, 60, 10), set(60, 7)]) })
    expect(s?.kind).toBe('add_reps')
    expect(reps(s)).toEqual([10, 10, 10])
  })
})

describe('rule 4: realistic-jump check (small dumbbells)', () => {
  const db = exercise('weight_reps', { equipment: 'dumbbell', perHand: true })
  const dbIn = (history: ExerciseSession[]) => input({ exercise: db, step: 2, target: { sets: 3, repMin: 8, repMax: 12 }, history })

  it('10 kg × 12, step 2 → too big a jump, add reps past the top', () => {
    const s = suggestNext(dbIn(sessions(sets(3, 10, 12))))
    expect(s).toEqual({
      kind: 'add_reps',
      sets: [
        { weightKg: 10, reps: 13 },
        { weightKg: 10, reps: 13 },
        { weightKg: 10, reps: 13 },
      ],
      reason: '12 kg would only allow ~5 reps → add reps first',
    })
  })

  it('keeps adding reps until the jump is predicted to land in range', () => {
    const at15 = suggestNext(dbIn(sessions(sets(3, 10, 15))))
    expect(at15?.kind).toBe('add_reps')
    expect(reps(at15)).toEqual([16, 16, 16])
    expect(at15?.reason).toBe('12 kg would only allow ~7 reps → add reps first')

    const at16 = suggestNext(dbIn(sessions(sets(3, 10, 16))))
    expect(at16?.kind).toBe('add_weight')
    expect(weights(at16)).toEqual([12, 12, 12])
    expect(reps(at16)).toEqual([8, 8, 8])
    expect(at16?.reason).toBe('3×16 @ 10 kg → +2 kg')
  })

  it('adds reps per set', () => {
    expect(reps(suggestNext(dbIn(sessions([set(10, 14), set(10, 13), set(10, 12)]))))).toEqual([15, 14, 13])
  })

  it('jumps anyway once reps reach repMax + 5', () => {
    const at16 = suggestNext(dbIn(sessions(sets(3, 4, 16))))
    expect(at16?.kind).toBe('add_reps')
    expect(reps(at16)).toEqual([17, 17, 17])
    const at17 = suggestNext(dbIn(sessions(sets(3, 4, 17))))
    expect(at17?.kind).toBe('add_weight')
    expect(weights(at17)).toEqual([6, 6, 6])
    expect(reps(at17)).toEqual([8, 8, 8])
  })

  it('works in lb (25 → 30 lb is +20 %)', () => {
    const s = suggestNext({ ...dbIn(sessions(sets(3, lb(25), 12))), unit: 'lb', step: 5 })
    expect(s?.kind).toBe('add_reps')
    expect(weights(s, 'lb')).toEqual([25, 25, 25])
    expect(s?.reason).toBe('30 lb would only allow ~5 reps → add reps first')
  })
})

describe('rule 3: plateau / deload', () => {
  it('no rep improvement at the same weight over 3 sessions → −10 % snapped down, reps = repMin', () => {
    const s = suggest({
      history: sessions([set(60, 8), set(60, 8), set(60, 7)], [set(60, 8), set(60, 7), set(60, 7)], [set(60, 8), set(60, 8), set(60, 7)]),
    })
    expect(s).toEqual({
      kind: 'deload',
      sets: [
        { weightKg: 52.5, reps: 5 },
        { weightKg: 52.5, reps: 5 },
        { weightKg: 52.5, reps: 5 },
      ],
      reason: 'Stalled 3 sessions → deload to 52.5 kg',
    })
  })

  it('any newer session beating the oldest is not a plateau', () => {
    const base = [set(60, 8), set(60, 8), set(60, 7)]
    expect(suggest({ history: sessions([...sets(3, 60, 8)], base, base) })?.kind).toBe('add_reps')
    expect(suggest({ history: sessions(base, [...sets(3, 60, 8)], base) })?.kind).toBe('add_reps')
  })

  it('needs 3 sessions at the same weight', () => {
    const base = () => sets(3, 60, 8)
    expect(suggest({ history: sessions(base(), base()) })?.kind).toBe('add_reps')
    expect(suggest({ history: sessions(base(), base(), sets(3, 57.5, 8)) })?.kind).toBe('add_reps')
  })

  it('sitting at the top is not a plateau', () => {
    const s = suggest({ history: sessions(sets(3, 60, 10), sets(3, 60, 10), sets(3, 60, 10)) })
    expect(s?.kind).toBe('add_weight')
  })

  it('a set below repMin in 2 consecutive sessions → deload', () => {
    const s = suggest({ history: sessions([set(60, 6), set(60, 5), set(60, 4)], [set(60, 5), set(60, 5), set(60, 4)]) })
    expect(s?.kind).toBe('deload')
    expect(weights(s)).toEqual([52.5, 52.5, 52.5])
    expect(reps(s)).toEqual([5, 5, 5])
    expect(s?.reason).toBe('Under 5 reps 2 sessions in a row → deload to 52.5 kg')
  })

  it('lb: 135 → 120 lb', () => {
    const s = suggest({ unit: 'lb', step: 5, history: sessions(sets(3, lb(135), 7), sets(3, lb(135), 7), sets(3, lb(135), 7)) })
    expect(weights(s, 'lb')).toEqual([120, 120, 120])
  })

  it('never takes a loaded exercise to 0: resets reps instead', () => {
    const s = suggest({
      step: 2,
      target: { sets: 3, repMin: 8, repMax: 12 },
      history: sessions(sets(3, 2, 9), sets(3, 2, 9), sets(3, 2, 9)),
    })
    expect(s?.kind).toBe('deload')
    expect(weights(s)).toEqual([2, 2, 2])
    expect(reps(s)).toEqual([8, 8, 8])
    expect(s?.reason).toBe('Stalled 3 sessions → reset to 3×8 @ 2 kg')
  })
})

describe('rule 2: layoff', () => {
  const at = (daysAgo: number, s = sets(3, 100, 8)) => suggest({ history: [session(daysAgo, s)] })

  it('15 days → −5 %, same reps', () => {
    const s = at(15)
    expect(s).toEqual({
      kind: 'layoff',
      sets: [
        { weightKg: 95, reps: 8 },
        { weightKg: 95, reps: 8 },
        { weightKg: 95, reps: 8 },
      ],
      reason: '15 days off → ease back in at 95 kg (−5%)',
    })
  })

  it('30 days → −10 %', () => {
    const s = at(30)
    expect(weights(s)).toEqual([90, 90, 90])
    expect(s?.reason).toBe('30 days off → ease back in at 90 kg (−10%)')
  })

  it('boundaries: 14 days is not a layoff, 28 days is −5 %, just over 28 is −10 %', () => {
    expect(at(14)?.kind).toBe('add_reps')
    expect(weights(at(28))).toEqual([95, 95, 95])
    expect(weights(at(28.5))).toEqual([90, 90, 90])
    expect(at(14.2)?.reason).toBe('15 days off → ease back in at 95 kg (−5%)')
  })

  it('snaps down to the step', () => {
    expect(weights(at(15, sets(3, 60, 8)))).toEqual([55, 55, 55]) // 57 → 55
  })

  it('takes priority over deload and hitting the top', () => {
    const s = at(20, sets(3, 60, 10))
    expect(s?.kind).toBe('layoff')
    expect(reps(s)).toEqual([10, 10, 10])
  })

  it('lb: 135 lb, 30 days → 120 lb', () => {
    const s = suggest({ unit: 'lb', step: 5, history: [session(30, sets(3, lb(135), 8))] })
    expect(weights(s, 'lb')).toEqual([120, 120, 120])
  })

  it('cuts reps when the load cannot drop', () => {
    const bw = suggest({ exercise: exercise('bodyweight_reps'), history: [session(30, sets(3, undefined, 10))] })
    expect(bw?.kind).toBe('layoff')
    expect(weights(bw)).toEqual([undefined, undefined, undefined])
    expect(reps(bw)).toEqual([9, 9, 9])
    expect(bw?.reason).toBe('30 days off → ease back in at 3×9 @ bodyweight (−10%)')

    const tiny = suggest({ step: 2, target: { sets: 3, repMin: 8, repMax: 12 }, history: [session(30, sets(3, 2, 12))] })
    expect(weights(tiny)).toEqual([2, 2, 2])
    expect(reps(tiny)).toEqual([10, 10, 10])
  })
})

describe('rule 6: bodyweight', () => {
  const bw = exercise('bodyweight_reps')

  it('adds reps up to the top with no weight', () => {
    const s = suggest({ exercise: bw, history: sessions(sets(3, undefined, 8)) })
    expect(s?.kind).toBe('add_reps')
    expect(s?.sets).toEqual([{ reps: 9 }, { reps: 9 }, { reps: 9 }])
    expect(s?.reason).toBe('3×8 @ bodyweight → +1 rep per set (max 10)')
  })

  it('at the top → add one step of weight', () => {
    const s = suggest({ exercise: bw, history: sessions(sets(3, undefined, 10)) })
    expect(s).toEqual({
      kind: 'add_load',
      sets: [
        { weightKg: 2.5, reps: 5 },
        { weightKg: 2.5, reps: 5 },
        { weightKg: 2.5, reps: 5 },
      ],
      reason: '3×10 @ bodyweight → +2.5 kg',
    })
  })

  it('already weighted → one more step', () => {
    const s = suggest({ exercise: bw, history: sessions(sets(3, 10, 10)) })
    expect(weights(s)).toEqual([12.5, 12.5, 12.5])
    expect(s?.reason).toBe('3×10 @ +10 kg → +12.5 kg')
  })

  it('assisted (−20 kg) at the top → −15 kg with step 5', () => {
    const s = suggest({ exercise: bw, step: 5, history: sessions(sets(3, -20, 10)) })
    expect(s?.kind).toBe('add_load')
    expect(weights(s)).toEqual([-15, -15, -15])
    expect(reps(s)).toEqual([5, 5, 5])
    expect(s?.reason).toBe('3×10 @ 20 kg assist → 15 kg assist')
  })

  it('last step of assistance → plain bodyweight', () => {
    const s = suggest({ exercise: bw, step: 5, history: sessions(sets(3, -5, 10)) })
    expect(weights(s)).toEqual([undefined, undefined, undefined])
    expect(s?.reason).toBe('3×10 @ 5 kg assist → bodyweight')
  })

  it('RPE ≤ 7 → 2 steps; RPE 10 → repeat', () => {
    expect(weights(suggest({ exercise: bw, history: sessions([...sets(2, undefined, 10), set(undefined, 10, { rpe: 6 })]) }))).toEqual([5, 5, 5])
    expect(suggest({ exercise: bw, history: sessions([...sets(2, undefined, 10), set(undefined, 10, { rpe: 10 })]) })?.kind).toBe('repeat')
  })

  it('deload: more assistance, or fewer reps at bodyweight, or drop the added weight', () => {
    const stall = (w: number | undefined) => sessions(sets(3, w, 7), sets(3, w, 7), sets(3, w, 7))
    const assisted = suggest({ exercise: bw, step: 5, history: stall(-20) })
    expect(weights(assisted)).toEqual([-25, -25, -25])
    expect(assisted?.reason).toBe('Stalled 3 sessions → deload to 25 kg assist')

    const plain = suggest({ exercise: bw, history: stall(undefined) })
    expect(plain?.sets).toEqual([{ reps: 5 }, { reps: 5 }, { reps: 5 }])
    expect(plain?.reason).toBe('Stalled 3 sessions → reset to 3×5 @ bodyweight')

    const added = suggest({ exercise: bw, history: stall(2.5) })
    expect(weights(added)).toEqual([undefined, undefined, undefined])
    expect(added?.reason).toBe('Stalled 3 sessions → deload to bodyweight')
  })
})

describe('rule 7: duration', () => {
  const plank = exercise('duration')
  const target = { sets: 3, repMin: 0, repMax: 0, targetSeconds: 60 }
  const dur = (history: ExerciseSession[], over: Partial<SuggestInput> = {}) => suggest({ exercise: plank, target, history, ...over })

  it('below target → +5 s per set', () => {
    const s = dur(sessions([hold(45), hold(45), hold(45)]))
    expect(s).toEqual({ kind: 'add_time', sets: [{ seconds: 50 }, { seconds: 50 }, { seconds: 50 }], reason: '3×45 s → +5 s per set (target 60 s)' })
  })

  it('caps at the target; sets already there stay', () => {
    expect(seconds(dur(sessions([hold(58), hold(60), hold(45)])))).toEqual([60, 60, 50])
  })

  it('unweighted at target → +5 s beyond', () => {
    const s = dur(sessions([hold(60), hold(60), hold(60)]))
    expect(s?.kind).toBe('add_time')
    expect(seconds(s)).toEqual([65, 65, 65])
    expect(s?.reason).toBe('3×60 s hit 60 s → +5 s per set')
    expect(seconds(dur(sessions([hold(70), hold(70), hold(70)])))).toEqual([75, 75, 75])
  })

  it('weighted at target → +1 step, hold the target', () => {
    const s = dur(sessions([hold(60, 10), hold(60, 10), hold(60, 10)]))
    expect(s).toEqual({
      kind: 'add_load',
      sets: [
        { weightKg: 12.5, seconds: 60 },
        { weightKg: 12.5, seconds: 60 },
        { weightKg: 12.5, seconds: 60 },
      ],
      reason: '3×60 s @ 10 kg → +2.5 kg',
    })
  })

  it('weighted below target keeps the weight', () => {
    const s = dur(sessions([hold(50, 10), hold(50, 10), hold(50, 10)]))
    expect(s?.kind).toBe('add_time')
    expect(weights(s)).toEqual([10, 10, 10])
    expect(seconds(s)).toEqual([55, 55, 55])
  })

  it('defaults the target to 60 s', () => {
    const s = dur(sessions([hold(55), hold(55), hold(55)]), { target: { sets: 3, repMin: 5, repMax: 10 } })
    expect(seconds(s)).toEqual([60, 60, 60])
    expect(s?.reason).toBe('3×55 s → +5 s per set (target 60 s)')
  })

  it('needs every prescribed set at the target', () => {
    const s = dur(sessions([hold(60)]))
    expect(s?.kind).toBe('add_time')
    expect(seconds(s)).toEqual([60, 60, 60])
    expect(s?.reason).toBe('1×60 s → 60 s on all 3 sets first')
  })

  it('layoff: lighter if weighted, shorter if not', () => {
    const weighted = dur([session(30, [hold(60, 10), hold(60, 10), hold(60, 10)])])
    expect(weighted?.kind).toBe('layoff')
    expect(weights(weighted)).toEqual([7.5, 7.5, 7.5])
    expect(seconds(weighted)).toEqual([60, 60, 60])

    const plain = dur([session(20, [hold(60), hold(60), hold(60)])])
    expect(plain).toEqual({ kind: 'layoff', sets: [{ seconds: 57 }, { seconds: 57 }, { seconds: 57 }], reason: '20 days off → ease back in at 3×57 s (−5%)' })
  })

  it('ignores sets without seconds', () => {
    expect(dur(sessions([set(undefined, 10)]))).toBeNull()
  })
})

describe('warmups, drops, history order', () => {
  it('ignores warmup and drop sets', () => {
    const s = suggest({
      history: sessions([set(40, 10, { type: 'warmup' }), set(70, 1, { type: 'warmup' }), ...sets(3, 60, 10), set(50, 12, { type: 'drop' })]),
    })
    expect(s?.kind).toBe('add_weight')
    expect(weights(s)).toEqual([62.5, 62.5, 62.5])
  })

  it('uses the newest session even if history arrives unordered', () => {
    const newestFirst = sessions(sets(3, 60, 9), sets(3, 60, 8))
    const a = suggest({ history: newestFirst })
    const b = suggest({ history: [...newestFirst].reverse() })
    expect(reps(a)).toEqual([10, 10, 10])
    expect(b).toEqual(a)
  })
})

describe('messy history', () => {
  it('a set with no weight logged inherits the weight from its session', () => {
    expect(weights(suggest({ history: sessions([set(60, 10), set(undefined, 10), set(undefined, 10)]) }))).toEqual([62.5, 62.5, 62.5])
    expect(weights(suggest({ history: sessions([set(undefined, 10), set(60, 10), set(60, 10)]) }))).toEqual([62.5, 62.5, 62.5])
  })

  it('no weight logged at all = no load', () => {
    const s = suggest({ history: sessions(sets(3, undefined, 8)) })
    expect(s?.sets).toEqual([{ reps: 9 }, { reps: 9 }, { reps: 9 }])
    expect(s?.reason).toBe('3×8 → +1 rep per set (max 10)')
    const top = suggest({ history: sessions(sets(3, undefined, 10)) })
    expect(weights(top)).toEqual([2.5, 2.5, 2.5])
    expect(top?.reason).toBe('3×10 → +2.5 kg')
  })

  it('sets with no reps are dropped', () => {
    const s = suggest({ history: sessions([set(60, 10), set(60, undefined), set(60, 10)]) })
    expect(s?.kind).toBe('add_reps')
    expect(reps(s)).toEqual([10, 10, 10])
    expect(s?.reason).toBe('2×10 @ 60 kg → 10 reps on all 3 sets first')
  })

  it('mixed weights use the heaviest; lighter sets are converted', () => {
    // 60×8 ≈ 6 reps at 62.5
    const s = suggest({ history: sessions([set(62.5, 6), set(60, 8), set(60, 8)]) })
    expect(weights(s)).toEqual([62.5, 62.5, 62.5])
    expect(reps(s)).toEqual([7, 6, 6])
  })

  it('sets.length always equals target.sets', () => {
    const fewer = suggest({ target: { sets: 4, repMin: 5, repMax: 10 }, history: sessions([set(60, 8), set(60, 7)]) })
    expect(reps(fewer)).toEqual([9, 8, 8, 8])
    const more = suggest({ target: { sets: 2, repMin: 5, repMax: 10 }, history: sessions(sets(4, 60, 8)) })
    expect(reps(more)).toEqual([9, 9])
    expect(suggest({ target: { sets: 0, repMin: 5, repMax: 10 }, history: sessions(sets(3, 60, 8)) })?.sets).toEqual([])
    expect(reps(suggest({ history: sessions([set(60, 8)]) }))).toEqual([9, 9, 9])
  })

  it('tolerates a swapped rep range', () => {
    expect(suggest({ target: { sets: 3, repMin: 10, repMax: 5 }, history: sessions(sets(3, 60, 10)) })?.kind).toBe('add_weight')
  })

  it('snaps off-grid weights to the step', () => {
    expect(weights(suggest({ history: sessions(sets(3, 61, 8)) }))).toEqual([60, 60, 60])
  })

  it('history logged in kg, user now in lb', () => {
    const inRange = suggest({ unit: 'lb', step: 5, history: sessions(sets(3, 60, 8)) })
    expect(weights(inRange, 'lb')).toEqual([130, 130, 130]) // 132.28 lb
    const top = suggest({ unit: 'lb', step: 5, history: sessions(sets(3, 60, 10)) })
    expect(weights(top, 'lb')).toEqual([135, 135, 135])
    expect(top?.reason).toBe('3×10 @ 132.28 lb → 135 lb')
  })

  it('step 0 (bands): reps only, up to repMax + 5', () => {
    const band = exercise('weight_reps', { equipment: 'band' })
    const s = suggest({ exercise: band, step: 0, history: sessions(sets(3, undefined, 10)) })
    expect(s).toEqual({ kind: 'add_reps', sets: [{ reps: 11 }, { reps: 11 }, { reps: 11 }], reason: '3×10 → +1 rep (no weight step)' })
    const capped = suggest({ exercise: band, step: 0, history: sessions(sets(3, undefined, 15)) })
    expect(capped?.kind).toBe('repeat')
    expect(capped?.reason).toBe('3×15 → rep cap reached, make it harder')
    // Max effort still repeats first.
    expect(suggest({ exercise: band, step: 0, history: sessions([...sets(2, undefined, 10), set(undefined, 10, { rpe: 10 })]) })?.reason).toBe(
      '3×10 was max effort → repeat once',
    )
  })

  it('step 0 with a logged weight keeps it unsnapped; deload is a plain −10 %', () => {
    expect(weights(suggest({ step: 0, history: sessions(sets(3, 22.37, 8)) }))).toEqual([22.37, 22.37, 22.37])
    expect(weights(suggest({ step: 0, history: sessions(sets(3, 22.5, 7), sets(3, 22.5, 7), sets(3, 22.5, 7)) }))).toEqual([20.25, 20.25, 20.25])
  })

  it('a NaN or negative step behaves like step 0', () => {
    expect(suggest({ step: Number.NaN, history: sessions(sets(3, undefined, 10)) })?.kind).toBe('add_reps')
    expect(suggest({ step: -2.5, history: sessions(sets(3, undefined, 10)) })?.kind).toBe('add_reps')
  })
})
