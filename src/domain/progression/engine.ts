// Progression rules, in priority order. Pure; all math in the user's unit, kg on the way out.
//  1. No history, or a distance exercise → null (the first session sets the baseline).
//  2. Layoff: last session > 14 days ago → same reps, weight −5% (−10% if > 28 days), snapped down. `layoff`
//  3. Plateau: same weight and no gain in total working reps over 3 sessions, or a set below repMin in
//     2 consecutive sessions → weight −10% snapped down, reps = repMin. `deload`
//  4. Hit the top (every working set reached repMax at one weight): candidate = +1 step (+2 if last RPE ≤ 7).
//     RPE 10 / failure → `repeat` once first. If Epley predicts < repMin reps at the candidate, `add_reps`
//     past the top (up to repMax + 5) instead; otherwise `add_weight` with reps = repMin.
//  5. In range → `add_reps`: same weight, each set's last reps + 1, capped at repMax.
//  6. Bodyweight: same, but the top → `add_load` (+1 step added weight, or 1 step less assistance).
//  7. Duration: below targetSeconds (default 60) → `add_time` +5 s/set; at target → `add_load` if weighted, else +5 s.
// Warmup and drop sets are ignored. Weights are exact multiples of the step (except 0).
import { estimate1RM, predictReps } from '../oneRepMax'
import type { ExerciseKind, Unit } from '../types'
import { floorToStep, round, roundToStep, unitToKg } from '../units'
import { deltaLabel, loadLabel, sessionLabel } from './format'
import type { SuggestedSet, SuggestInput, Suggestion, SuggestionKind } from './index'
import { parseHistory, sameWeight, topWeightReps, type ParsedSession, type ParsedSet } from './parse'

export const DAY_MS = 86_400_000

export const RULES = {
  /** Layoff when the last session is more than this many days ago… */
  layoffDays: 14,
  /** …and a bigger cut beyond this many. */
  longLayoffDays: 28,
  layoffCut: 0.05,
  longLayoffCut: 0.1,
  deloadCut: 0.1,
  /** Same weight and no rep improvement over this many sessions → deload. */
  plateauSessions: 3,
  /** A set below repMin in this many consecutive sessions → deload. */
  underMinSessions: 2,
  /** How far past repMax "add reps first" may go before jumping anyway. */
  maxExtraReps: 5,
  easyRpe: 7,
  maxRpe: 10,
  secondsStep: 5,
  defaultTargetSeconds: 60,
} as const

interface Ctx {
  kind: Exclude<ExerciseKind, 'distance'>
  unit: Unit
  /** > 0, or 0 = no snapping and no load progression (bands). */
  step: number
  nSets: number
  repMin: number
  repMax: number
  now: number
  sessions: ParsedSession[]
  last: ParsedSession
  /** "The" weight of the last session (its heaviest working set), user's unit. */
  W: number
  /** W on the step grid: the weight used when the suggestion keeps the weight. */
  sameW: number
}

interface Planned {
  w: number
  reps?: number
  seconds?: number
}

export function suggest(input: SuggestInput): Suggestion | null {
  const { exercise, target, unit } = input
  const kind = exercise.kind
  if (kind === 'distance') return null
  const sessions = parseHistory(input.history ?? [], kind, unit)
  const last = sessions[0]
  if (!last) return null

  const repMin = Math.max(1, Math.floor(Math.min(target.repMin, target.repMax)) || 1)
  const ctx: Ctx = {
    kind,
    unit,
    step: Number.isFinite(input.step) && input.step > 0 ? input.step : 0,
    nSets: Math.max(0, Math.floor(target.sets) || 0),
    repMin,
    repMax: Math.max(repMin, Math.floor(Math.max(target.repMin, target.repMax)) || repMin),
    now: input.now,
    sessions,
    last,
    W: last.top,
    sameW: 0,
  }
  ctx.sameW = snap(ctx, last.top)

  if (kind === 'duration') return suggestDuration(ctx, target.targetSeconds)
  return layoffReps(ctx) ?? deload(ctx) ?? (hitTop(ctx, last) ? topOfRange(ctx) : inRange(ctx))
}

// ---------- weight / bodyweight × reps ----------

