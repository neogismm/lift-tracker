// Integration tests for the Supabase schema and db CLI. Kept out of `npm run check` because they
// need the local Docker stack (and a running Postgres). Run with `npm run test:db`.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['db/tests/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // One file at a time: the files share a database and the CLI tests spawn processes.
    fileParallelism: false,
  },
})
