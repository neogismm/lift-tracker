import { createFirestoreStore } from './firestoreStore'
import { createLocalStore } from './localStore'
import type { Store } from './store'

/** Firebase is used only when configured AND not forced local (VITE_STORE=local). */
export const usingFirebase =
  import.meta.env.VITE_STORE !== 'local' && Boolean(import.meta.env.VITE_FIREBASE_PROJECT_ID)

export const store: Store = usingFirebase ? createFirestoreStore() : createLocalStore()
