# T1 — Firebase backend, auth, offline sync, deploy

**Goal:** the app stores data in Firestore (per user), works fully offline, syncs across devices, is locked to the owner, and deploys to Firebase Hosting.

**Setup (done by the coordinator):** Firebase project `lift-tracker-cdab0` (Spark/free plan), Firestore `(default)` Standard edition created,
Google sign-in enabled, web app registered, Firebase CLI logged in on this machine (`npx -y firebase-tools@latest …` works without login).
Copy `.env.local` into your worktree (it's git-ignored, so worktrees don't have it).
Owner email (the only account allowed by the rules): `owner@example.com`.

## Owns
`src/data/firestoreStore.ts`, `src/firebase.ts` (new), `src/auth/**`, `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json`, `scripts/deploy*`.
May add `"deploy"` to package.json scripts (one line). May add a test file `src/data/firestoreStore.test.ts`.

## Build
1. `src/firebase.ts`: init app from `VITE_FIREBASE_*`; Firestore via `initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }), ignoreUndefinedProperties: true })`. Auth with `indexedDBLocalPersistence`.
2. `createFirestoreStore()` implementing `Store` exactly (see `src/data/store.ts`):
   - Layout: `users/{uid}/meta/settings`, `routines/{id}`, `workouts/{id}`, `exercises/{id}` (custom), `exerciseMeta/{exerciseId}`.
   - `onSnapshot` listeners per collection, started after sign-in; `ready` becomes true once every listener delivered its first snapshot (cache counts).
   - Snapshot object identity must stay stable between changes (useSyncExternalStore). Keep the sort orders from `store.ts`.
   - Writes: fire-and-forget `setDoc` (never awaited by callers), stamp `updatedAt`. Settings merge with `defaultSettings()` when missing.
   - `replaceAll`: batched deletes + writes (respect 500-op batch limit).
   - Store must be created lazily after auth resolves (the module-level `store` in `src/data/index.ts` is created at import time — implement a store that starts empty/`ready:false` and attaches listeners when the user signs in, detaches on sign-out).
3. `AuthGate`: when `usingFirebase`, show a simple sign-in screen ("Sign in with Google") until signed in; spinner while auth state resolves. Use `signInWithPopup`, and fall back to `signInWithRedirect` in iOS standalone PWA mode. Show a friendly error if the signed-in email isn't allowed (rules will reject).
4. `useAuth()` real implementation (contract in `src/auth/useAuth.ts`).
5. `firestore.rules`: `users/{uid}/**` readable/writable only if `request.auth.uid == uid` **and** `request.auth.token.email == 'owner@example.com'` (and `email_verified`). Everything else denied.
6. `firebase.json`: hosting from `dist`, SPA rewrite to `/index.html`, `Cache-Control: no-cache` for `/sw.js`, `/index.html`, `/manifest.webmanifest`; long cache for `/assets/**`. `npm run deploy` = build + `firebase deploy --only hosting,firestore:rules`.
7. `.firebaserc` default project `lift-tracker-cdab0`. Deploy hosting + rules, then switch `VITE_FIREBASE_AUTH_DOMAIN` in `.env.local` (and `.env.example` comment) to `lift-tracker-cdab0.web.app` so redirect sign-in works in Safari/iOS; verify `https://lift-tracker-cdab0.web.app/__/auth/handler` responds. Note: local dev on `localhost` still works with popup sign-in.
8. Until T1 is merged, the main checkout's dev server crashes when `.env.local` is present (stub throws) — that's expected; your branch fixes it.

## Acceptance
- With `.env.local`: sign in with Google; create a routine on one browser, it appears on another; airplane mode → log sets → reload page still offline → data still there → reconnect → syncs.
- Without `.env.local`: app still runs on the local store, no auth screen.
- `npm run check` + `npm run build` pass. Deployed URL reported (if `firebase login` was available).