/** Rule 2 for rep-based kinds: lighter load (or fewer reps when the load can't drop), same reps. */
function layoffReps(ctx: Ctx): Suggestion | null {
  const off = layoff(ctx)
  if (!off) return null
  const reps = perSet(ctx, (s) => repsAtTop(ctx, s))
  const lighter = reduceLoad(ctx, off.cut)
  if (lighter != null) {
    return make(ctx, 'layoff', reps.map((r) => ({ w: lighter, reps: r })), `${off.lead} ${loadLabel(lighter, ctx.kind, ctx.unit)} ${off.tail}`)
  }
  const fewer = reps.map((r) => Math.max(1, Math.floor(r * (1 - off.cut))))
  return make(ctx, 'layoff', fewer.map((r) => ({ w: ctx.sameW, reps: r })), `${off.lead} ${sessionLabel(fewer, ctx.sameW, ctx.kind, ctx.unit)} ${off.tail}`)
}

/** Rule 3: plateau or repeated sets under the range → −10 % (snapped down), reps back to repMin. */
function deload(ctx: Ctx): Suggestion | null {
  let cause: string
  if (plateau(ctx)) cause = `Stalled ${RULES.plateauSessions} sessions`
  else if (underMin(ctx)) cause = `Under ${ctx.repMin} reps ${RULES.underMinSessions} sessions in a row`
  else return null
  const lighter = reduceLoad(ctx, RULES.deloadCut)
  const w = lighter ?? ctx.sameW
  const reps = Array.from({ length: ctx.nSets }, () => ctx.repMin)
  const result = lighter != null ? `deload to ${loadLabel(w, ctx.kind, ctx.unit)}` : `reset to ${sessionLabel(reps, w, ctx.kind, ctx.unit)}`
  return make(ctx, 'deload', reps.map((r) => ({ w, reps: r })), `${cause} → ${result}`)
}

/** Same top weight for the last N sessions and none of the newer ones beat the oldest's reps. */
function plateau(ctx: Ctx): boolean {
  const recent = ctx.sessions.slice(0, RULES.plateauSessions)
  if (recent.length < RULES.plateauSessions) return false
  // Sitting at the top of the range is not a stall — rule 4 decides what happens there.
  if (allAtTop(ctx, recent[0])) return false
  if (!recent.every((s) => sameWeight(s.top, recent[0].top))) return false
  const oldest = recent[recent.length - 1]
  const best = Math.max(...recent.slice(0, -1).map(topWeightReps))
  return best <= topWeightReps(oldest)
}

function underMin(ctx: Ctx): boolean {
  const recent = ctx.sessions.slice(0, RULES.underMinSessions)
  return recent.length === RULES.underMinSessions && recent.every((s) => s.sets.some((x) => x.reps < ctx.repMin))
}

/** Every working set at one weight and at (or past) repMax. */
function allAtTop(ctx: Ctx, s: ParsedSession): boolean {
  return s.sets.every((x) => sameWeight(x.w, s.top) && x.reps >= ctx.repMax)
}

/** At the top AND all prescribed sets were done — only then is a load increase earned. */
function hitTop(ctx: Ctx, s: ParsedSession): boolean {
  return allAtTop(ctx, s) && s.sets.length >= ctx.nSets
}

/** Rules 4 + 6. */
function topOfRange(ctx: Ctx): Suggestion {
  const { last, W, sameW, kind, unit, repMin, repMax } = ctx
  const label = sessionLabel(last.sets.map((s) => s.reps), W, kind, unit)
  const lastSet = last.sets[last.sets.length - 1]
  const maxEffort = lastSet.failure || (lastSet.rpe ?? 0) >= RULES.maxRpe
  const easy = !maxEffort && lastSet.rpe != null && lastSet.rpe <= RULES.easyRpe
  const keep = (reps: number[]) => reps.map((r) => ({ w: sameW, reps: r }))

  // Repeat once at max effort; if the previous session was already at the top with this weight,
  // the last one *was* the repeat → jump now.
  const prev = ctx.sessions[1]
  const alreadyRepeated = prev != null && sameWeight(prev.top, W) && hitTop(ctx, prev)
  if (maxEffort && !alreadyRepeated) {
    return make(ctx, 'repeat', keep(perSet(ctx, (s) => s.reps)), `${label} was max effort → repeat once`)
  }

  const cap = repMax + RULES.maxExtraReps
  const moreReps = () => perSet(ctx, (s) => Math.max(s.reps, Math.min(s.reps + 1, cap)))
  const belowCap = last.sets.some((s) => s.reps < cap)

  if (ctx.step === 0) {
    // No weight step (bands): reps are the only lever.
    if (belowCap) return make(ctx, 'add_reps', keep(moreReps()), `${label} → +1 rep (no weight step)`)
    return make(ctx, 'repeat', keep(perSet(ctx, (s) => s.reps)), `${label} → rep cap reached, make it harder`)
  }

  const jumps = easy ? [2, 1] : [1]
  if (kind === 'bodyweight_reps') {
    const w = stepsUp(ctx, jumps[0])
    return make(ctx, 'add_load', resetTo(ctx, w), `${label} → ${loadLabel(w, kind, unit)}`)
  }

  const addWeight = (w: number) =>
    make(ctx, 'add_weight', resetTo(ctx, w), `${label}${easy ? ` at RPE ${lastSet.rpe}` : ''} → ${heavier(ctx, w)}`)

  // Realistic-jump check (small dumbbells: one step can be +20 %).
  const e1rm = Math.max(...last.sets.map((s) => epley(s.w, s.reps) ?? 0))
  if (!(e1rm > 0)) return addWeight(stepsUp(ctx, jumps[0]))
  for (const k of jumps) {
    const w = stepsUp(ctx, k)
    if (predictReps(e1rm, w) >= repMin) return addWeight(w)
  }
  const next = stepsUp(ctx, 1)
  if (belowCap) {
    const p = predictReps(e1rm, next)
    return make(ctx, 'add_reps', keep(moreReps()), `${loadLabel(next, kind, unit)} would only allow ~${p} reps → add reps first`)
  }
  return addWeight(next) // rep cap reached: jump anyway
}

