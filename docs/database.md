# Database

Lift Tracker stores synced user data in **Supabase Postgres** (Auth + Postgres + Realtime). This is
the guide for humans and agents who need to inspect, query, export, back up or change that data.

The app is offline-first: screens never wait for the network. A device keeps a local snapshot, writes
whole documents, and syncs in the background. The database is designed around that, not around
third-normal-form tables. `reporting` flattens the documents for SQL when you need normal rows.

Everything here assumes the **local** stack unless it says otherwise. Production uses the same
schema; only the connection details differ.

- Local API: <http://127.0.0.1:54321>
- Local Studio (SQL editor, table browser): <http://127.0.0.1:54323>
- Local Postgres: `postgresql://postgres:postgres@127.0.0.1:54322/postgres`
- Bundled exercise library: `src/data/library/exercises.json` (ids are `lib:<id>`)
- JSON document types: `src/domain/types.ts` (source of truth)

## TL;DR for agents

```bash
npm run db -- users
npm run db -- sql "select email, workout_id, started_at, volume_kg from reporting.workouts order by started_at desc limit 10"
npm run db -- sql "select * from reporting.sets where exercise_name ilike '%bench%' limit 20" --json
```

`npm run db` reads `DATABASE_URL` from the environment or `.env.db` (gitignored). Put this in
`.env.db` for the local stack:

```
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
```

Do not write to `public.workouts` etc. by hand while the app is running — use `apply_ops`,
the CLI import, or a migration. Reads are always safe.

## Where the data lives

| Object | What it is |
| --- | --- |
| `auth.users` | Supabase Auth accounts. `id` is the owner key used everywhere. |
| `public.allowed_users` | Invite list. Signing in is possible without an invite, but RLS and the sync RPCs deny access. |
| `public.settings` | One `Settings` document per user (`id = 'settings'`). |
| `public.routines` | Routine documents (templates: days and exercises). |
| `public.workouts` | Workout documents (logged sessions: exercises and sets). |
| `public.custom_exercises` | User-created `Exercise` documents (ids start with `custom:`). |
| `public.exercise_meta` | `ExerciseMeta` documents keyed by exercise id: notes, weight step, goal. |
| `public.bodyweight` | `BodyweightEntry` documents, one per local calendar day (`bw-YYYY-MM-DD`). |
| `reporting.*` | Read-only flattened views over the documents plus the bundled exercise library. **Not exposed through the API.** |
| `supabase_realtime` publication | The six document tables, so the app can subscribe to `postgres_changes`. |

The app never stores library exercises; `lib:<id>` refers to `src/data/library/exercises.json` and
`reporting.exercise_library`.

## The document-table design (and why)

All six user-data tables have exactly the same shape:

| Column | Type | Meaning |
| --- | --- | --- |
| `user_id` | `uuid` | Owner (`auth.users.id`), defaults to `auth.uid()` in the app's session. |
| `id` | `text` | Document key within the collection. |
| `data` | `jsonb` | The whole document, camelCase, as defined in `src/domain/types.ts`. |
| `updated_at` | `bigint` | The document's own `updatedAt`: **milliseconds since the Unix epoch**, stamped by the client. |
| `deleted` | `boolean` | Tombstone. Deleted rows keep their id with `data = '{}'`. |
| `synced_at` | `timestamptz` | Server time of the last change. Clients use it as a pull cursor. |

Primary key: `(user_id, id)`. Index: `(user_id, synced_at)`.

Why documents instead of normalized tables?

- **Offline edits merge per document.** A phone can edit yesterday's workout offline and sync later.
  The client owns the document and stamps `updatedAt`.
- **New fields do not need migrations.** An app release can add a field to a workout; older devices
  keep the field when they save (the import/export parser preserves unknown keys). SQL reporting
  views are updated when a field becomes interesting.
- **Deletes travel between devices.** A physical delete would be invisible to a device that was
  offline; a tombstone is a change it can pull.
