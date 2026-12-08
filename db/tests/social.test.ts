import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  admin,
  anonClient,
  applyOps,
  cleanupUser,
  closeDb,
  createTestUser,
  customExerciseDoc,
  db,
  removeTestUsers,
  signInAs,
  workoutDoc,
  type TestUser,
} from './helpers'

type Client = Awaited<ReturnType<typeof signInAs>>

interface Person {
  user: TestUser
  client: Client
  username: string
}

interface ProfileRow {
  user_id: string
  username: string
  display_name: string
  avatar_url: string | null
  discoverable?: boolean
}

interface SearchRow {
  user_id: string
  username: string
  display_name: string
  avatar_url: string | null
  relation: string
}

interface ConnectionRow extends SearchRow {
  since: string
}

interface WorkoutRow {
  id: string
  data: { notes?: string; name?: string; exercises: Array<{ notes?: string; sets: unknown[] }> }
}

interface ExerciseRow {
  user_id: string
  id: string
  data: Record<string, unknown>
}

interface FeedRow extends SearchRow {
  id: string
  started_at: number
  data: WorkoutRow['data']
}

// Usernames are 3-20 of [a-z0-9_], so every test user gets a per-run prefix to stay unique and
// easy to identify in the shared local database.
const tag = `s${randomUUID().replace(/-/g, '').slice(0, 7)}`
const users: TestUser[] = []
const people: Record<string, Person> = {}

// One shared seed for every friend-data test, with distinct startedAt values for ordering.
const base = Date.now()
const workoutIds = {
  fbNew: `fb-new-${randomUUID()}`,
  fbOld: `fb-old-${randomUUID()}`,
  fbUnfinished: `fb-open-${randomUUID()}`,
  fbDeleted: `fb-gone-${randomUUID()}`,
  fe: `fe-feed-${randomUUID()}`,
  fc: `fc-stranger-${randomUUID()}`,
  fa: `fa-own-${randomUUID()}`,
}
const exerciseIds = {
  fb: `custom:${tag}-fb-curl`,
  fbDeleted: `custom:${tag}-fb-gone`,
  fe: `custom:${tag}-fe-curl`,
  fc: `custom:${tag}-fc-curl`,
  fa: `custom:${tag}-fa-curl`,
}

/** A finished workout carrying notes on both the workout and its exercises. */
function privateWorkout(id: string, startedAt: number) {
  const doc = workoutDoc(id, {
    startedAt,
    endedAt: startedAt + 1_800_000,
    updatedAt: startedAt,
    notes: 'workout secret',
  })
  doc.exercises[0].notes = 'exercise secret'
  return doc
}

async function call<T>(client: Client, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await client.rpc(fn, args)
  if (error) throw new Error(`${fn} failed: ${error.message} (${error.code ?? 'no code'})`)
  return data as T
}

async function saveProfile(person: Person, displayName = '', discoverable = true, username = person.username) {
  const { error } = await person.client.rpc('save_my_profile', {
    p_username: username,
    p_display_name: displayName,
    p_discoverable: discoverable,
  })
  if (error) throw new Error(`save_my_profile failed for ${username}: ${error.message} (${error.code})`)
}

function byUser(rows: Array<{ user_id: string }>, person: Person) {
  return rows.find((row) => row.user_id === person.user.id)
}

