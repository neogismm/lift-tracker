// Optional integration test against a local Supabase stack (`npx supabase start`).
//
//   SUPABASE_IT=1 SUPABASE_SECRET_KEY=... SUPABASE_PUBLISHABLE_KEY=... npm test
//
// Skipped by `npm run check`. It creates throwaway users through the admin API, allows one in
// public.allowed_users and removes both afterwards; it never resets or stops the stack.
import { createClient } from '@supabase/supabase-js'
import { afterAll, describe, expect, it } from 'vitest'
import { createSyncEngine, classifyFailure, type SyncEngine } from './syncEngine'
import { memorySyncStorage } from './syncStorage'
import { rpcFor } from './supabaseStore'
import type { DocChange } from './syncedStore'

declare const process: { env: Record<string, string | undefined> }

const enabled = process.env.SUPABASE_IT === '1'
const API = process.env.SUPABASE_API_URL ?? 'http://127.0.0.1:54321'
const SECRET = process.env.SUPABASE_SECRET_KEY ?? process.env.SECRET_KEY
const PUBLISHABLE = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.PUBLISHABLE_KEY
const PASSWORD = 'sync-integration-test-123'

const created: Array<{ uid: string; email: string }> = []

function adminHeaders() {
  return { apikey: SECRET!, Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' }
}

async function createUser(email: string): Promise<string> {
  const response = await fetch(`${API}/auth/v1/admin/users`, {
    method: 'POST',
    headers: adminHeaders(),
    body: JSON.stringify({ email, password: PASSWORD, email_confirm: true }),
  })
  if (!response.ok) throw new Error(`creating ${email} failed: ${response.status} ${await response.text()}`)
  return ((await response.json()) as { id: string }).id
}

async function allow(email: string): Promise<void> {
  const response = await fetch(`${API}/rest/v1/allowed_users`, {
    method: 'POST',
    headers: { ...adminHeaders(), Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ email: email.toLowerCase(), note: 'sync integration test' }),
  })
  if (!response.ok) throw new Error(`allowing ${email} failed: ${response.status} ${await response.text()}`)
}

async function signIn(email: string) {
  const client = createClient(API, PUBLISHABLE!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data, error } = await client.auth.signInWithPassword({ email, password: PASSWORD })
  if (error) throw error
  return { client, uid: data.user!.id }
}

async function until(check: () => boolean, label: string) {
  for (let i = 0; i < 500; i++) {
    if (check()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`timed out waiting for ${label}`)
}

function attach(engine: SyncEngine, uid: string, collection: 'routines' | 'meta') {
  const batches: DocChange[][] = []
  const errors: unknown[] = []
  engine.listen(
    uid,
    collection,
    (changes) => batches.push(changes),
    (e) => errors.push(e),
  )
  return { batches, errors }
}

afterAll(async () => {
  for (const { uid, email } of created) {
    // Delete the auth user (cascades their rows), then their invite.
    await fetch(`${API}/auth/v1/admin/users/${uid}`, { method: 'DELETE', headers: adminHeaders() }).catch(() => {})
    await fetch(`${API}/rest/v1/allowed_users?email=eq.${encodeURIComponent(email)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    }).catch(() => {})
  }
})

describe.skipIf(!enabled)('supabase sync (integration)', () => {
  it('syncs sets, settings merges and deletes through the real RPCs', async () => {
    expect(SECRET && PUBLISHABLE, 'set SUPABASE_SECRET_KEY and SUPABASE_PUBLISHABLE_KEY').toBeTruthy()
    const email = `it-${Date.now()}@example.com`
    const uid = await createUser(email)
    created.push({ uid, email })
    await allow(email)

    const { client } = await signIn(email)
    const storage = memorySyncStorage()
    const engine = createSyncEngine({ rpc: rpcFor(client), storage, firstSyncTimeoutMs: 10_000, retryBaseMs: 500 })
    const routines = attach(engine, uid, 'routines')
    const meta = attach(engine, uid, 'meta')
    await until(() => routines.batches.length > 0 && meta.batches.length > 0, 'the first pulls')
    expect(routines.batches[0]).toEqual([])

    // A set reaches the table and comes back through a normal pull (which is a full pull here).
    await engine.set(uid, 'routines', 'r1', { id: 'r1', name: 'Integration', days: [], createdAt: 1, updatedAt: 1 })
    const { data: stored, error: storedError } = await client
      .from('routines')
      .select('data, deleted, updated_at')
      .eq('id', 'r1')
      .single()
    expect(storedError).toBeNull()
    expect(stored).toMatchObject({ deleted: false, updated_at: 1, data: { id: 'r1', name: 'Integration' } })

    // A field merge keeps the rest of the settings document and drops undefined fields.
    await engine.mergeSettings(uid, { unit: 'lb', activeRoutineId: undefined, updatedAt: 2 })
    const { data: settings, error: settingsError } = await client
      .from('settings')
      .select('data')
      .eq('id', 'settings')
      .single()
    expect(settingsError).toBeNull()
    expect(settings!.data).toMatchObject({ unit: 'lb', updatedAt: 2 })
    expect('activeRoutineId' in settings!.data).toBe(false)

    // A delete is a tombstone, not a missing row.
    await engine.remove(uid, 'routines', 'r1')
    const { data: deleted } = await client.from('routines').select('data, deleted').eq('id', 'r1').single()
    expect(deleted).toMatchObject({ deleted: true, data: {} })

    // A reload sees the cached settings and no deleted routine.
    engine.dispose()
    const reloaded = createSyncEngine({ rpc: rpcFor(client), storage, firstSyncTimeoutMs: 10_000, retryBaseMs: 500 })
    const routines2 = attach(reloaded, uid, 'routines')
    const meta2 = attach(reloaded, uid, 'meta')
    await until(() => routines2.batches.length > 0 && meta2.batches.length > 0, 'the reloaded cache')
    expect(routines2.batches[0]).toEqual([])
    expect(meta2.batches[0].find((change) => change.key === 'settings')?.data).toMatchObject({ unit: 'lb' })
    reloaded.dispose()
  }, 30_000)

  it('maps not-invited accounts to permission-denied', async () => {
    expect(SECRET && PUBLISHABLE, 'set SUPABASE_SECRET_KEY and SUPABASE_PUBLISHABLE_KEY').toBeTruthy()
    const email = `it-denied-${Date.now()}@example.com`
    const uid = await createUser(email)
    created.push({ uid, email })

    const { client } = await signIn(email)
    const rpc = rpcFor(client)
    const failure = await rpc('pull_changes', { since: null }).then(
      () => null,
      (e: unknown) => e,
    )
    expect(failure).not.toBeNull()
    expect(classifyFailure(failure)).toBe('permission')
  }, 30_000)
})
