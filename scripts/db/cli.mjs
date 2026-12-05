#!/usr/bin/env node
// Lift Tracker database CLI — inspect, invite, export and import without the Supabase dashboard.
// Docs: docs/database.md. Run `npm run db -- --help`.
//
// Connection: DATABASE_URL from the environment or a gitignored .env.db in the repo root. Never
// prints the URL. Use `npx supabase status -o env` to see the local value.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import postgres from 'postgres'
import { databaseUrl, isLocalDatabaseUrl } from './env.mjs'
import { printJson, printResults, printTable } from './format.mjs'
import { loadAppExportImport } from './app-import.mjs'

const HELP = `Lift Tracker database CLI

Usage: npm run db -- <command> [options]

Commands:
  sql "<query>" [--json]        Run SQL. Pretty table by default, JSON with --json.
  sql-file <path>               Apply a SQL file in a transaction (e.g. the generated
                                 exercise-library migration).
  users [--json]                Auth accounts with invite status and workout counts.
  invite <email> [note]         Add an email to the invite list (idempotent).
  uninvite <email>              Remove an email from the invite list.
  export <email> [file]         Write the app's ExportData v1 JSON (Settings → Import can read it).
  import <email> <file> --yes   Validate an export and REPLACE that user's data with it.
                                 Without --yes it only prints what would change.
  help                          This text.

Options:
  --json   JSON instead of a table (sql, users)
  --yes    Required for import (destructive replace)

Connection:
  DATABASE_URL from the environment, else from a gitignored .env.db file in the current
  directory. Local stack: postgresql://postgres:postgres@127.0.0.1:54322/postgres
  Remote: Supabase dashboard → Connect → Session pooler (IPv4), with ?sslmode=require.

Examples:
  npm run db -- users
  npm run db -- invite friend@example.com "Sam"
  npm run db -- sql "select email, invited from reporting.users order by email"
  npm run db -- export me@example.com backup.json
  npm run db -- import me@example.com backup.json --yes

The reporting schema (docs/database.md) is read-only and not exposed through the API.
`

const COLLECTIONS = [
  { collection: 'settings', table: 'settings', key: () => 'settings' },
  { collection: 'routines', table: 'routines', key: (doc) => doc.id },
  { collection: 'workouts', table: 'workouts', key: (doc) => doc.id },
  { collection: 'customExercises', table: 'custom_exercises', key: (doc) => doc.id },
  { collection: 'exerciseMeta', table: 'exercise_meta', key: (doc) => doc.exerciseId },
  { collection: 'bodyweight', table: 'bodyweight', key: (doc) => doc.id },
]

function connect(url) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('DATABASE_URL is not a valid postgres:// URL (check .env.db).')
  }
  const sslmode = parsed.searchParams.get('sslmode')
  parsed.searchParams.delete('sslmode')
  // pgbouncer=true is a Supabase pooler hint for other clients; Postgres rejects it as an unknown
  // startup parameter. Session mode doesn't need it.
  parsed.searchParams.delete('pgbouncer')
  // Local Docker Postgres has no TLS; hosted Supabase requires it (and its pooler URLs say so).
  const ssl = sslmode && sslmode !== 'disable' ? sslmode : isLocalDatabaseUrl(url) ? false : 'require'
  return postgres(parsed.toString(), {
    max: 1,
    idle_timeout: 5,
    connect_timeout: 15,
    ssl,
    onnotice: () => {},
  })
}

const normalizeEmail = (raw) => String(raw ?? '').trim().toLowerCase()

function requireEmail(raw) {
  const email = normalizeEmail(raw)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error(`not a valid email: ${raw}`)
  return email
}

async function findUser(sql, email) {
  const [user] = await sql`select id, email from auth.users where lower(email) = ${email}`
  return user
}

function formatDay(ms) {
  return ms === undefined ? '—' : new Date(ms).toISOString().slice(0, 10)
}

function summaryLines(summary) {
  const range =
    summary.firstWorkoutAt === undefined
      ? undefined
      : `workout range ${formatDay(summary.firstWorkoutAt)} → ${formatDay(summary.lastWorkoutAt)}`
  return [
    `workouts        ${summary.workouts} (${summary.sets} completed sets)`,
    `routines        ${summary.routines}`,
    `custom exercises ${summary.customExercises}`,
    `exercise notes  ${summary.exerciseMeta}`,
    `bodyweight      ${summary.bodyweight ?? 0}`,
    ...(range ? [range] : []),
  ]
}