beforeAll(async () => {
  const labels = [
    'searcher',
    'sb',
    'sc',
    'a_b',
    'axb',
    'ra',
    'rb',
    'rc',
    'rd',
    'capper',
    'nobody',
    'fa',
    'fb',
    'fc',
    'fd',
    'fe',
    'p1',
    'p2',
    'p3',
    'p4',
  ]
  const made = await Promise.all(
    labels.map(async (label) => {
      const user = await createTestUser(`db-social-${label}`)
      const client = await signInAs(user)
      return { label, user, client, username: `${tag}_${label}` }
    }),
  )
  for (const entry of made) {
    users.push(entry.user)
    people[entry.label] = { user: entry.user, client: entry.client, username: entry.username }
  }

  // Avatars are copied from auth metadata, never from the client. p2/p4 get an insecure avatar_url.
  await admin().auth.admin.updateUserById(people.p2.user.id, {
    user_metadata: { avatar_url: 'http://insecure.example.test/avatar.png' },
  })
  await admin().auth.admin.updateUserById(people.p3.user.id, {
    user_metadata: { picture: 'https://example.test/picture.png' },
  })
  await admin().auth.admin.updateUserById(people.p4.user.id, {
    user_metadata: {
      avatar_url: 'http://insecure.example.test/avatar.png',
      picture: 'https://example.test/picture.png',
    },
  })

  await Promise.all([
    saveProfile(people.searcher),
    saveProfile(people.sb, 'Samtastic Lifter'),
    saveProfile(people.sc, 'Hidden Person', false),
    saveProfile(people.a_b),
    saveProfile(people.axb),
    saveProfile(people.ra, 'Request A'),
    saveProfile(people.rb, 'Request B'),
    saveProfile(people.rc, 'Request C'),
    saveProfile(people.rd, 'Request D'),
    saveProfile(people.capper),
    saveProfile(people.fa, 'Friend A'),
    saveProfile(people.fb, 'Friend Bee'),
    saveProfile(people.fc, 'Stranger C'),
    saveProfile(people.fd, 'Pending D'),
    saveProfile(people.fe, 'Friend Fee'),
    saveProfile(people.p1, 'Profile One'),
    saveProfile(people.p2),
    saveProfile(people.p3),
    saveProfile(people.p4),
  ])

  // fa is friends with fb and fe, and has a pending outgoing request to fd.
  await call(people.fa.client, 'send_friend_request', { p_user: people.fb.user.id })
  await call(people.fb.client, 'respond_friend_request', { p_user: people.fa.user.id, p_accept: true })
  await call(people.fa.client, 'send_friend_request', { p_user: people.fe.user.id })
  await call(people.fe.client, 'respond_friend_request', { p_user: people.fa.user.id, p_accept: true })
  await call(people.fa.client, 'send_friend_request', { p_user: people.fd.user.id })

  await applyOps(people.fb.client, [
    { type: 'set', collection: 'workouts', key: workoutIds.fbOld, data: privateWorkout(workoutIds.fbOld, base - 6_000) },
    { type: 'set', collection: 'workouts', key: workoutIds.fbNew, data: privateWorkout(workoutIds.fbNew, base - 4_000) },
    { type: 'set', collection: 'workouts', key: workoutIds.fbDeleted, data: privateWorkout(workoutIds.fbDeleted, base - 12_000) },
  ])
  const unfinished = privateWorkout(workoutIds.fbUnfinished, base - 1_000)
  delete unfinished.endedAt
  await applyOps(people.fb.client, [
    { type: 'set', collection: 'workouts', key: workoutIds.fbUnfinished, data: unfinished },
    { type: 'delete', collection: 'workouts', key: workoutIds.fbDeleted, at: base + 1_000 },
  ])

  await applyOps(people.fe.client, [
    { type: 'set', collection: 'workouts', key: workoutIds.fe, data: privateWorkout(workoutIds.fe, base - 8_000) },
  ])
  await applyOps(people.fc.client, [
    { type: 'set', collection: 'workouts', key: workoutIds.fc, data: privateWorkout(workoutIds.fc, base - 10_000) },
  ])
  await applyOps(people.fa.client, [
    { type: 'set', collection: 'workouts', key: workoutIds.fa, data: privateWorkout(workoutIds.fa, base - 2_000) },
  ])

  await applyOps(people.fb.client, [
    { type: 'set', collection: 'exercises', key: exerciseIds.fb, data: customExerciseDoc({ id: exerciseIds.fb, name: 'FB Curl', updatedAt: base }) },
    {
      type: 'set',
      collection: 'exercises',
      key: exerciseIds.fbDeleted,
      data: customExerciseDoc({ id: exerciseIds.fbDeleted, name: 'Gone Curl', updatedAt: base }),
    },
  ])
  await applyOps(people.fb.client, [{ type: 'delete', collection: 'exercises', key: exerciseIds.fbDeleted, at: base + 1_000 }])
  await applyOps(people.fe.client, [
    { type: 'set', collection: 'exercises', key: exerciseIds.fe, data: customExerciseDoc({ id: exerciseIds.fe, name: 'FE Curl', updatedAt: base }) },
  ])
  await applyOps(people.fc.client, [
    { type: 'set', collection: 'exercises', key: exerciseIds.fc, data: customExerciseDoc({ id: exerciseIds.fc, name: 'FC Curl', updatedAt: base }) },
  ])
  await applyOps(people.fa.client, [
    { type: 'set', collection: 'exercises', key: exerciseIds.fa, data: customExerciseDoc({ id: exerciseIds.fa, name: 'FA Curl', updatedAt: base }) },
  ])
})

