#!/usr/bin/env sh
# Add and remove git worktrees without waiting on node_modules.
# Usage: sh scripts/worktree.sh add <path> <new-branch> [base]   (base defaults to main)
#        sh scripts/worktree.sh modules [path]   (for a worktree something else created; default: here)
#        sh scripts/worktree.sh remove <path>
#
# add and modules hardlink node_modules from the main checkout (files that tools rewrite in place are
# not shared), or run `npm ci` when that would not be safe. Env files are never copied.
# remove never forces and never deletes a branch; node_modules is deleted in the background.
set -eu

die() {
  echo "worktree: $*" >&2
  exit 1
}
usage() {
  die "usage: sh scripts/worktree.sh add <path> <new-branch> [base] | modules [path] | remove <path>"
}

repo=$(cd "$(dirname "$0")/.." && pwd -P)
main=$(git -C "$repo" worktree list --porcelain | sed -n '1s/^worktree //p')
[ -n "$main" ] || die "cannot find the main checkout."
main=$(cd "$main" && pwd -P)

# True if the main node_modules holds what the main package-lock.json asks for.
in_sync() {
  node -e '
    const read = (f) => JSON.parse(require("fs").readFileSync(f, "utf8")).packages
    const want = read(process.argv[1]), have = read(process.argv[2])
    const missing = Object.keys(want).some((k) => k && !want[k].optional && !have[k])
    const differs = Object.keys(have).some((k) => k && have[k].version !== want[k]?.version)
    process.exit(missing || differs ? 1 : 0)
  ' "$main/package-lock.json" "$main/node_modules/.package-lock.json" 2>/dev/null
}

# Hardlink every package plus .bin. Other dot entries are caches. .package-lock.json comes last, so
# its absence marks an unfinished node_modules, and is a copy, as npm may rewrite it in place.
link_modules() {
  mkdir "$path/node_modules" || return 1
  for entry in "$main/node_modules"/* "$main/node_modules"/.[!.]* "$main/node_modules"/..?*; do
    [ -e "$entry" ] || [ -L "$entry" ] || continue
    case ${entry##*/} in
      .bin) ;;
      .*) continue ;;
    esac
    cp -al "$entry" "$path/node_modules/" || return 1
  done
  cp -p "$main/node_modules/.package-lock.json" "$path/node_modules/"
}

# Give the worktree at $path its node_modules.
install_modules() {
  if cmp -s "$main/package-lock.json" "$path/package-lock.json" && in_sync; then
    if link_modules; then
      echo "worktree: node_modules hardlinked from $main."
      return 0
    fi
    echo "worktree: hardlinking failed; installing instead." >&2
    # Not there before this run (both callers check), so link_modules made it.
    if [ -d "$path/node_modules" ] && [ ! -L "$path/node_modules" ]; then
      rm -rf -- "$path/node_modules"
    fi
  else
    echo "worktree: the main node_modules does not match this lockfile; installing instead."
  fi
  (cd "$path" && npm ci --prefer-offline --no-audit --no-fund)
}

added=0
report_add() {
  [ "$added" -eq 0 ] || return 0
  if [ -e "$path" ]; then
    echo "worktree: failed — $path is left in place (branch $branch), node_modules may be missing or partial. Run npm ci there, or: sh scripts/worktree.sh remove '$path'" >&2
  elif git -C "$repo" show-ref --verify -q "refs/heads/$branch"; then
    echo "worktree: failed — no worktree at $path, but branch $branch was created and is kept." >&2
  fi
}