- **One sync protocol.** Every collection has the same `apply_ops`/`pull_changes` shape, so the
  client's outbox/retry logic is collection-agnostic.

Costs: reporting needs views, constraints on JSON are weaker, and whole-document writes can collide.
The client's `updatedAt` + last-write-wins rule (below) makes collisions deterministic.

### Conflict rule

`public.sync_row_guard` runs on insert/update:

- an update whose `new.updated_at` is **older** than the stored row is skipped (`return null`);
  `apply_ops` reports it in `{"stale": [...]}` so the client re-pulls the winning document;
- an equal or newer `updatedAt` wins;
- `synced_at` is set to the server clock on every applied write.

`apply_ops` op types (called by the app through PostgREST RPC):

```jsonc
[
  { "type": "set",    "collection": "workouts", "key": "w1", "data": { /* full document incl. updatedAt */ } },
  { "type": "delete", "collection": "workouts", "key": "w1", "at": 1733400000000 },
  { "type": "merge",  "collection": "meta",     "key": "settings", "data": { /* fields; null deletes a field */ } }
]
```

- `set` / `delete` are last-write-wins by `updatedAt` / `at`.
- `merge` is only for `meta` (the settings document). It merges top-level fields; a JSON `null`
  deletes that field; `updatedAt` is kept at the newest of the stored and incoming values.
- Collections map to tables: `meta → settings`, `routines → routines`, `workouts → workouts`,
  `exercises → custom_exercises`, `exerciseMeta → exercise_meta`, `bodyweight → bodyweight`.

`pull_changes(since)` returns live documents when `since` is null, and everything changed since the
cursor otherwise. It deliberately re-includes the minute before `since` (`synced_at > since - 1
minute`) so a transaction that committed late is not missed. **Clients must treat a re-delivered row
as a no-op.** The next cursor is the largest `synced_at` received; keep the old cursor if nothing came
back. Tombstones are included when a cursor is passed, so devices learn about deletions.

### Access control

- `allowed_users` is the invite list (lower-case email primary key). `public.is_allowed()` checks
  `lower(auth.jwt() ->> 'email')`.
- Every document table has RLS enabled and one policy for `authenticated`:
  `user_id = auth.uid() and is_allowed()`. There is no policy for `anon`.
- `apply_ops`/`pull_changes` are `security invoker`; they also explicitly raise SQLSTATE **42501**
  for signed-out or uninvited accounts. The client shows an access-denied screen.
- `allowed_users` has RLS enabled and no policies; API roles also have no table grants, so it is not
  readable through PostgREST at all. Edit it through Studio/SQL or `npm run db -- invite`.
- Invite matching is case-insensitive: the list stores lower-case, and `is_allowed()` lower-cases
  the JWT email. Auth providers may return mixed-case emails.

Adding a user is a two-step operation: they must have an `auth.users` account (sign in once or be
created by an admin) **and** their lower-case email must be in `allowed_users`. `npm run db --
users` shows both.

## Schema reference

### `public.allowed_users`

| Column | Type | Meaning |
| --- | --- | --- |
| `email` | `text` PK | Lower-case account email; `check (email = lower(email))`. |
| `note` | `text` | Who/what the invite is for. |
| `added_at` | `timestamptz` | When the invite was added. |

### Document tables

Columns are identical across `settings`, `routines`, `workouts`, `custom_exercises`,
`exercise_meta`, `bodyweight` — see the table above. Keep these invariants:

- `data` always contains `updatedAt` (ms). `settings` also always has `id = 'settings'`.
- Weights are stored in **kg**, regardless of the user's display unit (`Settings.unit`). Convert at
  the UI edge with `src/domain/units.ts`; the reporting views expose kg.
- Times in documents (`startedAt`, `endedAt`, `completedAt`, `createdAt`) are **ms since epoch**
  written by a device. Reporting converts them to `timestamptz` (UTC). For local-day grouping, apply
  the user's timezone; the app has no stored timezone, so use an explicit `at time zone '…'` in SQL.