afterAll(async () => {
  await removeTestUsers(users)
  await closeDb()
})

describe('API surface', () => {
  it('rejects every social RPC for anon', async () => {
    const anon = anonClient()
    const none = randomUUID()
    const calls: Array<[string, Record<string, unknown>]> = [
      ['get_my_profile', {}],
      ['save_my_profile', { p_username: 'anon_user', p_display_name: '', p_discoverable: true }],
      ['search_profiles', { p_query: '' }],
      ['list_connections', {}],
      ['send_friend_request', { p_user: none }],
      ['respond_friend_request', { p_user: none, p_accept: true }],
      ['remove_connection', { p_user: none }],
      ['get_profile', { p_user: none }],
      ['friend_workouts', { p_user: none }],
      ['friend_exercises', {}],
      ['friend_feed', {}],
    ]
    for (const [fn, args] of calls) {
      const { error } = await anon.rpc(fn, args)
      expect(error?.code, fn).toBe('42501')
      expect(error?.message, fn).toContain('permission denied')
    }
  })

  it('keeps profiles and friendships off the API and behind RLS', async () => {
    const selectProfiles = await people.ra.client.from('profiles').select('*')
    expect(selectProfiles.error?.code).toBe('42501')
    const selectFriendships = await people.ra.client.from('friendships').select('*')
    expect(selectFriendships.error?.code).toBe('42501')
    const insertProfile = await people.ra.client.from('profiles').insert({ user_id: people.ra.user.id, username: 'nope' })
    expect(insertProfile.error?.code).toBe('42501')
    const updateFriendship = await people.ra.client
      .from('friendships')
      .update({ status: 'accepted' })
      .eq('requester', people.ra.user.id)
    expect(updateFriendship.error?.code).toBe('42501')

    const [grants] = await db()`
      select
        has_table_privilege('anon', 'public.profiles', 'select') as anon_profiles,
        has_table_privilege('authenticated', 'public.profiles', 'select') as auth_profiles,
        has_table_privilege('authenticated', 'public.friendships', 'select') as auth_friendships,
        has_function_privilege('anon', 'public.get_my_profile()', 'execute') as anon_rpc,
        has_function_privilege('authenticated', 'public.friend_feed(bigint, int)', 'execute') as auth_rpc
    `
    expect(grants).toEqual({
      anon_profiles: false,
      auth_profiles: false,
      auth_friendships: false,
      anon_rpc: false,
      auth_rpc: true,
    })

    const tables = await db()`
      select relname, relrowsecurity from pg_class
      where oid in ('public.profiles'::regclass, 'public.friendships'::regclass)
      order by relname
    `
    expect(tables).toEqual([
      { relname: 'friendships', relrowsecurity: true },
      { relname: 'profiles', relrowsecurity: true },
    ])
    const [{ count: policies }] = await db()`
      select count(*)::int as count from pg_policies
      where schemaname = 'public' and tablename in ('profiles', 'friendships')
    `
    expect(policies).toBe(0)
  })
})

