#!/usr/bin/env sh
# Build and deploy hosting to Firebase (project from .firebaserc).
# Usage: npm run deploy   (needs .env.local with the Supabase URL + publishable key and `firebase login`)
set -eu
cd "$(dirname "$0")/.."

# Refuse to ship a build that would silently run on the localStorage store.
if ! grep -Eq '^VITE_SUPABASE_URL=.+' .env.local 2>/dev/null || ! grep -Eq '^VITE_SUPABASE_PUBLISHABLE_KEY=.+' .env.local 2>/dev/null; then
  echo "deploy: .env.local with VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY is missing — the build would use the local store. Aborting." >&2
  exit 1
fi
if grep -Eq '^VITE_STORE=local' .env.local; then
  echo "deploy: .env.local sets VITE_STORE=local. Aborting." >&2
  exit 1
fi

npm run build
npx -y firebase-tools@latest deploy --only hosting "$@"
