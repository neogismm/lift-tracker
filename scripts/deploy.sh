#!/usr/bin/env sh
# Build and deploy hosting to Firebase (project from .firebaserc).
# Usage: npm run deploy   (needs .env.local with the Supabase URL + publishable key and `firebase login`)
#
# Every deploy is a new version v1.0.N (shown in Settings): the patch number is bumped before the
# build, and after a successful deploy the bump is committed as "Release vX.Y.Z" and tagged vX.Y.Z.
# A failed build or deploy puts the old version back.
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

previous=$(node -p "require('./package.json').version")
npm version patch --no-git-tag-version >/dev/null
version=$(node -p "require('./package.json').version")
deployed=0
restore() {
  if [ "$deployed" -eq 0 ]; then
    npm version "$previous" --no-git-tag-version --allow-same-version >/dev/null
    echo "deploy: failed — version stays v$previous." >&2
  fi
}
trap restore EXIT
echo "deploy: v$version"

npm run build
# Pinned so that a deploy never picks up a new CLI release by surprise; bump it on purpose.
npx -y firebase-tools@16.0.1 deploy --only hosting "$@"
deployed=1

if git commit -q -m "Release v$version" -- package.json package-lock.json && git tag -a "v$version" -m "Release v$version"; then
  echo "deploy: v$version is live; committed and tagged (push with: git push --follow-tags)."
else
  echo "deploy: v$version is live, but committing/tagging the version failed — commit package.json yourself." >&2
fi