describe('save_my_profile', () => {
  it('normalises the username and display name, then updates in place', async () => {
    const created = await call<ProfileRow[]>(people.p1.client, 'save_my_profile', {
      p_username: `  ${people.p1.username.toUpperCase()}  `,
      p_display_name: '  Profile One  ',
      p_discoverable: true,
    })
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({
      user_id: people.p1.user.id,
      username: people.p1.username,
      display_name: 'Profile One',
      avatar_url: null,
      discoverable: true,
    })

    const updated = await call<ProfileRow[]>(people.p1.client, 'save_my_profile', {
      p_username: people.p1.username,
      p_display_name: 'Profile One Updated',
      p_discoverable: false,
    })
    expect(updated[0]).toMatchObject({
      user_id: people.p1.user.id,
      username: people.p1.username,
      display_name: 'Profile One Updated',
      discoverable: false,
    })

    const mine = await call<ProfileRow[]>(people.p1.client, 'get_my_profile')
    expect(mine[0]).toMatchObject({ username: people.p1.username, discoverable: false })
  })

  it('returns no row until a profile exists', async () => {
    expect(await call<ProfileRow[]>(people.nobody.client, 'get_my_profile')).toEqual([])

    // A rejected save must not create the profile either.
    const invalid = await people.nobody.client.rpc('save_my_profile', {
      p_username: 'ab',
      p_display_name: '',
      p_discoverable: true,
    })
    expect(invalid.error?.code).toBe('22023')
    expect(await call<ProfileRow[]>(people.nobody.client, 'get_my_profile')).toEqual([])
  })

  it('rejects usernames outside the handle rules with username_invalid', async () => {
    const invalid = ['', 'ab', 'a'.repeat(21), 'has space', 'has-dash', 'ünïcode', 'name!']
    for (const username of invalid) {
      const { error } = await people.nobody.client.rpc('save_my_profile', {
        p_username: username,
        p_display_name: '',
        p_discoverable: true,
      })
      expect(error?.code, username).toBe('22023')
      expect(error?.message, username).toBe('username_invalid')
    }
    expect(await call<ProfileRow[]>(people.nobody.client, 'get_my_profile')).toEqual([])
  })

  it('rejects a username another user already has with username_taken', async () => {
    const clash = await people.p3.client.rpc('save_my_profile', {
      p_username: people.p1.username.toUpperCase(),
      p_display_name: 'Impostor',
      p_discoverable: true,
    })
    expect(clash.error?.code).toBe('23505')
    expect(clash.error?.message).toBe('username_taken')

    // The profile was not touched by the failed attempt.
    const mine = await call<ProfileRow[]>(people.p1.client, 'get_my_profile')
    expect(mine[0]).toMatchObject({ username: people.p1.username, display_name: 'Profile One Updated' })

    // Re-saving your own username is allowed (already covered) and the same user can rename.
    const renamed = await call<ProfileRow[]>(people.p3.client, 'save_my_profile', {
      p_username: people.p3.username,
      p_display_name: 'Third',
      p_discoverable: true,
    })
    expect(renamed[0]).toMatchObject({ username: people.p3.username, display_name: 'Third' })
  })

  it('copies only an https avatar from auth metadata', async () => {
    const p2 = await call<ProfileRow[]>(people.p2.client, 'get_my_profile')
    expect(p2[0].avatar_url).toBeNull() // metadata avatar_url is http
    const p3 = await call<ProfileRow[]>(people.p3.client, 'get_my_profile')
    expect(p3[0].avatar_url).toBe('https://example.test/picture.png') // `picture` fallback
    const p4 = await call<ProfileRow[]>(people.p4.client, 'get_my_profile')
    expect(p4[0].avatar_url).toBe('https://example.test/picture.png') // http avatar_url skipped for https picture

    // Clients cannot supply an avatar: the function does not take one.
    const injected = await people.p1.client.rpc('save_my_profile', {
      p_username: people.p1.username,
      p_display_name: 'Profile One Updated',
      p_discoverable: false,
      p_avatar_url: 'https://evil.example.test/evil.png',
    })
    expect(injected.error?.code).toBe('PGRST202')
    expect((await call<ProfileRow[]>(people.p1.client, 'get_my_profile'))[0].avatar_url).toBeNull()
  })

  it('defaults discoverable to true when the flag is null', async () => {
    const saved = await call<ProfileRow[]>(people.p4.client, 'save_my_profile', {
      p_username: people.p4.username,
      p_display_name: 'Profile Four',
      p_discoverable: null,
    })
    expect(saved[0].discoverable).toBe(true)
  })
})

