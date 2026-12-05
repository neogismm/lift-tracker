#!/usr/bin/env sh
# Build and deploy hosting + Firestore rules to Firebase (project from .firebaserc).
# Usage: npm run deploy   (needs .env.local with VITE_FIREBASE_* and `firebase login` on this machine)
set -eu
cd "$(dirname "$0")/.."

# Refuse to ship a build that would silently run on the localStorage store.
if ! grep -Eq '^VITE_FIREBASE_PROJECT_ID=.+' .env.local 2>/dev/null; then
  echo "deploy: .env.local with VITE_FIREBASE_* is missing — the build would use the local store. Aborting." >&2
  exit 1
fi
if grep -Eq '^VITE_STORE=local' .env.local || grep -Eq '^VITE_FIREBASE_EMULATORS=true' .env.local; then
  echo "deploy: .env.local sets VITE_STORE=local or VITE_FIREBASE_EMULATORS=true. Aborting." >&2
  exit 1
fi

npm run build
npx -y firebase-tools@latest deploy --only hosting,firestore:rules "$@"
