#!/bin/sh
# Push only the aggregate JSON to a dedicated branch in the chosen repository.
set -eu
umask 077
export GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND='ssh -o BatchMode=yes -o ConnectTimeout=15'
state="$HOME/Library/Application Support/running_page"
if [ ! -s "$state/summary-repository" ]; then
  echo "Daily feed awaits a repository selection." >&2
  exit 78
fi
repo=$(cat "$state/summary-repository")
if ! printf '%s\n' "$repo" | /usr/bin/grep -Eq '^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$'; then
  echo "Invalid GitHub repository identifier." >&2
  exit 78
fi
root=$(cd "$(dirname "$0")/.." && pwd -P)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git -C "$tmp" init -q -b garmin-daily
git -C "$tmp" remote add origin "git@github.com:$repo.git"
ref=refs/heads/garmin-daily
if git -C "$tmp" ls-remote --exit-code origin "$ref" >/dev/null; then
  git -C "$tmp" fetch -q --depth=1 origin "$ref"
  git -C "$tmp" reset -q --hard FETCH_HEAD
else
  rc=$?
  [ "$rc" -eq 2 ] || exit "$rc"
fi
# Refuse unexpected contents (including symlinks) before using this data branch.
tracked=$(git -C "$tmp" ls-files)
if [ -n "$tracked" ] && [ "$tracked" != daily.json ]; then exit 65; fi
if [ -L "$tmp/daily.json" ]; then exit 65; fi
"${RUNNING_PAGE_PYTHON:-python3}" "$root/run_page/garmin_daily.py" "$tmp/daily.json"
git -C "$tmp" add -- daily.json
if ! git -C "$tmp" diff --cached --quiet; then
  git -C "$tmp" -c user.name=running_page -c user.email=running_page@localhost commit -qm 'Refresh daily activity and calories [skip ci]'
  git -C "$tmp" push -q origin "HEAD:$ref"
fi