describe('search_profiles', () => {
  it('requires the caller to have a profile', async () => {
    const search = await people.nobody.client.rpc('search_profiles', { p_query: '' })
    expect(search.error?.code).toBe('22023')
    expect(search.error?.message).toBe('profile_required')

    const request = await people.nobody.client.rpc('send_friend_request', { p_user: people.ra.user.id })
    expect(request.error?.code).toBe('22023')
    expect(request.error?.message).toBe('profile_required')
  })

  it('lists discoverable profiles on an empty query, excluding yourself and hidden profiles', async () => {
    const rows = await call<SearchRow[]>(people.searcher.client, 'search_profiles', { p_query: '', p_limit: 100 })
    const usernames = rows.map((row) => row.username)
    expect(usernames).toContain(people.sb.username)
    expect(usernames).not.toContain(people.searcher.username)
    expect(usernames).not.toContain(people.sc.username)
    expect(rows.every((row) => row.user_id !== people.searcher.user.id)).toBe(true)
    expect(byUser(rows, people.sb)?.relation).toBe('none')
  })

  it('hides non-discoverable profiles from partial search but finds them by exact username', async () => {
    const partial = await call<SearchRow[]>(people.searcher.client, 'search_profiles', { p_query: `${tag}_s` })
    const partialNames = partial.map((row) => row.username)
    expect(partialNames).toContain(people.sb.username)
    expect(partialNames).not.toContain(people.sc.username)

    const nameMatch = await call<SearchRow[]>(people.searcher.client, 'search_profiles', { p_query: 'samtastic' })
    expect(nameMatch.map((row) => row.username)).toContain(people.sb.username)

    const exact = await call<SearchRow[]>(people.searcher.client, 'search_profiles', { p_query: people.sc.username })
    expect(exact.map((row) => row.username)).toEqual([people.sc.username])
    expect(exact[0]).toMatchObject({ display_name: 'Hidden Person', relation: 'none' })

    const atExact = await call<SearchRow[]>(people.searcher.client, 'search_profiles', { p_query: `@${people.sc.username}` })
    expect(atExact.map((row) => row.username)).toEqual([people.sc.username])

    // Even an exact self-lookup excludes yourself.
    expect(await call<SearchRow[]>(people.searcher.client, 'search_profiles', { p_query: people.searcher.username })).toEqual([])
  })

  it('treats LIKE wildcards in the query literally', async () => {
    // `a_b` / `axb` differ only where the query has an underscore: unescaped, both would match.
    const underscore = await call<SearchRow[]>(people.searcher.client, 'search_profiles', {
      p_query: `${tag}_a_`,
    })
    expect(underscore.map((row) => row.username)).toEqual([people.a_b.username])

    const percent = await call<SearchRow[]>(people.searcher.client, 'search_profiles', { p_query: `${tag}%` })
    expect(percent).toEqual([])
  })

  it('reports the relation to each profile', async () => {
    const rows = await call<SearchRow[]>(people.searcher.client, 'search_profiles', { p_query: '', p_limit: 100 })
    expect(rows.every((row) => row.relation === 'none')).toBe(true)
  })
})

describe('get_profile', () => {
  it('shows yourself, discoverable profiles and nothing hidden', async () => {
    const self = await call<ProfileRow[]>(people.searcher.client, 'get_profile', { p_user: people.searcher.user.id })
    expect(self[0]).toMatchObject({ user_id: people.searcher.user.id, relation: 'self' })

    const listed = await call<ProfileRow[]>(people.searcher.client, 'get_profile', { p_user: people.sb.user.id })
    expect(listed[0]).toMatchObject({ username: people.sb.username, relation: 'none' })

    const hidden = await call<ProfileRow[]>(people.searcher.client, 'get_profile', { p_user: people.sc.user.id })
    expect(hidden).toEqual([])
  })
})