- `Settings.steps` / `plateConfig` values are in the unit they are keyed by (`kg` or `lb`), not kg.
  Do not mix them with workout weights.
- `Exercise.perHand = true` (dumbbells): the logged weight is **per hand**; volume counts it twice.
- `BodyweightEntry.date` is the user's local calendar date, `YYYY-MM-DD`; the id is `bw-<date>`.

Document shapes (see `src/domain/types.ts` for the full types):

- **Workout** — `id, name, startedAt, endedAt?, routineId?, routineDayId?, notes?, updatedAt,
  exercises: [{ id, exerciseId, routineExerciseId?, target?, notes?, sets: [{ id, type, weightKg?,
  reps?, seconds?, meters?, rpe?, done, completedAt? }] }]`. `type` is `warmup | working | drop |
  failure`.
- **Routine** — `id, name, days: [{ id, name, exercises: [{ id, exerciseId, sets, repMin, repMax,
  targetSeconds?, targetRpe?, notes? }] }], archived?, createdAt, updatedAt`.
- **Settings** — `unit, defaultSets, defaultRepMin, defaultRepMax, steps, bodyweightKg?,
  activeRoutineId?, weeklyTarget?, plateConfig?, updatedAt`.
- **ExerciseMeta** — `exerciseId, step?: { kg?, lb? }, notes?, goal?: { weightKg, reps, createdAt },
  updatedAt`.
- **BodyweightEntry** — `id, date, weightKg, updatedAt`.
- **Exercise** (custom only in the DB) — `id, name, kind, equipment, primaryMuscles,
  secondaryMuscles, perHand, isCustom, instructions?, images?, aliases?, createdAt?, updatedAt?`.

`kind`: `weight_reps | bodyweight_reps | duration | distance`. `equipment`: `barbell | dumbbell |
kettlebell | machine | cable | bodyweight | band | other`. Muscles: `abdominals`, `abductors`,
`adductors`, `biceps`, `calves`, `chest`, `forearms`, `glutes`, `hamstrings`, `lats`, `lower back`,
`middle back`, `neck`, `quadriceps`, `shoulders`, `traps`, `triceps`.

### Sync functions

| Function | Purpose |
| --- | --- |
| `public.apply_ops(ops jsonb) returns jsonb` | Applies set/delete/merge ops for the caller in one transaction. Returns `{"stale":[{"collection","key"},…]}`. Raises 42501 if not signed in/invited; 22023 for malformed ops. |
| `public.pull_changes(since timestamptz default null) returns table(collection, key, data, deleted, synced_at)` | Caller's documents across all collections, oldest change first. Null = live documents; a cursor includes tombstones and the 1-minute overlap. |
| `public.is_allowed() returns boolean` | Invite check against the JWT email. |
| `public.sync_table(collection text) returns text` | Collection name → table name mapping used by `apply_ops`. |

`apply_ops` and `pull_changes` are the **only** client write/read paths for synced data. Do not grant
ALTER/TRUNCATE etc. to API roles beyond what the existing migration does.

## Reporting schema

`reporting` is a private schema for humans and agents: flattened, read-only views with emails, names,
kg, and timestamps. It is **not** in `api.schemas` and all privileges are revoked from
`anon`/`authenticated` (including default privileges for future objects). Views run as their owner
(`postgres`) so they can read `auth.users` and every user's data; exposing even one of them would
leak every user's email and workouts. Read it only through Studio's SQL editor, `npm run db`, or a
direct Postgres connection as `postgres`.

Tombstones are excluded from every view. All timestamps are `timestamptz` (UTC).

### `reporting.users`

`user_id, email, created_at, last_sign_in_at, invited`

### `reporting.workouts`

One row per workout.

`user_id, email, workout_id, name, started_at, ended_at, duration, exercise_count, set_count,
completed_set_count, volume_kg, working_volume_kg, notes, updated_at`

