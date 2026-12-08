import { describe, expect, it } from 'vitest'
import { toSocialError } from '../data/supabaseSocial'
import { profileName, suggestUsername, toUsername, usernameError } from './social'

describe('usernames', () => {
  it('normalizes input', () => {
    expect(toUsername('  @Jane Doe ')).toBe('jane_doe')
    expect(toUsername('ana-maría!')).toBe('ana_mara')
    expect(toUsername('x'.repeat(30))).toHaveLength(20)
  })

  it('suggests from the name, then the email, padding short ones', () => {
    expect(suggestUsername('Jane Doe', 'j@x.com')).toBe('jane_doe')
    expect(suggestUsername(null, 'lifter.42@x.com')).toBe('lifter42')
    expect(suggestUsername('Al', null)).toBe('allifter')
    expect(usernameError(suggestUsername(null, null))).toBeNull()
  })

  it('validates', () => {
    expect(usernameError('ab')).toMatch(/3/)
    expect(usernameError('Abc')).toMatch(/letters/)
    expect(usernameError('abc_123')).toBeNull()
  })

  it('falls back to the username for display', () => {
    expect(profileName({ displayName: ' ', username: 'bob' })).toBe('bob')
    expect(profileName({ displayName: 'Bob B', username: 'bob' })).toBe('Bob B')
  })
})

describe('toSocialError', () => {
  it('maps server error messages to codes with friendly text', () => {
    expect(toSocialError({ message: 'username_taken', code: '23505' }).code).toBe('username_taken')
    expect(toSocialError({ message: 'not_friends' }).message).toMatch(/not friends/)
    expect(toSocialError({ message: 'not signed in' }).code).toBe('not_signed_in')
    expect(toSocialError(new TypeError('Failed to fetch')).code).toBe('offline')
    expect(toSocialError({ message: 'boom' }).code).toBe('unknown')
  })
})
