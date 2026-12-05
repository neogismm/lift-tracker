# T8 — Settings, export/import, installable PWA

**Goal:** preferences, owning your data, and a properly installable app on iPhone/Android/desktop.

## Owns
`src/pages/Settings.tsx`, `src/features/settings/**`, `src/domain/exportImport.ts` (+ test), `public/**` (icons), and the `manifest.icons` / `includeAssets` part of `vite.config.ts`, plus icon `<link>` tags in `index.html`.
May use `npx` tools for one-off icon generation; don't add dependencies to package.json.

## Build
1. **Settings** `/settings`:
   - Units kg / lb (segmented control). Distances follow (km / mi).
   - Defaults: sets, rep range (default 5–10).
   - Weight steps per equipment for the current unit (`settings.steps[unit]`), with "reset to defaults".
   - Bodyweight (shown/entered in the user's unit, stored kg).
   - Account (from `useAuth()`): signed-in email + Sign out when `enabled`; otherwise "Local mode — data is stored on this device only".
   - Data: Export JSON, Export CSV, Import JSON (validate, show counts, confirm "this replaces all data" → `store.replaceAll`).
   - Install: Android/desktop → button using `beforeinstallprompt`; iOS Safari → short "Share → Add to Home Screen" instructions; hide when already standalone.
   - App version / "Update available — reload" using `virtual:pwa-register` `useRegisterSW` from `vite-plugin-pwa/react`… only if it needs no new deps (it's part of vite-plugin-pwa); otherwise a simple reload button.
2. `src/domain/exportImport.ts` (pure, tested): `buildExport(snapshot): ExportData`, `parseImport(text): ExportData` (throws readable errors; tolerate missing optional fields), `toCsv(workouts, exercisesById, unit): string` — one row per **done** set: date, workout, exercise, set #, set type, weight (unit, per hand noted), reps, rpe, seconds, distance (km/mi), notes. Proper CSV quoting.
3. **PWA icons**: from `public/icon.svg` generate `pwa-192x192.png`, `pwa-512x512.png`, `maskable-512x512.png`, `apple-touch-icon-180x180.png`, `favicon.ico`/png; update manifest icons and `index.html` links. Verify installability (Lighthouse/Chrome "Installable" criteria) in a production build (`npm run build && npm run preview`).

## Acceptance
- Switching kg ↔ lb updates every displayed weight; steps switch to the lb table.
- Export → wipe (import an empty export) → import the file → identical data (round-trip unit test).
- CSV opens correctly in a spreadsheet (commas/quotes in notes handled).
- Production build is installable; icons look right on a dark background.
- `npm run check` + `npm run build` pass.