- `duration` = `ended_at - started_at` (null while in progress).
- `volume_kg` = Σ `weight_kg × reps` over **done** sets with both values, ×2 for per-hand exercises.
  Bodyweight/duration/distance sets without a loaded weight contribute 0. This is kilograms, not
  the user's display unit. It includes warm-up/drop sets.
- `working_volume_kg` is the same but only `working`/`failure` sets, matching the app's Progress
  volume.

### `reporting.sets`

One row per set entry.

`user_id, email, workout_id, workout_name, started_at, exercise_position, workout_exercise_id,
exercise_id, exercise_name, per_hand, set_number, set_id, set_type, weight_kg, reps, seconds, meters,
rpe, done, completed_at`

- `set_number` is the 1-based position **within the exercise entry**, including warm-ups and
  not-done sets. Filter `done` for completed work.
- `weight_kg` meaning depends on the exercise kind: load, added (+) / assistance (−) bodyweight, or
  added hold weight.
- `exercise_name` resolves library names (`reporting.exercise_library`), then the user's custom
  exercises (`public.custom_exercises`), then the id.

### `reporting.bodyweight`

`user_id, email, entry_id, date, weight_kg, updated_at`

### `reporting.routines`

`user_id, email, routine_id, name, archived, day_count, exercise_count, created_at, updated_at`

### `reporting.routine_exercises`

One row per routine day/exercise (flattened template targets).

`user_id, email, routine_id, routine_name, day_position, day_name, exercise_position,
routine_exercise_id, exercise_id, exercise_name, sets, rep_min, rep_max, target_seconds, target_rpe,
notes`

### `reporting.exercise_notes_goals`

`user_id, email, exercise_id, exercise_name, notes, goal_weight_kg, goal_reps, goal_created_at,
step_kg, step_lb, updated_at`

### `reporting.custom_exercises`

`user_id, email, exercise_id, name, kind, equipment, primary_muscles, secondary_muscles, per_hand,
created_at, updated_at`

### `reporting.exercise_library`

The bundled library, generated from `src/data/library/exercises.json`:

`id, name, kind, equipment, primary_muscles, secondary_muscles, per_hand, aliases`

- Generated by `scripts/db/gen-library-sql.mjs` → `supabase/migrations/20261206010100_exercise_library.sql`.
- Regenerate with `npm run db:gen-library`; verify with `npm run db:gen-library -- --check`.
- The SQL is an idempotent UPSERT. On an existing database, re-apply just that file:
  `npm run db -- sql-file supabase/migrations/20261206010100_exercise_library.sql`.
- Exercises removed from the library are intentionally not deleted, so old workouts still resolve
  names.

### `reporting.exercise_catalog`

Library rows (`user_id` null, shared) union each user's live custom exercises. Useful when joining
muscles for volume by muscle group:

`user_id, exercise_id, name, kind, equipment, primary_muscles, secondary_muscles, per_hand, is_custom`

### `reporting.workout_exercises`

Intermediate flattening: one row per workout exercise, with `set_count` and the raw `sets` JSON.
It backs `reporting.sets`; prefer `reporting.sets` for queries.

All tables/views/columns have `comment on` text; inspect with:

```sql
select c.relname, a.attname, col_description(c.oid, a.attnum)
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
where n.nspname = 'reporting'
order by 1, a.attnum;
```

## Querying

### Supabase Studio

Open <http://127.0.0.1:54323> (local) or the hosted project's SQL editor. The SQL editor runs as
`postgres`, so `reporting.*` and `auth.users` work. Example:

```sql
select email, name, started_at, volume_kg
from reporting.workouts
order by started_at desc
limit 20;
```

Studio's table browser shows public tables; reporting views are under the `reporting` schema.

### `npm run db`

```bash
npm run db -- sql "select count(*) from reporting.workouts"
npm run db -- sql "select * from reporting.sets limit 5" --json
npm run db -- users
npm run db -- users --json
```

`sql` prints an aligned table (large cells are truncated with `…`) or JSON. Multiple statements are
allowed; each result is printed. For read-only exploration, prefer `reporting` views.