add() {
  path=$1
  branch=$2
  base=${3:-main}
  [ -n "$path" ] || usage
  case $path in
    /*) ;;
    *) path=$PWD/$path ;;
  esac
  if [ -e "$path" ] || [ -L "$path" ]; then
    die "$path already exists."
  fi
  case $branch in -*) die "'$branch' is not a valid branch name." ;; esac
  git check-ref-format "refs/heads/$branch" || die "'$branch' is not a valid branch name."
  if git -C "$repo" show-ref --verify -q "refs/heads/$branch"; then
    die "branch $branch already exists."
  fi
  git -C "$repo" rev-parse --verify -q "$base^{commit}" >/dev/null || die "base $base not found."

  trap report_add EXIT
  trap 'exit 1' HUP INT TERM
  git -C "$repo" worktree add -b "$branch" "$path" "$base"

  install_modules
  added=1
  echo "worktree: .env.local is not there (env files are never copied); tests and the local store work without it."
}

modules() {
  path=$(git -C "${1:-.}" rev-parse --show-toplevel) || die "${1:-.} is not in a git worktree."
  path=$(CDPATH='' cd -- "$path" && pwd -P)
  [ "$path" != "$main" ] || die "$path is the main checkout; run npm install there."
  ours=$(git -C "$main" rev-parse --path-format=absolute --git-common-dir)
  theirs=$(git -C "$path" rev-parse --path-format=absolute --git-common-dir)
  [ "$ours" = "$theirs" ] || die "$path is not a worktree of this repository."
  if [ -d "$path/node_modules" ] && [ ! -e "$path/node_modules/.package-lock.json" ]; then
    die "$path/node_modules is unfinished (an interrupted install?). Delete it and run this again."
  elif [ -e "$path/node_modules" ] || [ -L "$path/node_modules" ]; then
    die "$path/node_modules already exists."
  fi
  trap 'die "interrupted; delete $path/node_modules and run this again."' HUP INT TERM
  install_modules
}

moved=0
trash=
restore_modules() {
  [ "$moved" -eq 1 ] || return 0
  [ -d "$trash/node_modules" ] || return 0
  if [ -d "$path" ] && [ ! -e "$path/node_modules" ] && mv "$trash/node_modules" "$path/node_modules"; then
    rmdir "$trash"
    echo "worktree: not removed; node_modules is back in $path." >&2
  else
    echo "worktree: not fully removed; node_modules is in $trash/node_modules." >&2
  fi
}

remove() {
  [ -d "$1" ] || die "$1 is not a directory."
  path=$(CDPATH='' cd -- "$1" && pwd -P)

  list=$(git -C "$repo" worktree list --porcelain)
  found=0
  locked=0
  current=
  while IFS= read -r line; do
    case $line in
      'worktree '*)
        current=${line#worktree }
        if [ -d "$current" ]; then
          current=$(CDPATH='' cd -- "$current" && pwd -P)
        fi
        [ "$current" != "$path" ] || found=1
        case $current in "$path"/*) die "another worktree is inside it: $current" ;; esac
        ;;
      locked | 'locked '*)
        [ "$current" != "$path" ] || locked=1
        ;;
    esac
  done <<LIST
$list
LIST

  [ "$path" != "$main" ] || die "$path is the main checkout."
  [ "$found" -eq 1 ] || die "$path is not a worktree of this repository."
  case $(pwd -P)/ in
    "$path"/*) die "you are inside $path; run this from somewhere else." ;;
  esac
  [ "$locked" -eq 0 ] || die "$path is locked (git worktree unlock it first)."

  status=$(git -C "$path" -c core.quotePath=false status --porcelain --ignored=matching --untracked-files=all)
  kept=$(printf '%s\n' "$status" | grep -Ev '^(!! (node_modules/?|dist/?|.*\.tsbuildinfo))?$' || true)
  if [ -n "$kept" ]; then
    echo "worktree: not removing $path; it has files that would be lost (?? untracked, !! ignored):" >&2
    printf '%s\n' "$kept" >&2
    exit 1
  fi

  # Commits that only this worktree knows about would be lost with it.
  gitdir=$(git -C "$path" rev-parse --absolute-git-dir)
  for state in rebase-merge rebase-apply MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD BISECT_LOG; do
    [ ! -e "$gitdir/$state" ] || die "$path has a git operation in progress ($state)."
  done
  if ! git -C "$path" symbolic-ref -q HEAD >/dev/null; then
    refs=$(git -C "$path" for-each-ref --count=1 --contains HEAD)
    [ -n "$refs" ] || die "$path has commits that are on no branch; create one there first."
  fi

  # Move node_modules aside (a rename) so git has little left to delete.
  if [ -d "$path/node_modules" ] && [ ! -L "$path/node_modules" ]; then
    trash=$(mktemp -d "$(dirname "$path")/.worktree-trash.XXXXXX")
    trap restore_modules EXIT
    trap 'exit 1' HUP INT TERM
    moved=1
    if ! mv "$path/node_modules" "$trash/node_modules"; then
      moved=0
      rmdir "$trash"
      die "could not move $path/node_modules; nothing removed."
    fi
  fi
  git -C "$main" worktree remove "$path"

  if [ "$moved" -eq 1 ]; then
    moved=0
    if [ -n "$trash" ] && [ -d "$trash/node_modules" ]; then
      # setsid, where there is one, so that closing the terminal does not stop the delete.
      detach=$(command -v setsid || true)
      nohup ${detach:+"$detach"} rm -rf -- "$trash" </dev/null >/dev/null 2>&1 &
    fi
  fi
  echo "worktree: removed $path (its branch is kept)."
}

case ${1:-} in
  add)
    [ "$#" -ge 3 ] && [ "$#" -le 4 ] || usage
    shift
    add "$@"
    ;;
  modules)
    [ "$#" -le 2 ] || usage
    modules "${2:-.}"
    ;;
  remove)
    [ "$#" -eq 2 ] && [ -n "$2" ] || usage
    remove "$2"
    ;;
  *) usage ;;
esac
