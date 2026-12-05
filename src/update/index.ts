// The app's updater, wired to the browser and the store. Null in dev and where service workers
// aren't available (the page always comes from the network there).
import { useSyncExternalStore } from 'react'
import { store } from '../data'
import { createAppUpdater, type AppUpdater, type SwContainer, type UpdateState } from './appUpdate'

export type { UpdateCheck } from './appUpdate'

function sessionStore(): Storage | undefined {
  try {
    return window.sessionStorage
  } catch {
    return undefined
  }
}

export const appUpdater: AppUpdater | null =
  import.meta.env.PROD && typeof navigator !== 'undefined' && 'serviceWorker' in navigator
    ? createAppUpdater({
        sw: navigator.serviceWorker as unknown as SwContainer,
        scriptUrl: '/sw.js',
        reload: () => location.reload(),
        beforeReload: () => {
          // Commit-on-blur fields save when they lose focus.
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
          return store.whenSaved()
        },
        isOnline: () => navigator.onLine,
        session: sessionStore(),
      })
    : null

const IDLE: UpdateState = { updating: false, ready: false }
const noop = () => () => {}

export function useAppUpdate(): UpdateState {
  return useSyncExternalStore(appUpdater?.subscribe ?? noop, appUpdater?.getState ?? (() => IDLE))
}