function defaultExportName(email) {
  const local = email.split('@')[0].replace(/[^a-z0-9._-]+/gi, '-')
  const date = new Date().toISOString().slice(0, 10)
  return `lift-tracker-${local}-${date}.json`
}

// ---------- commands ----------

async function cmdSql(sql, positional, flags) {
  const query = positional.join(' ').trim()
  if (!query) throw new Error('usage: npm run db -- sql "<query>"')
  const result = await sql.unsafe(query)
  printResults(result, flags.has('--json'))
}

async function cmdSqlFile(sql, positional) {
  const path = resolve(positional[0] ?? '')
  if (!positional[0]) throw new Error('usage: npm run db -- sql-file <path>')
  const text = readFileSync(path, 'utf8')
  await sql.begin((tx) => tx.unsafe(text))
  console.log(`Applied ${path}`)
}

async function cmdUsers(sql, _positional, flags) {
  const rows = await sql`
    select
      u.email,
      u.id as user_id,
      u.created_at,
      u.last_sign_in_at,
      (a.email is not null) as invited,
      (select count(*)::int from public.workouts w where w.user_id = u.id and not w.deleted) as workouts
    from auth.users u
    left join public.allowed_users a on a.email = lower(u.email)
    order by u.email nulls last
  `
  if (flags.has('--json')) printJson(rows)
  else printTable(rows, ['email', 'user_id', 'created_at', 'last_sign_in_at', 'invited', 'workouts'])
}

async function cmdInvite(sql, positional) {
  const email = requireEmail(positional[0])
  const note = positional.slice(1).join(' ').trim() || null
  const [row] = await sql`
    insert into public.allowed_users (email, note)
    values (${email}, ${note})
    on conflict (email) do update
      set note = coalesce(excluded.note, public.allowed_users.note)
    returning email, note, (xmax = 0) as inserted
  `
  console.log(`${row.inserted ? 'Invited' : 'Updated invite for'} ${row.email}${row.note ? ` (${row.note})` : ''}`)
}

async function cmdUninvite(sql, positional) {
  const email = requireEmail(positional[0])
  const rows = await sql`delete from public.allowed_users where email = ${email} returning email`
  console.log(rows.length ? `Uninvited ${rows[0].email}` : `${email} was not on the invite list`)
}

async function cmdExport(sql, positional) {
  const email = requireEmail(positional[0])
  const user = await findUser(sql, email)
  if (!user) throw new Error(`no auth.users account for ${email}`)

  const { buildExport, summarizeExport, defaultSettings } = await loadAppExportImport()
  const docs = await sql`
    select 'settings' as collection, id, data from public.settings where user_id = ${user.id} and not deleted
    union all
    select 'routines', id, data from public.routines where user_id = ${user.id} and not deleted
    union all
    select 'workouts', id, data from public.workouts where user_id = ${user.id} and not deleted
    union all
    select 'custom_exercises', id, data from public.custom_exercises where user_id = ${user.id} and not deleted
    union all
    select 'exercise_meta', id, data from public.exercise_meta where user_id = ${user.id} and not deleted
    union all
    select 'bodyweight', id, data from public.bodyweight where user_id = ${user.id} and not deleted
  `
  const by = Object.fromEntries(docs.map((row) => [row.collection, []]))
  for (const row of docs) by[row.collection].push(row.data)

  const settings = by.settings.length ? { ...defaultSettings(), ...by.settings[0] } : defaultSettings()
  const routines = by.routines.sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')))
  const workouts = by.workouts.sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))
  const customExercises = by.custom_exercises.sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')))
  const exerciseMeta = Object.fromEntries(by.exercise_meta.map((m) => [m.exerciseId, m]))
  const data = buildExport(
    { settings, routines, workouts, customExercises, exerciseMeta, bodyweight: by.bodyweight },
    Date.now(),
  )

  const file = resolve(positional[1] ?? defaultExportName(email))
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)
  const summary = summarizeExport(data)
  console.log(`Exported ${user.email} to ${file}`)
  for (const line of summaryLines(summary)) console.log(`  ${line}`)
  // Keep the import hint close to the file the user just wrote.
  console.log(`  (restore: npm run db -- import ${email} "${file}" --yes)`)
}