`sql-file <path>` applies a SQL file in a transaction. It is intended for regenerated SQL (library)
and small fixes, not for schema changes (use migrations).

### Example queries

Add `where email = 'you@example.com'` when the database has more than one user.

**1. Best estimated 1RM per exercise (Epley, working sets, 1–12 reps)**

```sql
select exercise_name,
       round(max(weight_kg * (1 + reps / 30.0)), 1) as best_e1rm_kg,
       count(*) as sets
from reporting.sets
where done and weight_kg is not null and reps between 1 and 12 and set_type <> 'warmup'
group by 1
order by 2 desc;
```

For per-hand exercises this is the estimated 1RM **per hand**; double it if you want the total
implement weight.

**2. Weekly volume for the last 12 weeks**

```sql
select date_trunc('week', started_at)::date as week,
       round(sum(working_volume_kg), 1) as working_volume_kg,
       count(*) as workouts
from reporting.workouts
where started_at >= now() - interval '12 weeks'
group by 1
order by 1;
```

(UTC weeks. For local weeks, use `date_trunc('week', started_at at time zone 'Europe/London')`.)

**3. Bodyweight trend with a 7-entry moving average**

```sql
select date, weight_kg,
       round(avg(weight_kg) over (order by date rows between 6 preceding and current row), 2) as avg_7
from reporting.bodyweight
order by date;
```

**4. Last time I trained an exercise**

```sql
select exercise_name, max(started_at) as last_trained, count(*) as done_sets
from reporting.sets
where done and exercise_name ilike '%bench press%'
group by 1
order by 2 desc;
```

**5. Full set history for one exercise**

```sql
select started_at, workout_name, exercise_name, set_number, set_type,
       weight_kg, reps, rpe, done
from reporting.sets
where exercise_name = 'Bench Press (Barbell)'
order by started_at desc, exercise_position, set_number;
```

**6. Top set per exercise per workout**

```sql
select workout_id, started_at, exercise_name, weight_kg, reps, rpe
from (
  select s.*,
         row_number() over (
           partition by s.workout_id, s.exercise_position
           order by s.weight_kg desc nulls last, s.reps desc nulls last
         ) as rn
  from reporting.sets s
  where s.done and s.set_type <> 'warmup'
) ranked
where rn = 1
order by started_at desc;
```

**7. Volume by primary muscle group**

```sql
select muscle,
       round(sum(s.weight_kg * s.reps * case when s.per_hand then 2 else 1 end), 1) as volume_kg
from reporting.sets s
join reporting.exercise_catalog cat
  on cat.exercise_id = s.exercise_id
 and (cat.user_id is null or cat.user_id = s.user_id)
cross join lateral unnest(cat.primary_muscles) as muscle
where s.done and s.set_type in ('working', 'failure')
  and s.weight_kg is not null and s.reps is not null
group by 1
order by 2 desc;
```

**8. Current routine plan**

```sql
select routine_name, day_position, day_name, exercise_position,
       exercise_name, sets, rep_min, rep_max, target_seconds
from reporting.routine_exercises
order by email, routine_name, day_position, exercise_position;
```

More starters: `reporting.exercise_notes_goals` for notes/goals, `reporting.custom_exercises` for
user-created exercises, `reporting.users` for accounts/invites.

### Useful direct SQL (not reporting)

```sql
-- Invite status of every account
select u.email, u.last_sign_in_at, (a.email is not null) as invited
from auth.users u left join public.allowed_users a on a.email = lower(u.email)
order by u.email;

-- Raw document (for debugging a sync issue)
select id, updated_at, deleted, synced_at, jsonb_pretty(data)
from public.workouts where user_id = '…' and id = '…';

-- Recent sync activity for one user
select 'workouts' as collection, id, updated_at, deleted, synced_at from public.workouts where user_id = '…'
union all
select 'routines', id, updated_at, deleted, synced_at from public.routines where user_id = '…'
order by synced_at desc;
```

## Invites

