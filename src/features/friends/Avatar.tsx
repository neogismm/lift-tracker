import type { Profile } from '../../domain/social'
import { profileName } from '../../domain/social'

const SIZES = { sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-16 w-16 text-xl' } as const

/** Round profile picture, or the first letter of the name when there is none. */
export function Avatar({ profile, size = 'md' }: { profile: Pick<Profile, 'avatarUrl' | 'displayName' | 'username'>; size?: keyof typeof SIZES }) {
  const cls = `${SIZES[size]} shrink-0 rounded-full bg-surface-2`
  if (profile.avatarUrl) return <img src={profile.avatarUrl} alt="" referrerPolicy="no-referrer" className={`${cls} object-cover`} />
  return (
    <div aria-hidden className={`${cls} flex items-center justify-center font-semibold text-muted`}>
      {profileName(profile).slice(0, 1).toUpperCase()}
    </div>
  )
}
