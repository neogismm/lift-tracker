// @vitest-environment jsdom
// Smoke test: every route renders without crashing.
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import App from './App'

const ROUTES = ['/', '/history', '/routines', '/routines/x', '/exercises', '/exercises/lib%3ABarbell_Squat', '/settings', '/workout/x']

describe('App', () => {
  afterEach(cleanup)
  for (const route of ROUTES) {
    it(`renders ${route}`, async () => {
      window.history.pushState({}, '', route)
      const { container } = render(<App />)
      await act(async () => {})
      expect(container.textContent?.length).toBeGreaterThan(0)
    })
  }
})