```bash
npm run db -- invite friend@example.com "Sam"
npm run db -- uninvite friend@example.com
npm run db -- users
```

Or in Studio:

```sql
insert into public.allowed_users (email, note) values (lower('friend@example.com'), 'Sam')
on conflict (email) do update set note = excluded.note;
```

The person still needs an `auth.users` account. The app signs in with Google (or email/password in
local dev); `allowed_users` only gates access after authentication. Removing an invite immediately
blocks `apply_ops`/`pull_changes` and hides all rows via RLS; existing documents are kept.

## Export and import

The app's Settings screen exports **ExportData v1** JSON:

```jsonc
{
  "version": 1,
  "exportedAt": 1796496000000,
  "settings": { /* Settings */ },
  "routines": [ /* Routine[] */ ],
  "workouts": [ /* Workout[] */ ],
  "customExercises": [ /* Exercise[] */ ],
  "exerciseMeta": [ /* ExerciseMeta[] */ ],
  "bodyweight": [ /* BodyweightEntry[] */ ]
}
```

The same JSON can be produced and consumed by the CLI:

```bash
npm run db -- export me@example.com backup.json
npm run db -- import me@example.com backup.json --yes
```

`export` reads live documents only and writes a file that Settings → Import accepts.
`import` validates the file with the **same parser as the app** (`parseImport`), then:

- deletes and re-inserts every document in the file with the file's `updatedAt` (so a restore wins
  even if the database has a newer clock);
- tombstones every existing document that is not in the file (`deleted = true`, `data = '{}'`,
  `updated_at = max(updated_at + 1, now)`), so other devices learn about the removal;
- leaves other users untouched;
- refuses unknown `auth.users` accounts and refuses to run without `--yes` (it prints a preview
  first).

`import` is a **replace**, not a merge. The app's Settings → Import (`replaceAll`) uses the same
semantics. The app also exports CSV (one row per done set) for spreadsheets; the CLI JSON is the
backup format.

## Backups and restore

Workflow: `.github/workflows/db-backup.yml`.

- Runs daily at 02:37 UTC and on `workflow_dispatch`.
- Requires the repository secret `SUPABASE_DB_URL`: the **Session pooler** connection string, with
  `?sslmode=require`. GitHub-hosted runners have no IPv6, and the direct `db.<ref>.supabase.co` host
  is IPv6-only; the pooler is IPv4. Do not use the transaction pooler for `pg_dump`.
- Dumps:
  - `public` + `reporting` schema and data (documents, invite list, sync functions, views,
    comments, RLS policies, exercise library);
  - `auth.users` data only, so user ids survive;
  - `restore-post.sql`: grants/revokes + realtime publication membership.
- Gzips and uploads all three as `db-backup-<run number>` with **90-day retention**. The daily run
  also keeps a free-tier project active.
- Dumps contain emails and password hashes. Keep the repo/artifacts private; copy long-lived backups
  somewhere else. GitHub artifacts expire.

Manual run: Actions → Database backup → Run workflow, or `gh workflow run db-backup.yml`.

### Restore into a fresh project

The dump creates tables, so restore into an **empty** Supabase project (Postgres 17). Restoring over
existing app tables fails with duplicate-object errors. Use the Session pooler URL.

```bash
# Download the artifact from the workflow run, then:
gunzip public-reporting.sql.gz auth-users.sql.gz restore-post.sql.gz

export TARGET_DB_URL='postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require'

# 1. Users first: public tables have FKs to auth.users.
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -f auth-users.sql

# 2. App + reporting schema/data. (The dump's CREATE SCHEMA public line was removed;
#    reporting is created if missing.)
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -f public-reporting.sql

# 3. Security grants, realtime publication.
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -f restore-post.sql
```

Verify:

```sql
select count(*) from auth.users;
select count(*) from public.workouts;
select count(*) from reporting.exercise_library;
select count(*) from reporting.workouts;
select email, invited from reporting.users order by email;
```

Caveats:

