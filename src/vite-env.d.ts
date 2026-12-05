/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** 'local' forces the localStorage store even if Supabase is configured. */
  readonly VITE_STORE?: 'local' | 'supabase'
  readonly VITE_SUPABASE_URL?: string
  /** Publishable (anon) key — safe to ship in the bundle; RLS protects the data. */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  /**
   * Production host without a scheme (e.g. lift-tracker-cdab0.firebaseapp.com). Other Firebase
   * Hosting domains redirect here so there is one origin — and therefore one auth session, one
   * offline cache and one OAuth redirect URL. Unset in dev.
   */
  readonly VITE_CANONICAL_HOST?: string
  readonly VITE_FIREBASE_API_KEY?: string
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string
  readonly VITE_FIREBASE_APP_ID?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
