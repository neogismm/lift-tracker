# Tickets

The foundation (T0) is done: project skeleton, shared types, data layer (local store), hooks, UI kit, routes with page stubs,
frozen contracts with stubs (`progression`, `analytics`, `ExercisePicker`, `useAuth`, library loader), demo data (`?demo`).
All tickets below can run **at the same time**, each in its own worktree/branch. File ownership is disjoint.

| Ticket | Scope | Depends on (at runtime only, via stubs) | Size |
|---|---|---|---|
| [T1](T1-firebase.md) | Firebase store, Google auth, offline sync, rules, hosting deploy | owner's Firebase config | M |
| [T2](T2-exercise-library.md) | Full exercise library, picker, custom exercises | — | M |
| [T3](T3-routines.md) | Routine list + editor | ExercisePicker (T2) | M |
| [T4](T4-today-start.md) | Today screen, start workout | — | S |
| [T5](T5-workout-logger.md) | Workout logger / editor | suggestNext (T6), detectPRs (T7), ExercisePicker (T2) | L |
| [T6](T6-progression-engine.md) | Progression engine (pure + tests) | — | M |
| [T7](T7-analytics-history.md) | Analytics, history, exercise detail + charts | — | M |
| [T8](T8-settings-pwa.md) | Settings, export/import, PWA icons/install | useAuth (T1) | S |

Branch names: `ticket/t1-firebase`, `ticket/t2-library`, `ticket/t3-routines`, `ticket/t4-today`, `ticket/t5-logger`,
`ticket/t6-progression`, `ticket/t7-analytics`, `ticket/t8-settings`.

Suggested merge order (any order works; this minimizes rework): T6 → T2 → T7 → T4 → T3 → T5 → T8 → T1.
After all merges: one integration pass (start PPL day → log → finish → PRs/charts → sync on two devices).

## Prompt for each agent
> You're implementing ticket **TN** of Lift Tracker. Read `AGENTS.md`, `docs/SPEC.md`, and `docs/tickets/<ticket file>`.
> Edit only the files your ticket owns. Run `npm install` first. When finished, `npm run check` and `npm run build` must pass;
> commit on your branch and end with the report described in AGENTS.md.