/** Rule 5: same weight, +1 rep per set up to repMax. */
function inRange(ctx: Ctx): Suggestion {
  const { last, W, sameW, kind, unit, repMax, nSets } = ctx
  const reps = perSet(ctx, (s) => (sameWeight(s.w, W) ? Math.min(s.reps + 1, repMax) : repsAtTop(ctx, s)))
  const label = sessionLabel(last.sets.map((s) => s.reps), W, kind, unit)
  let reason: string
  if (last.sets.some((s) => !sameWeight(s.w, W))) reason = `Mixed weights last time → all sets @ ${loadLabel(sameW, kind, unit)}`
  else if (allAtTop(ctx, last)) reason = `${label} → ${repMax} reps on all ${nSets} sets first`
  else reason = `${label} → +1 rep per set (max ${repMax})`
  return make(ctx, 'add_reps', reps.map((r) => ({ w: sameW, reps: r })), reason)
}

/** Reps of a set expressed at the top weight. Lighter sets are converted via Epley and kept inside the range. */
function repsAtTop(ctx: Ctx, s: ParsedSet): number {
  if (sameWeight(s.w, ctx.W)) return s.reps
  const e = ctx.kind === 'weight_reps' && ctx.W > 0 ? epley(s.w, s.reps) : null
  const r = e != null ? predictReps(e, ctx.W) : ctx.repMin
  return Math.min(ctx.repMax, Math.max(ctx.repMin, r))
}

/**
 * Epley 1RM. `estimate1RM` refuses > 15 reps (unreliable for PRs), but the jump check still needs a
 * number when reps have been pushed past a high rep range, so fall back to the raw formula.
 */
function epley(w: number, reps: number): number | null {
  return estimate1RM(w, reps) ?? (w > 0 && reps > 0 ? w * (1 + reps / 30) : null)
}

// ---------- duration ----------

