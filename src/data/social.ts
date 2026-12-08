// Friends data for the UI: the signed-in user's profile + connections as a small external store,
// and fetch hooks for search, the feed and a friend's workouts. Online only (see supabaseSocial.ts);
// screens show `error.message` when a call fails. Writes here are awaited, unlike store.* writes,
// because they need the server's answer (username taken, request accepted…).
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { getSession, subscribeSession } from '../auth/session'
import type { Connection, FeedItem, FriendData, MyProfile, Person, Relation } from '../domain/social'
import type { Exercise } from '../domain/types'
import { usingCloud } from './index'
import { LIBRARY } from './library'
import * as api from './supabaseSocial'
import { SocialError, toSocialError } from './supabaseSocial'

export { SocialError }

/** Friends need the cloud store (an account). False in local mode. */
export const socialEnabled = usingCloud

// ---------- profile + connections store ----------

export interface SocialState {
  /** 'loading' only before the first successful load; later refreshes keep showing the old data. */
  status: 'idle' | 'loading' | 'ready' | 'error'
  /** Null until the user creates a profile. */
  profile: MyProfile | null
  /** Friends and pending requests either way, newest first. */
  connections: Connection[]
  error: SocialError | null
}

const INITIAL: SocialState = { status: 'idle', profile: null, connections: [], error: null }
const STALE_MS = 30_000

let state: SocialState = INITIAL
let inflight: Promise<void> | null = null
let lastLoad = 0
let generation = 0
let started = false
const listeners = new Set<() => void>()

function set(patch: Partial<SocialState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

/** Reloads the profile and connections. Safe to call often (concurrent calls share one request). */
export function refreshSocial(): Promise<void> {
  if (!socialEnabled) return Promise.resolve()
  if (inflight) return inflight
  const gen = generation
  if (state.status !== 'ready') set({ status: 'loading' })
  inflight = (async () => {
    try {
      const profile = await api.getMyProfile()
      const connections = profile ? await api.listConnections() : []
      if (gen !== generation) return
      lastLoad = Date.now()
      set({ status: 'ready', profile, connections, error: null })
    } catch (e) {
      if (gen !== generation) return
      set({ status: state.status === 'ready' ? 'ready' : 'error', error: toSocialError(e) })
    } finally {
      inflight = null
    }
  })()
  return inflight
}

function start() {
  if (started || !socialEnabled) return
  started = true
  let uid: string | null | undefined
  const check = () => {
    const s = getSession()
    const next = s.status === 'signedIn' ? (s.user?.uid ?? null) : s.status === 'loading' ? undefined : null
    if (next === uid) return
    uid = next
    generation++
    inflight = null
    friendCache.clear()
    state = INITIAL
    if (next) void refreshSocial()
    else listeners.forEach((l) => l())
  }
  // The session only notifies on changes, so also read the current one now.
  subscribeSession(check)
  check()
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && uid && Date.now() - lastLoad > STALE_MS) void refreshSocial()
    })
  }
}

function subscribe(listener: () => void) {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const getState = () => state
const getInitial = () => INITIAL

export function useSocial(): SocialState {
  return useSyncExternalStore(subscribe, socialEnabled ? getState : getInitial)
}

/** Friend requests waiting for the signed-in user's answer. */
export function useIncomingRequestCount(): number {
  return useSocial().connections.filter((c) => c.relation === 'incoming').length
}

// ---------- actions ----------

export async function saveProfile(input: { username: string; displayName: string; discoverable: boolean }): Promise<MyProfile> {
  const profile = await api.saveMyProfile(input)
  set({ profile })
  void refreshSocial()
  return profile
}

async function afterChange(userId: string, result: Promise<Relation | void>): Promise<Relation | void> {
  const relation = await result
  friendCache.delete(userId)
  await refreshSocial()
  return relation
}

/** Sends a friend request (or accepts theirs). Resolves to the new relation. */
export const sendRequest = (userId: string) => afterChange(userId, api.sendFriendRequest(userId)) as Promise<Relation>
export const acceptRequest = (userId: string) => afterChange(userId, api.respondFriendRequest(userId, true)) as Promise<Relation>
export const declineRequest = (userId: string) => afterChange(userId, api.respondFriendRequest(userId, false)) as Promise<Relation>
/** Unfriend, cancel a sent request, or decline a received one. */
export const removeConnection = (userId: string) => afterChange(userId, api.removeConnection(userId)) as Promise<void>

// ---------- fetch hooks ----------

export interface AsyncResult<T> {
  data: T | undefined
  error: SocialError | null
  loading: boolean
  reload: () => void
}

/** Runs `load` whenever `key` changes (or reload is called); null key = idle. Keeps old data while reloading. */
function useAsync<T>(key: string | null, load: (force: boolean) => Promise<T>): AsyncResult<T> {
  const [result, setResult] = useState<{ key: string | null; data?: T; error: SocialError | null }>({ key: null, error: null })
  const [tick, setTick] = useState(0)
  const run = useEffectEvent(load)
  const forceRef = useRef(false)

  useEffect(() => {
    if (key == null) return
    let live = true
    const force = forceRef.current
    forceRef.current = false
    run(force).then(
      (data) => live && setResult({ key, data, error: null }),
      (e: unknown) => live && setResult((r) => ({ key, data: r.key === key ? r.data : undefined, error: toSocialError(e) })),
    )
    return () => {
      live = false
    }
  }, [key, tick])

  const reload = useCallback(() => {
    forceRef.current = true
    setTick((t) => t + 1)
  }, [])
  const current = result.key === key
  return {
    data: current ? result.data : undefined,
    error: current ? result.error : null,
    loading: key != null && (!current || (result.data === undefined && result.error === null)),
    reload,
  }
}

/** Debounced profile search. Empty query lists discoverable people. Needs the user's own profile. */
export function usePeopleSearch(query: string, enabled = true): AsyncResult<Person[]> {
  const [debounced, setDebounced] = useState(query.trim())
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250)
    return () => clearTimeout(t)
  }, [query])
  return useAsync(enabled && socialEnabled ? `search:${debounced}` : null, () => api.searchProfiles(debounced))
}

