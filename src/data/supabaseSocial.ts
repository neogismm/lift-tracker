// Friends API: thin wrappers over the social RPCs (supabase/migrations/20261208000000_social.sql).
// Online only — unlike the document store there is no cache or outbox; callers show errors.
// UI uses these through src/data/social.ts.
import type { Connection, FeedItem, FriendData, MyProfile, Person, Profile, Relation } from '../domain/social'
import type { Exercise, Workout } from '../domain/types'
import { getSupabase } from '../supabase'

export type SocialErrorCode =
  | 'offline'
  | 'not_signed_in'
  | 'profile_required'
  | 'username_taken'
  | 'username_invalid'
  | 'not_found'
  | 'not_friends'
  | 'too_many_requests'
  | 'unknown'

export class SocialError extends Error {
  readonly code: SocialErrorCode
  constructor(code: SocialErrorCode, message: string) {
    super(message)
    this.name = 'SocialError'
    this.code = code
  }
}

const MESSAGES: Record<SocialErrorCode, string> = {
  offline: "You're offline. Friends need a connection.",
  not_signed_in: 'Sign in to use friends.',
  profile_required: 'Create your profile first.',
  username_taken: 'That username is taken.',
  username_invalid: 'Use 3–20 letters, numbers or _.',
  not_found: "That person doesn't exist any more.",
  not_friends: "You're not friends with this person.",
  too_many_requests: 'Too many pending requests. Wait for some to be answered.',
  unknown: 'Something went wrong. Try again.',
}

const KNOWN = new Set<string>(['profile_required', 'username_taken', 'username_invalid', 'not_found', 'not_friends', 'too_many_requests'])

export function toSocialError(e: unknown): SocialError {
  if (e instanceof SocialError) return e
  const obj = (typeof e === 'object' && e !== null ? e : {}) as { message?: unknown; code?: unknown }
  const message = typeof obj.message === 'string' ? obj.message : String(e)
  let code: SocialErrorCode = 'unknown'
  if (KNOWN.has(message)) code = message as SocialErrorCode
  else if (message === 'not signed in' || obj.code === 'PGRST301') code = 'not_signed_in'
  else if ((typeof navigator !== 'undefined' && navigator.onLine === false) || /failed to fetch|network|load failed/i.test(message)) {
    code = 'offline'
  }
  return new SocialError(code, MESSAGES[code])
}

async function rpc<T>(fn: string, params: Record<string, unknown> = {}): Promise<T> {
  let result: { data: unknown; error: unknown }
  try {
    result = await getSupabase().rpc(fn, params)
  } catch (e) {
    throw toSocialError(e)
  }
  if (result.error) throw toSocialError(result.error)
  return result.data as T
}

interface ProfileRow {
  user_id: string
  username: string
  display_name: string | null
  avatar_url: string | null
}

const toProfile = (r: ProfileRow): Profile => ({
  userId: r.user_id,
  username: r.username,
  displayName: r.display_name ?? '',
  avatarUrl: r.avatar_url,
})

const toMyProfile = (r: ProfileRow & { discoverable: boolean }): MyProfile => ({ ...toProfile(r), discoverable: r.discoverable })

const toWorkout = (id: string, data: unknown): Workout => {
  const w = (data ?? {}) as Partial<Workout>
  return { ...w, id, name: w.name ?? 'Workout', exercises: Array.isArray(w.exercises) ? w.exercises : [] } as Workout
}

export async function getMyProfile(): Promise<MyProfile | null> {
  const rows = await rpc<(ProfileRow & { discoverable: boolean })[]>('get_my_profile')
  return rows[0] ? toMyProfile(rows[0]) : null
}

export async function saveMyProfile(input: { username: string; displayName: string; discoverable: boolean }): Promise<MyProfile> {
  const rows = await rpc<(ProfileRow & { discoverable: boolean })[]>('save_my_profile', {
    p_username: input.username,
    p_display_name: input.displayName,
    p_discoverable: input.discoverable,
  })
  if (!rows[0]) throw new SocialError('unknown', MESSAGES.unknown)
  return toMyProfile(rows[0])
}

/** Empty query: discoverable people, newest first. */
export async function searchProfiles(query: string, limit = 30): Promise<Person[]> {
  const rows = await rpc<(ProfileRow & { relation: Relation })[]>('search_profiles', { p_query: query, p_limit: limit })
  return rows.map((r) => ({ ...toProfile(r), relation: r.relation }))
}

export async function listConnections(): Promise<Connection[]> {
  const rows = await rpc<(ProfileRow & { relation: Connection['relation']; since: string })[]>('list_connections')
  return rows.map((r) => ({ ...toProfile(r), relation: r.relation, since: Date.parse(r.since) }))
}

/** Null when the profile doesn't exist or isn't visible to the caller. */
export async function getProfile(userId: string): Promise<Person | null> {
  const rows = await rpc<(ProfileRow & { relation: Relation })[]>('get_profile', { p_user: userId })
  return rows[0] ? { ...toProfile(rows[0]), relation: rows[0].relation } : null
}

/** Sends a request, or accepts theirs if they already asked. Returns the new relation. */
export const sendFriendRequest = (userId: string) => rpc<Relation>('send_friend_request', { p_user: userId })

export const respondFriendRequest = (userId: string, accept: boolean) =>
  rpc<Relation>('respond_friend_request', { p_user: userId, p_accept: accept })

/** Unfriend, cancel an outgoing request or decline an incoming one. */
export const removeConnection = (userId: string) => rpc<void>('remove_connection', { p_user: userId })

export async function getFriendData(userId: string): Promise<FriendData> {
  const [workouts, exercises] = await Promise.all([
    rpc<{ id: string; data: unknown }[]>('friend_workouts', { p_user: userId }),
    rpc<{ user_id: string; id: string; data: unknown }[]>('friend_exercises', { p_user: userId }),
  ])
  return {
    workouts: workouts.map((r) => toWorkout(r.id, r.data)),
    customExercises: exercises.map((r) => ({ ...(r.data as Exercise), id: r.id })),
  }
}

/** Every friend's custom exercises, grouped by friend user id. */
export async function getFriendsExercises(): Promise<Map<string, Exercise[]>> {
  const rows = await rpc<{ user_id: string; id: string; data: unknown }[]>('friend_exercises', { p_user: null })
  const byUser = new Map<string, Exercise[]>()
  for (const r of rows) {
    const list = byUser.get(r.user_id) ?? []
    list.push({ ...(r.data as Exercise), id: r.id })
    byUser.set(r.user_id, list)
  }
  return byUser
}

/** Friends' finished workouts, newest first. Pass the last item's `workout.startedAt` as `before` for the next page. */
export async function getFeed(before?: number, limit = 30): Promise<FeedItem[]> {
  const rows = await rpc<(ProfileRow & { id: string; started_at: number; data: unknown })[]>('friend_feed', {
    p_before: before ?? null,
    p_limit: limit,
  })
  return rows.map((r) => ({ profile: toProfile(r), workout: toWorkout(r.id, r.data) }))
}
