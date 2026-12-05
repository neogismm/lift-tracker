# T6 — Progression engine

**Goal:** implement `suggestNext()` exactly as specified in `docs/SPEC.md#progression-engine`. Pure TypeScript, exhaustively tested. This is the core of the app — correctness over cleverness.

## Owns
`src/domain/progression/**` only. The exported types and `suggestNext` signature in `index.ts` are frozen; put internals in sibling files.

## Build
- Implement every rule in the spec, in priority order, for all four exercise kinds.
- Work in the user's unit internally (convert history kg → unit with `kgToUnit`), snap with `roundToStep` / `floorToStep`, convert back with `unitToKg`. Suggested weights must be exact multiples of `step` in the user's unit (no 62.49 kg, no 134.99 lb).
- Use `estimate1RM` / `predictReps` from `src/domain/oneRepMax.ts` and `workingSets` from `src/domain/history.ts`.
- Handle messy history: sets with missing weight or reps, mixed weights within a session (use the heaviest working weight as "the" weight; sets below it count as not hitting the top), 1-set sessions, sessions where every set is a warmup (treat as no history), `step` = 0 (bands — reps only).
- `reason` strings: short, concrete, user's unit, e.g. `"3×10 @ 60 kg → +2.5 kg"`.
- `sets.length === target.sets` always.

## Tests (`src/domain/progression/*.test.ts`) — at minimum
- No history → null; distance → null.
- In range → +1 rep per set, capped at repMax; mixed reps per set.
- All sets at top → +1 step, reps = repMin; lb user with 5 lb step; kg with 2.5.
- RPE ≤ 7 at top → +2 steps; RPE 10 / failure at top → repeat once, then jump next time.
- Small-dumbbell case: 10 kg × 12 (range 8–12, step 2) → don't jump, add reps; at enough reps → jump.
- Plateau over 3 sessions → deload −10% snapped down; two sessions below repMin → deload.
- Layoff 15 days → −5%; 30 days → −10%.
- Bodyweight: reps up to top then +step added weight; assisted (−20 kg) at top → −15 kg (step 5).
- Duration: +5 s until target, then add load or time.
- Warmup/drop sets ignored. History given newest-first.
- Property-style test: for random valid histories, output weights are multiples of step and never negative for weight_reps.

## Acceptance
`npm run check` passes with the new tests; coverage of every rule branch. Report any spec ambiguity you resolved and how.