describe('friend requests', () => {
  it('walks send → pending → mutual request → friends', async () => {
    expect(await call<string>(people.ra.client, 'send_friend_request', { p_user: people.rb.user.id })).toBe('outgoing')
    // Sending twice is a no-op.
    expect(await call<string>(people.ra.client, 'send_friend_request', { p_user: people.rb.user.id })).toBe('outgoing')

    const outgoing = await call<ConnectionRow[]>(people.ra.client, 'list_connections')
    expect(outgoing.filter((row) => row.user_id === people.rb.user.id)).toEqual([
      expect.objectContaining({
        user_id: people.rb.user.id,
        username: people.rb.username,
        display_name: 'Request B',
        relation: 'outgoing',
        since: expect.any(String),
      }),
    ])
    expect(byUser(await call<ConnectionRow[]>(people.rb.client, 'list_connections'), people.ra)?.relation).toBe('incoming')

    const fromSender = await call<SearchRow[]>(people.ra.client, 'search_profiles', { p_query: people.rb.username })
    expect(fromSender[0].relation).toBe('outgoing')

    // The addressee asking back accepts the pending request instead of creating another row.
    expect(await call<string>(people.rb.client, 'send_friend_request', { p_user: people.ra.user.id })).toBe('friends')

    const senderView = byUser(await call<ConnectionRow[]>(people.ra.client, 'list_connections'), people.rb)
    expect(senderView?.relation).toBe('friends')
    expect(senderView?.since).toEqual(expect.any(String))
    expect(byUser(await call<ConnectionRow[]>(people.rb.client, 'list_connections'), people.ra)?.relation).toBe('friends')
    expect((await call<SearchRow[]>(people.rb.client, 'search_profiles', { p_query: people.ra.username }))[0].relation).toBe(
      'friends',
    )
    const friendProfile = await call<ProfileRow[]>(people.ra.client, 'get_profile', { p_user: people.rb.user.id })
    expect(friendProfile[0].relation).toBe('friends')

    const [{ count }] = await db()`
      select count(*)::int as count from public.friendships
      where (requester = ${people.ra.user.id} and addressee = ${people.rb.user.id})
         or (requester = ${people.rb.user.id} and addressee = ${people.ra.user.id})
    `
    expect(count).toBe(1)
  })

  it('declines, accepts and removes a connection', async () => {
    await call(people.rc.client, 'send_friend_request', { p_user: people.rd.user.id })
    expect(
      await call<string>(people.rd.client, 'respond_friend_request', { p_user: people.rc.user.id, p_accept: false }),
    ).toBe('none')
    expect(await call<ConnectionRow[]>(people.rd.client, 'list_connections')).toEqual([])
    expect(await call<ConnectionRow[]>(people.rc.client, 'list_connections')).toEqual([])

    await call(people.rc.client, 'send_friend_request', { p_user: people.rd.user.id })
    expect(
      await call<string>(people.rd.client, 'respond_friend_request', { p_user: people.rc.user.id, p_accept: true }),
    ).toBe('friends')
    const [accepted] = await db()`
      select status, accepted_at from public.friendships
      where requester = ${people.rc.user.id} and addressee = ${people.rd.user.id}
    `
    expect(accepted.status).toBe('accepted')
    expect(accepted.accepted_at).toBeTruthy()

    // An unfriend deletes the row.
    await call(people.rd.client, 'remove_connection', { p_user: people.rc.user.id })
    expect(byUser(await call<ConnectionRow[]>(people.rc.client, 'list_connections'), people.rd)).toBeUndefined()

    // Cancelling an outgoing request deletes it too, and removing a stranger is a no-op.
    await call(people.rc.client, 'send_friend_request', { p_user: people.rd.user.id })
    expect(await call<string>(people.rc.client, 'send_friend_request', { p_user: people.rd.user.id })).toBe('outgoing')
    await call(people.rc.client, 'remove_connection', { p_user: people.rd.user.id })
    await call(people.rc.client, 'remove_connection', { p_user: people.ra.user.id })
    const [{ count }] = await db()`
      select count(*)::int as count from public.friendships
      where (requester = ${people.rc.user.id} and addressee = ${people.rd.user.id})
         or (requester = ${people.rd.user.id} and addressee = ${people.rc.user.id})
    `
    expect(count).toBe(0)
    expect(await call<ConnectionRow[]>(people.rc.client, 'list_connections')).toEqual([])
  })

  it('refuses yourself and users without a profile', async () => {
    const self = await people.ra.client.rpc('send_friend_request', { p_user: people.ra.user.id })
    expect(self.error?.code).toBe('22023')
    expect(self.error?.message).toBe('not_found')

    const noProfile = await people.ra.client.rpc('send_friend_request', { p_user: people.nobody.user.id })
    expect(noProfile.error?.code).toBe('22023')
    expect(noProfile.error?.message).toBe('not_found')

    const missing = await people.ra.client.rpc('send_friend_request', { p_user: randomUUID() })
    expect(missing.error?.code).toBe('22023')
    expect(missing.error?.message).toBe('not_found')
  })

  it('caps pending outgoing requests at 50', async () => {
    // Cheapest way to reach the cap: insert the pending rows as the superuser, bypassing the FK
    // triggers so no 50 extra auth users are needed.
    const bogus = Array.from({ length: 50 }, () => randomUUID())
    try {
      await db().begin(async (tx) => {
        await tx.unsafe('set local session_replication_role = replica')
        await tx`
          insert into public.friendships (requester, addressee, status)
          select ${people.capper.user.id}::uuid, addressee, 'pending' from unnest(${bogus}::uuid[]) as addressee
        `
      })
      const capped = await people.capper.client.rpc('send_friend_request', { p_user: people.ra.user.id })
      expect(capped.error?.code).toBe('22023')
      expect(capped.error?.message).toBe('too_many_requests')
    } finally {
      await db()`delete from public.friendships where requester = ${people.capper.user.id}`
    }

    expect(await call<string>(people.capper.client, 'send_friend_request', { p_user: people.ra.user.id })).toBe('outgoing')
    await call(people.capper.client, 'remove_connection', { p_user: people.ra.user.id })
  })
})

