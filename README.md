# Lift Tracker

Workout tracker — installable web app, offline-first, Supabase sync, Google sign-in. See [AGENTS.md](AGENTS.md)
and [docs/database.md](docs/database.md).

```sh
npm install
npm run dev        # uses .env.local (Supabase); VITE_STORE=local for a no-login local store
npm run check      # typecheck + lint + tests
npm run test:db    # database tests (needs `npx supabase start`)
npm run db -- --help  # query/export/import the database
npm run deploy     # build + deploy to Firebase Hosting
```
