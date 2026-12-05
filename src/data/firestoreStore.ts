// Owned by ticket T1. Implements Store on Firestore with offline persistence.
import type { Store } from './store'

export function createFirestoreStore(): Store {
  throw new Error('Firestore store not implemented yet (ticket T1). Remove VITE_FIREBASE_* env vars to use the local store.')
}
