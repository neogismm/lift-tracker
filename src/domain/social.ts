// Friends: profiles, connections and friends' workouts. Pure types/helpers (no React, no network).
import type { Exercise, Workout } from './types'

/** How the signed-in user relates to someone. 'outgoing' = I asked them; 'incoming' = they asked me. */
export type Relation = 'none' | 'friends' | 'outgoing' | 'incoming' | 'self'

export interface Profile {
  userId: string
  /** Unique handle, lowercase a-z 0-9 _ (3-20). */
  username: string
  /** May be empty: use `profileName`. */
  displayName: string
  /** From the Google account (https), or null. */
  avatarUrl: string | null
}

export interface MyProfile extends Profile {
  /** Listed in Discover/search. False = findable only by exact username. */
  discoverable: boolean
}

export interface Person extends Profile {
  relation: Relation
}

export interface Connection extends Person {
  relation: 'friends' | 'outgoing' | 'incoming'
  /** ms epoch: when the friendship started, or when the request was sent. */
  since: number
}

/** One friend's workout in the feed. */
export interface FeedItem {
  profile: Profile
  workout: Workout
}

/** A friend's shareable data: finished workouts (newest first, notes removed) and custom exercises. */
export interface FriendData {
  workouts: Workout[]
  customExercises: Exercise[]
}

export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/

export const profileName = (p: Pick<Profile, 'displayName' | 'username'>): string => p.displayName.trim() || p.username

/** Normalizes user input into a username candidate ('@Jane Doe' → 'jane_doe'). */
export function toUsername(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[\s-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 20)
}

/** A starting username from the account name or email ('Jane Doe' → 'jane_doe'). */
export function suggestUsername(displayName: string | null, email: string | null): string {
  const base = toUsername(displayName ?? '') || toUsername((email ?? '').split('@')[0] ?? '')
  return base.length >= 3 ? base : `${base}lifter`.slice(0, 20)
}

export function usernameError(username: string): string | null {
  if (username.length < 3) return 'At least 3 characters.'
  if (!USERNAME_PATTERN.test(username)) return 'Use letters, numbers and _ only.'
  return null
}