/** Rules 2 + 7. */
function suggestDuration(ctx: Ctx, targetSeconds: number | undefined): Suggestion {
  const { last, W, sameW, unit, nSets } = ctx
  const T = targetSeconds != null && targetSeconds > 0 ? Math.round(targetSeconds) : RULES.defaultTargetSeconds
  const dS = RULES.secondsStep
  const at = (w: number, secs: number[]) => secs.map((s) => ({ w, seconds: s }))

  const off = layoff(ctx)
  if (off) {
    const lighter = reduceLoad(ctx, off.cut)
    if (lighter != null) {
      return make(ctx, 'layoff', at(lighter, perSet(ctx, (s) => s.seconds)), `${off.lead} ${loadLabel(lighter, 'duration', unit)} ${off.tail}`)
    }
    const shorter = perSet(ctx, (s) => Math.max(1, Math.floor(s.seconds * (1 - off.cut))))
    return make(ctx, 'layoff', at(sameW, shorter), `${off.lead} ${sessionLabel(shorter, sameW, 'duration', unit)} ${off.tail}`)
  }

  const label = sessionLabel(last.sets.map((s) => s.seconds), W, 'duration', unit)
  const mixed = last.sets.some((s) => !sameWeight(s.w, W))
  const short = (s: ParsedSet) => s.seconds < T || !sameWeight(s.w, W)
  if (last.sets.length < nSets || last.sets.some(short)) {
    const secs = perSet(ctx, (s) => (short(s) ? Math.min(s.seconds + dS, T) : s.seconds))
    let reason: string
    if (mixed) reason = `Mixed weights last time → all sets @ ${loadLabel(sameW, 'duration', unit)}`
    else if (last.sets.some(short)) reason = `${label} → +${dS} s per set (target ${T} s)`
    else reason = `${label} → ${T} s on all ${nSets} sets first`
    return make(ctx, 'add_time', at(sameW, secs), reason)
  }
  if (W > 0 && ctx.step > 0) {
    const w = stepsUp(ctx, 1)
    return make(ctx, 'add_load', at(w, Array.from({ length: nSets }, () => T)), `${label} → ${heavier(ctx, w)}`)
  }
  return make(ctx, 'add_time', at(sameW, perSet(ctx, (s) => s.seconds + dS)), `${label} hit ${T} s → +${dS} s per set`)
}

// ---------- shared helpers ----------

function layoff(ctx: Ctx): { cut: number; lead: string; tail: string } | null {
  const days = (ctx.now - ctx.last.date) / DAY_MS
  if (!(days > RULES.layoffDays)) return null
  const cut = days > RULES.longLayoffDays ? RULES.longLayoffCut : RULES.layoffCut
  return { cut, lead: `${Math.ceil(days - 1e-9)} days off → ease back in at`, tail: `(−${Math.round(cut * 100)}%)` }
}

/**
 * Load made easier by `cut`, snapped down (for assistance: more assistance). Null when it can't get
 * easier: no load, or snapping lands back on the same weight. A loaded weight×reps exercise never
 * drops below one step (no "0 kg dumbbells").
 */
function reduceLoad(ctx: Ctx, cut: number): number | null {
  const { W, step } = ctx
  if (W === 0) return null
  let v = snapDown(ctx, W > 0 ? W * (1 - cut) : W * (1 + cut))
  if (ctx.kind === 'weight_reps' && step > 0 && W >= step && v < step) v = step
  return v < ctx.sameW - 1e-9 ? v : null
}

/** One value per prescribed set, from the last session's sets in order; extra prescribed sets copy the last value. */
function perSet(ctx: Ctx, f: (s: ParsedSet) => number): number[] {
  const vals = ctx.last.sets.slice(0, ctx.nSets).map(f)
  while (vals.length < ctx.nSets) vals.push(vals[vals.length - 1])
  return vals
}

/** New weight, reps back to the bottom of the range. */
function resetTo(ctx: Ctx, w: number): Planned[] {
  return Array.from({ length: ctx.nSets }, () => ({ w, reps: ctx.repMin }))
}

const clean = (v: number) => v || 0 // -0 / NaN → 0

function snap(ctx: Ctx, v: number): number {
  return clean(ctx.step > 0 ? roundToStep(v, ctx.step) : round(v, 2))
}

function snapDown(ctx: Ctx, v: number): number {
  return clean(ctx.step > 0 ? floorToStep(v, ctx.step) : round(v, 2))
}

/** `k` steps heavier than the (snapped) current weight; for assistance this moves toward 0. */
function stepsUp(ctx: Ctx, k: number): number {
  return clean(round(ctx.sameW + k * ctx.step, 4))
}

/** "+2.5 kg"; or the absolute weight when the old one was off the step grid (e.g. after a unit switch). */
function heavier(ctx: Ctx, w: number): string {
  return sameWeight(ctx.W, ctx.sameW) ? deltaLabel(w - ctx.W, ctx.unit) : loadLabel(w, ctx.kind, ctx.unit)
}

function make(ctx: Ctx, kind: SuggestionKind, planned: Planned[], reason: string): Suggestion {
  return { kind, reason, sets: planned.map((p) => toSet(ctx, p)) }
}

/** User's unit → kg. A load of 0 means "no load" and is omitted. */
function toSet(ctx: Ctx, p: Planned): SuggestedSet {
  const out: SuggestedSet = {}
  if (p.w !== 0) out.weightKg = unitToKg(p.w, ctx.unit)
  if (p.reps != null) out.reps = p.reps
  if (p.seconds != null) out.seconds = p.seconds
  return out
}