describe('friend data', () => {
  it('refuses non-friends and pending requests', async () => {
    for (const person of [people.fc, people.fd]) {
      const workouts = await people.fa.client.rpc('friend_workouts', { p_user: person.user.id })
      expect(workouts.error?.code, person.username).toBe('42501')
      expect(workouts.error?.message, person.username).toBe('not_friends')
      const exercises = await people.fa.client.rpc('friend_exercises', { p_user: person.user.id })
      expect(exercises.error?.code, person.username).toBe('42501')
      expect(exercises.error?.message, person.username).toBe('not_friends')
    }
  })

  it("returns a friend's finished, live workouts newest first, without notes", async () => {
    const rows = await call<WorkoutRow[]>(people.fa.client, 'friend_workouts', { p_user: people.fb.user.id, p_limit: 100 })
    expect(rows.map((row) => row.id)).toEqual([workoutIds.fbNew, workoutIds.fbOld])

    for (const row of rows) {
      expect(row.data).not.toHaveProperty('notes')
      for (const exercise of row.data.exercises) expect(exercise).not.toHaveProperty('notes')
    }
    // The rest of the document survives, and nothing from other users leaks in.
    expect(rows[0].data.name).toBe(`Workout ${workoutIds.fbNew}`)
    expect(rows[0].data.exercises[0].sets).toHaveLength(3)
    expect(rows.map((row) => row.id)).not.toContain(workoutIds.fc)
    expect(rows.map((row) => row.id)).not.toContain(workoutIds.fa)

    const limited = await call<WorkoutRow[]>(people.fa.client, 'friend_workouts', { p_user: people.fb.user.id, p_limit: 1 })
    expect(limited.map((row) => row.id)).toEqual([workoutIds.fbNew])
  })

  it('returns only friends’ live custom exercises', async () => {
    const own = await call<ExerciseRow[]>(people.fa.client, 'friend_exercises', { p_user: people.fb.user.id })
    expect(own.map((row) => row.id)).toEqual([exerciseIds.fb])
    expect(own[0]).toMatchObject({ user_id: people.fb.user.id, data: { name: 'FB Curl' } })

    const everyFriend = await call<ExerciseRow[]>(people.fa.client, 'friend_exercises')
    expect(everyFriend.map((row) => row.id).sort()).toEqual([exerciseIds.fb, exerciseIds.fe].sort())
    const userIds = everyFriend.map((row) => row.user_id)
    expect(userIds).not.toContain(people.fc.user.id)
    expect(userIds).not.toContain(people.fa.user.id)
    expect(everyFriend.map((row) => row.id)).not.toContain(exerciseIds.fbDeleted)
    expect(everyFriend.map((row) => row.id)).not.toContain(exerciseIds.fc)
  })
})