const friendCache = new Map<string, Promise<FriendData>>()

function friendData(userId: string, force: boolean): Promise<FriendData> {
  let cached = friendCache.get(userId)
  if (!cached || force) {
    cached = api.getFriendData(userId)
    friendCache.set(userId, cached)
    cached.catch(() => friendCache.delete(userId))
  }
  return cached
}

const libraryWith = (custom: readonly Exercise[]): Map<string, Exercise> => new Map([...LIBRARY, ...custom].map((e) => [e.id, e]))

export interface FriendView {
  /** Null when the profile doesn't exist or isn't visible. */
  person: Person | null
  /** Only for friends. */
  data: FriendData | null
  /** Library + the friend's custom exercises. */
  exercisesById: Map<string, Exercise>
}

/** Someone's profile and, if you're friends, their finished workouts. Cached per user for this session. */
export function useFriend(userId: string | undefined): AsyncResult<FriendView> {
  return useAsync(userId && socialEnabled ? `friend:${userId}` : null, async (force) => {
    const person = await api.getProfile(userId!)
    if (!person || person.relation !== 'friends') return { person, data: null, exercisesById: libraryWith([]) }
    const data = await friendData(userId!, force)
    return { person, data, exercisesById: libraryWith(data.customExercises) }
  })
}

export interface Feed {
  items: FeedItem[]
  /** Library + that friend's custom exercises. */
  exercisesFor: (userId: string) => Map<string, Exercise>
  loading: boolean
  error: SocialError | null
  hasMore: boolean
  loadMore: () => void
  reload: () => void
}

const FEED_PAGE = 20

/** Friends' finished workouts, newest first, paged. */
export function useFeed(enabled = true): Feed {
  const [items, setItems] = useState<FeedItem[]>([])
  const [exercises, setExercises] = useState<Map<string, Exercise[]>>(new Map())
  // Starts loading so the first render shows a skeleton, not the empty state.
  const [loading, setLoading] = useState(enabled && socialEnabled)
  const [error, setError] = useState<SocialError | null>(null)
  const [hasMore, setHasMore] = useState(true)
  const busy = useRef(false)
  /** startedAt of the oldest item loaded so far (the next page's cursor). */
  const cursor = useRef<number | undefined>(undefined)

  const fetchPage = useCallback(async (reset: boolean) => {
    if (busy.current || !socialEnabled) return
    busy.current = true
    setLoading(true)
    try {
      const [page, ex] = await Promise.all([
        api.getFeed(reset ? undefined : cursor.current, FEED_PAGE),
        reset ? api.getFriendsExercises() : Promise.resolve(null),
      ])
      if (ex) setExercises(ex)
      if (page.length > 0 || reset) cursor.current = page[page.length - 1]?.workout.startedAt
      setItems((prev) => (reset ? page : [...prev, ...page]))
      setHasMore(page.length === FEED_PAGE)
      setError(null)
    } catch (e) {
      setError(toSocialError(e))
    } finally {
      busy.current = false
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (enabled) void fetchPage(true)
  }, [enabled, fetchPage])

  const exercisesFor = useMemo(() => {
    const library = libraryWith([])
    const byUser = new Map([...exercises].map(([userId, custom]) => [userId, libraryWith(custom)]))
    return (userId: string) => byUser.get(userId) ?? library
  }, [exercises])

  return {
    items,
    exercisesFor,
    loading,
    error,
    hasMore,
    loadMore: () => void fetchPage(false),
    reload: () => void fetchPage(true),
  }
}
