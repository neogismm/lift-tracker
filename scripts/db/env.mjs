// Reads DATABASE_URL from the environment or a gitignored .env.db file in the current directory.
// Never log the value: it contains the database password.
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ENV_FILE = '.env.db'

/** Minimal dotenv parser: KEY=VALUE, optional `export`, quotes, # comments. */
function parseEnvFile(text) {
  const values = {}
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
    if (!match) continue
    let value = match[2].trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    } else {
      value = value.replace(/\s+#.*$/, '')
    }
    values[match[1]] = value
  }
  return values
}

/**
 * Returns the Postgres connection string. Precedence: process env, then .env.db.
 * The CLI refuses to guess a database so it can never accidentally write somewhere unexpected.
 */
export function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL
  const path = resolve(process.cwd(), ENV_FILE)
  if (existsSync(path)) {
    const values = parseEnvFile(readFileSync(path, 'utf8'))
    if (values.DATABASE_URL) return values.DATABASE_URL
  }
  throw new Error(
    'DATABASE_URL is not set.\n' +
      `Create ${ENV_FILE} (gitignored) with one line:\n` +
      '  DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres\n' +
      'or export DATABASE_URL. See docs/database.md.',
  )
}

/** True when the URL points at this machine (used only for the SSL decision). */
export function isLocalDatabaseUrl(url) {
  try {
    const host = new URL(url).hostname
    return host === 'localhost' || host === '127.0.0.1' || host === '::1'
  } catch {
    return false
  }
}