describe('friend_feed', () => {
  it('lists accepted friends’ finished workouts newest first, with profile fields', async () => {
    const feed = await call<FeedRow[]>(people.fa.client, 'friend_feed', { p_limit: 30 })
    expect(feed.map((row) => row.id)).toEqual([workoutIds.fbNew, workoutIds.fbOld, workoutIds.fe])
    expect(feed.every((row) => row.user_id !== people.fa.user.id)).toBe(true)

    expect(feed[0]).toMatchObject({
      user_id: people.fb.user.id,
      username: people.fb.username,
      display_name: 'Friend Bee',
      avatar_url: null,
    })
    expect(Number(feed[0].started_at)).toBe(base - 4_000)
    expect(feed[0].data).not.toHaveProperty('notes')
    for (const row of feed) for (const exercise of row.data.exercises) expect(exercise).not.toHaveProperty('notes')

    // Deleted, unfinished, pending and stranger workouts never show up.
    const ids = feed.map((row) => row.id)
    expect(ids).not.toContain(workoutIds.fbDeleted)
    expect(ids).not.toContain(workoutIds.fbUnfinished)
    expect(ids).not.toContain(workoutIds.fc)
  })

  it('pages with p_before', async () => {
    const first = await call<FeedRow[]>(people.fa.client, 'friend_feed', { p_limit: 2 })
    expect(first.map((row) => row.id)).toEqual([workoutIds.fbNew, workoutIds.fbOld])

    const second = await call<FeedRow[]>(people.fa.client, 'friend_feed', {
      p_limit: 2,
      p_before: Number(first.at(-1)?.started_at),
    })
    expect(second.map((row) => row.id)).toEqual([workoutIds.fe])

    const third = await call<FeedRow[]>(people.fa.client, 'friend_feed', {
      p_limit: 2,
      p_before: Number(second.at(-1)?.started_at),
    })
    expect(third).toEqual([])
  })
})

describe('account deletion', () => {
  it('cascades the profile and friendships', async () => {
    const gone = await createTestUser('db-social-cascade-gone')
    const stays = await createTestUser('db-social-cascade-stays')
    users.push(gone, stays)
    const goneClient = await signInAs(gone)
    const staysClient = await signInAs(stays)

    for (const [client, username] of [
      [goneClient, `${tag}_gone`],
      [staysClient, `${tag}_stays`],
    ] as const) {
      const { error } = await client.rpc('save_my_profile', {
        p_username: username,
        p_display_name: '',
        p_discoverable: true,
      })
      expect(error).toBeNull()
    }
    await call(goneClient, 'send_friend_request', { p_user: stays.id })
    await call(staysClient, 'respond_friend_request', { p_user: gone.id, p_accept: true })

    await cleanupUser(gone)

    const [{ count: profiles }] = await db()`select count(*)::int as count from public.profiles where user_id = ${gone.id}`
    expect(profiles).toBe(0)
    const [{ count: friendships }] = await db()`
      select count(*)::int as count from public.friendships
      where requester = ${gone.id} or addressee = ${gone.id}
    `
    expect(friendships).toBe(0)
    expect(await call<ConnectionRow[]>(staysClient, 'list_connections')).toEqual([])
  })
})