- `auth.users` is restored, but **`auth.identities` and sessions are not**. The password hash and
  email are present, so email/password sign-in may work. OAuth (Google) users may need their
  provider identity recreated (Supabase Auth admin API) before sign-in works. Verify each account
  after a restore.
- The app's Supabase URL/anon key must be pointed at the restored project (`.env.local` or hosting
  build config).
- If you restore into a project where migrations were already applied, drop the app tables/schema
  first or restore into a new project. Do not "fix" a failed restore by hand-editing the dump.
- The daily backup is not a migration history. For code/schema, use migrations (below); for data,
  use this backup or `export`.

## Schema changes and migrations

The schema lives in `supabase/migrations/`, ordered by filename. Applied migrations are immutable;
create a new file with a later timestamp (`YYYYMMDDHHMMSS_name.sql`).

```bash
# 1. Write the migration (tables, indexes, views, comments, grants).
# 2. Apply pending migrations to the local stack.
npx supabase migration up --local

# 3. Regenerate data-backed SQL if needed (exercise library).
npm run db:gen-library

# 4. Verify.
npm run check          # typecheck + lint + app unit tests
npm run test:db        # database integration tests (needs the local stack)

# 5. Push to the hosted project (after `npx supabase link --project-ref <ref>`).
npx supabase db push
```

Rules:

- Add `comment on` for new tables/views/columns (units! ms vs timestamptz!). Studio and agents rely
  on it.
- Keep `reporting` private: never add it to `api.schemas` in `supabase/config.jsonc`, never grant it
  to `anon`/`authenticated`. Views run as owner and can see all users' data.
- If a document field becomes reportable, add/extend a view in a new migration; do not make the app
  write derived tables.
- Update `docs/database.md` and `db/tests/` with schema changes.
- Do not edit `20261206000000_sync_schema.sql`; it is already applied everywhere.

### Regenerating the exercise library

`reporting.exercise_library` is data generated from the app bundle:

```bash
npm run db:gen-library            # rewrite the generated migration
npm run db:gen-library -- --check # fail if the file is stale
```

The file is an UPSERT, so re-applying it refreshes names/muscles. On an existing database:

```bash
npm run db -- sql-file supabase/migrations/20261206010100_exercise_library.sql
```

## Local development

```bash
npx supabase start                 # first run pulls images; don't stop a shared stack
npx supabase status -o env         # API_URL, DB_URL, ANON_KEY, SERVICE_ROLE_KEY, STUDIO_URL
npx supabase migration up --local  # apply migrations written since the last run
npm run db -- users                # needs .env.db or DATABASE_URL
npm run test:db                    # throwaway users + RLS/sync/CLI/reporting tests
npx supabase stop                  # only when you're done and nobody else is using it
```

`npx supabase db reset --local` wipes the database and re-applies migrations + `supabase/seed.sql`.
The stack is often shared with other agents/developers: **avoid reset** unless you truly need a clean
database.

The app itself can run without Supabase (`VITE_STORE=local` or no `.env.local`): it uses localStorage
and `/?demo` for demo history. That path does not touch these tables.

Database tests are deliberately separate from `npm run check`: they need Docker and the running
stack. They create users through the admin API (`db-test-*@example.test`), invite them, exercise
RLS/sync/CLI/reporting behaviour, and delete the users afterwards. If a run is interrupted, remove
leftovers:

```sql
delete from public.allowed_users where email like 'db-test-%@example.test';
-- then delete the matching auth users in Studio or the admin API
```

## Security notes

- `reporting` views are **not** read-only by accident: they are read-only because API roles have no
  privileges and the schema is not exposed. Never grant them to `anon`/`authenticated`; they expose
  every user's email and workouts.
- `public.allowed_users` has RLS with no policies and no API grants.
- `service_role` bypasses RLS. Treat its key as a production secret; never ship it in the app.
- The anon/publishable key is safe to ship; it only gets what RLS and function grants allow.
- Backups and exports contain personal data (emails, bodyweights, notes) and password hashes. Treat
  files and artifacts accordingly.