async function cmdImport(sql, positional, flags) {
  const email = requireEmail(positional[0])
  if (!positional[1]) throw new Error('usage: npm run db -- import <email> <file> --yes')
  const path = resolve(positional[1])
  const text = readFileSync(path, 'utf8')
  const { parseImport, summarizeExport } = await loadAppExportImport()

  let data
  try {
    data = parseImport(text)
  } catch (error) {
    throw new Error(`invalid export file ${path}: ${error.message}`)
  }

  const user = await findUser(sql, email)
  if (!user) throw new Error(`no auth.users account for ${email} — the user must sign up before importing`)

  const summary = summarizeExport(data)
  console.log(`Import preview for ${user.email} from ${path}`)
  for (const line of summaryLines(summary)) console.log(`  ${line}`)
  console.log("  This replaces the user's data: documents not in the file are tombstoned.")

  if (!flags.has('--yes')) {
    console.log('Refusing to replace data without --yes. Re-run with --yes to apply.')
    process.exitCode = 1
    return
  }

  const now = Date.now()
  const tombstoned = { count: 0, collections: {} }
  const imported = {}

  await sql.begin(async (tx) => {
    for (const { collection, table, key } of COLLECTIONS) {
      const source = data[collection]
      // settings is one object in ExportData; everything else is an array.
      const docs = (Array.isArray(source) ? source : source ? [source] : []).map((doc) => ({ key: key(doc), data: doc }))
      const ids = docs.map((doc) => doc.key)
      imported[collection] = docs.length

      // Delete + insert instead of ON CONFLICT: the sync trigger rejects writes whose updatedAt is
      // older than the stored row, but a restore must win even when the file is older than the
      // database (import is an explicit replace). Deleting also clears old tombstones.
      if (docs.length) {
        await tx`delete from public.${tx(table)} where user_id = ${user.id} and id in ${tx(ids)}`
        for (const doc of docs) {
          await tx`
            insert into public.${tx(table)} (user_id, id, data, updated_at, deleted)
            values (${user.id}, ${doc.key}, ${tx.json(doc.data)}, ${doc.data.updatedAt ?? 0}, false)
          `
        }
      }

      // Documents that existed but are absent from the file become tombstones, so other devices
      // learn about the deletion. updated_at+1 guarantees the tombstone beats a clock-skewed row.
      const result = ids.length
        ? await tx`
            update public.${tx(table)}
            set data = '{}'::jsonb, deleted = true, updated_at = greatest(updated_at + 1, ${now})
            where user_id = ${user.id} and not deleted and id <> all(${ids}::text[])
          `
        : await tx`
            update public.${tx(table)}
            set data = '{}'::jsonb, deleted = true, updated_at = greatest(updated_at + 1, ${now})
            where user_id = ${user.id} and not deleted
          `
      if (result.count) {
        tombstoned.count += result.count
        tombstoned.collections[collection] = result.count
      }
    }
  })

  console.log(`Imported into ${user.email}:`)
  for (const { collection } of COLLECTIONS) console.log(`  ${collection.padEnd(15)} ${imported[collection] ?? 0}`)
  console.log(`  tombstoned      ${tombstoned.count}`)
}

// ---------- entry point ----------

async function main() {
  const [command = 'help', ...rest] = process.argv.slice(2)
  const knownFlags = new Set(['--json', '--yes', '--help', '-h'])
  const flags = new Set(rest.filter((arg) => knownFlags.has(arg)))
  const positional = rest.filter((arg) => !knownFlags.has(arg))

  if (command === 'help' || command === '--help' || command === '-h' || flags.has('--help') || flags.has('-h')) {
    console.log(HELP)
    return
  }

  const handlers = {
    sql: cmdSql,
    'sql-file': cmdSqlFile,
    users: cmdUsers,
    invite: cmdInvite,
    uninvite: cmdUninvite,
    export: cmdExport,
    import: cmdImport,
  }
  const handler = handlers[command]
  if (!handler) throw new Error(`unknown command "${command}" (try: npm run db -- --help)`)

  const sql = connect(databaseUrl())
  try {
    await handler(sql, positional, flags)
  } finally {
    await sql.end({ timeout: 5 })
  }
}

main().catch((error) => {
  console.error(`db: ${error.message}`)
  process.exitCode = 1
})
