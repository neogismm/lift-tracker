#!/usr/bin/env node
// Generates supabase/migrations/20261206010100_exercise_library.sql from the app's bundled library.
//
//   npm run db:gen-library            rewrite the migration
//   npm run db:gen-library -- --check  fail if the migration is stale (CI-friendly)
//
// The app ships src/data/library/exercises.json (see src/data/library/index.ts for the row shape).
// Reporting views join public.workouts' exercise ids against reporting.exercise_library to show
// names. Regeneration is an idempotent UPSERT: re-running it refreshes names/muscles for existing
// ids. Rows removed from the library are intentionally kept, so old workouts still resolve names.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const sourcePath = join(root, 'src/data/library/exercises.json')
const targetPath = join(root, 'supabase/migrations/20261206010100_exercise_library.sql')

/** @typedef {[string, string, string, string, string[], string[], 0|1, string[]|0, number]} LibraryRow */

const sqlText = (value) => `'${String(value).replaceAll("'", "''")}'`
const sqlArray = (values) =>
  values && values.length ? `array[${values.map(sqlText).join(', ')}]::text[]` : `'{}'::text[]`

function render(rows) {
  const seen = new Set()
  const values = rows.map((row, i) => {
    if (!Array.isArray(row) || row.length < 8) throw new Error(`exercises.json row ${i} is malformed`)
    const [sourceId, name, kind, equipment, primary, secondary, perHand, aliases] = row
    if (!sourceId || !name || !kind || !equipment) throw new Error(`exercises.json row ${i} is missing a required field`)
    const id = `lib:${sourceId}`
    if (seen.has(id)) throw new Error(`duplicate exercise id ${id}`)
    seen.add(id)
    return `  (${[
      sqlText(id),
      sqlText(name),
      sqlText(kind),
      sqlText(equipment),
      sqlArray(primary),
      sqlArray(secondary),
      perHand ? 'true' : 'false',
      aliases ? sqlArray(aliases) : 'null',
    ].join(', ')})`
  })

  return `-- GENERATED FILE — do not edit by hand.
-- Source: src/data/library/exercises.json; generator: scripts/db/gen-library-sql.mjs.
-- Regenerate with \`npm run db:gen-library\` (use --check to verify this file is current).
--
-- On a fresh database this applies automatically (migrations are ordered by filename). After
-- regenerating against an existing database, re-apply just this file:
--   npm run db -- sql-file supabase/migrations/20261206010100_exercise_library.sql
--
-- Idempotent UPSERT: existing library ids get the current name/kind/equipment/muscles/aliases.
-- Exercises removed from the library are not deleted, so historical workouts keep their names.

insert into reporting.exercise_library
  (id, name, kind, equipment, primary_muscles, secondary_muscles, per_hand, aliases)
values
${values.join(',\n')}
on conflict (id) do update set
  name = excluded.name,
  kind = excluded.kind,
  equipment = excluded.equipment,
  primary_muscles = excluded.primary_muscles,
  secondary_muscles = excluded.secondary_muscles,
  per_hand = excluded.per_hand,
  aliases = excluded.aliases;
`
}

const rows = /** @type {LibraryRow[]} */ (JSON.parse(readFileSync(sourcePath, 'utf8')))
const content = render(rows)
const check = process.argv.includes('--check')

if (check) {
  let current = ''
  try {
    current = readFileSync(targetPath, 'utf8')
  } catch {
    // missing file counts as stale
  }
  if (current !== content) {
    console.error(`gen-library: ${targetPath} is out of date; run \`npm run db:gen-library\`.`)
    process.exit(1)
  }
  console.log(`gen-library: up to date (${rows.length} exercises).`)
} else {
  writeFileSync(targetPath, content)
  console.log(`gen-library: wrote ${rows.length} exercises to supabase/migrations/20261206010100_exercise_library.sql`)
}
