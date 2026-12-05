// Owned by T1. The only place Firebase is initialized. Nothing outside src/firebase.ts,
// src/data/firestoreStore.ts and src/auth/ may import Firebase.
//
// Initialization is lazy: importing this module does nothing, so the app runs on the local
// store (and tests run) without Firebase config.
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app'
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth'
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore'

export interface FirebaseServices {
  app: FirebaseApp
  auth: Auth
  db: Firestore
}

let services: FirebaseServices | undefined

export function getFirebase(): FirebaseServices {
  if (services) return services
  const env = import.meta.env
  // Re-use an existing app/auth/db if this module was re-evaluated (Vite HMR).
  const fresh = getApps().length === 0
  const app = fresh
    ? initializeApp({
        apiKey: env.VITE_FIREBASE_API_KEY,
        authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
        projectId: env.VITE_FIREBASE_PROJECT_ID,
        storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
        messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
        appId: env.VITE_FIREBASE_APP_ID,
      })
    : getApp()
  const auth = fresh
    ? initializeAuth(app, {
        // IndexedDB keeps the session across reloads and offline; localStorage is the fallback.
        persistence: [indexedDBLocalPersistence, browserLocalPersistence],
        popupRedirectResolver: browserPopupRedirectResolver,
      })
    : getAuth(app)
  const db = fresh
    ? initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
        ignoreUndefinedProperties: true,
      })
    : getFirestore(app)

  // Local testing against `firebase emulators:start --only auth,firestore`.
  if (fresh && env.VITE_FIREBASE_EMULATORS === 'true') {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectFirestoreEmulator(db, '127.0.0.1', 8080)
  }

  services = { app, auth, db }
  return services
}
