#!/usr/bin/env bash
# The release script against a repository of its own and a GitHub that only writes down what it is asked.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# The checks run on GitHub too, where these would change what the script does
unset GITHUB_ACTIONS GITHUB_OUTPUT GITHUB_STEP_SUMMARY

mkdir "$tmp/bin" "$tmp/state"
cat > "$tmp/bin/gh" <<'GH'
#!/usr/bin/env bash
echo "$*" >> "$GH_LOG"
case "$1 $2" in
  "release view") [ -f "$GH_STATE/$3" ] && cat "$GH_STATE/$3" || exit 1 ;;
  "run list") echo 42 ;;
  "run watch") [ -z "${BUILD_FAILS:-}" ] || exit 1
    echo true > "$GH_STATE/$(git -C "$REMOTE" tag --sort=-v:refname | head -1)" ;;
  "release edit") echo false > "$GH_STATE/$3" ;;
esac
GH
cat > "$tmp/bin/node" <<'NODE'
#!/usr/bin/env bash
if [[ $1 == */update-summary.cjs || $1 == */notes.mjs ]]; then exec "$REAL_NODE" "$@"; fi
[[ $1 == desktop/scripts/check-channel.mjs && $2 == draft && -f "$GH_STATE/$3" && -z ${CHANNEL_FAILS:-} ]]
NODE
chmod +x "$tmp/bin/gh" "$tmp/bin/node"
export REAL_NODE="$(command -v node)"
export PATH="$tmp/bin:$PATH" GH_LOG="$tmp/gh.log" GH_STATE="$tmp/state" REMOTE="$tmp/remote.git" RELEASE_WAIT=0
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t GIT_CONFIG_GLOBAL=/dev/null

git init -q --bare -b main "$REMOTE"
# What the students read, with an entry for each version built below
NOTES='<section id="v2.3.10"></section><section id="v2.4.0"></section><section id="v2.4.1"></section>'
# A commit made straight in the remote, as a merged pull request would leave it
commit() {
  local blob page tree parent=()
  blob=$(printf '%s' "$NOTES" | git -C "$REMOTE" hash-object -w --stdin)
  local summary updates
  summary=$(printf '%s' "${SUMMARY:-}" | git -C "$REMOTE" hash-object -w --stdin)
  updates=$(printf '100644 blob %s\t%s.json\n' "$summary" v2.3.10 "$summary" v2.4.0 "$summary" v2.4.1 | git -C "$REMOTE" mktree)
  page=$(printf '100644 blob %s\tnouveautes.html\n040000 tree %s\tupdates\n' "$blob" "$updates" | git -C "$REMOTE" mktree)
  tree=$(printf '040000 tree %s\tlanding\n' "$page" | git -C "$REMOTE" mktree)
  if [ -n "${NOTE:-}" ]; then
    local note
    note=$(printf '100644 blob %s\tone.json\n' "$(printf '%s' "$NOTE" | git -C "$REMOTE" hash-object -w --stdin)" | git -C "$REMOTE" mktree)
    tree=$(printf '040000 tree %s\tlanding\n040000 tree %s\tnotes\n' "$page" "$note" | git -C "$REMOTE" mktree)
  fi
  if git -C "$REMOTE" rev-parse -q --verify main > /dev/null; then parent=(-p main); fi
  git -C "$REMOTE" update-ref refs/heads/main "$(git -C "$REMOTE" commit-tree "$tree" "${parent[@]}" -m "$1")"
}
commit one
git -C "$REMOTE" tag v2.3.9
echo false > "$GH_STATE/v2.3.9"
git clone -q "$REMOTE" "$tmp/repo"

release() { (cd "$tmp/repo" && bash "$here/release.sh" "$@"); }
tags() { git -C "$REMOTE" tag --sort=v:refname | tr '\n' ' '; }
fail() { echo "FAIL: $1" >&2; exit 1; }

release <<< "" | grep -q "rien de nouveau" || fail "nothing new is said"
[ "$(tags)" = "v2.3.9 " ] || fail "no tag without a new commit"

NOTES_ALL=$NOTES NOTES=''
commit silent
if release <<< "o" > /dev/null 2>&1; then fail "a version nobody can read about is refused"; fi
[ "$(tags)" = "v2.3.9 " ] || fail "no tag without its entry: $(tags)"
NOTES=$NOTES_ALL
SUMMARY='{"fr":["Planning","Cours"]}'
commit untranslated
if release <<< "o" > /dev/null 2>&1; then fail "missing English summary"; fi
[ "$(tags)" = "v2.3.9 " ] || fail "tag without bilingual summary"
SUMMARY='{"fr":["Planning","Cours"],"en":["Schedule","Courses"]}'
commit two
release <<< "n" > /dev/null
[ "$(tags)" = "v2.3.9 " ] || fail "a refusal sends nothing"

# The build fails: the tag is there, and running again takes it up where it was
if printf 'o\n' | BUILD_FAILS=1 release > /dev/null 2>&1; then fail "a failed build is an error"; fi
[ "$(tags)" = "v2.3.9 v2.3.10 " ] || fail "the next number follows the highest one: $(tags)"
if grep -q "release edit" "$GH_LOG"; then fail "nothing is published after a failed build"; fi

release <<< "n" > /dev/null
[ "$(cat "$GH_STATE/v2.3.10")" = true ] || fail "the draft is kept when not confirmed"
if CHANNEL_FAILS=1 release <<< "o" > /dev/null 2>&1; then fail "a failed channel check must block publishing"; fi
[ "$(cat "$GH_STATE/v2.3.10")" = true ] || fail "the blocked release must stay a draft"
release <<< "o" > /dev/null
[ "$(cat "$GH_STATE/v2.3.10")" = false ] || fail "the draft is published once confirmed"
[ "$(tags)" = "v2.3.9 v2.3.10 " ] || fail "running again makes no new number"

commit three
printf 'o\no\n' | release minor > /dev/null
[ "$(tags)" = "v2.3.9 v2.3.10 v2.4.0 " ] || fail "minor: $(tags)"
# A draft is not forgotten because something was merged since
commit four
printf 'o\nn\n' | release > /dev/null
commit five
printf 'o\n' | release > /dev/null
[ "$(cat "$GH_STATE/v2.4.1")" = false ] || fail "the waiting draft is published first"
[ "$(tags)" = "v2.3.9 v2.3.10 v2.4.0 v2.4.1 " ] || fail "no new number while publishing it: $(tags)"
# A note waiting on main: it is gathered on a branch of its own, and nothing is built before it is merged
NOTE='{"fr":"Un bouton.","en":"A button."}'
commit six
: > "$GH_LOG"
release <<< "o" > "$tmp/out" || fail "gathering the notes is not an error"
branch=$(git -C "$REMOTE" for-each-ref --format='%(refname:short)' 'refs/heads/notes/v2.4.2-*')
[ -n "$branch" ] || fail "the notes are on a branch"
git -C "$REMOTE" show "$branch:landing/nouveautes.html" | grep -q "Un bouton." || fail "the branch describes the version"
if git -C "$REMOTE" cat-file -e "$branch:notes/one.json" 2> /dev/null; then fail "a gathered note is taken away"; fi
grep -q "pr create" "$GH_LOG" || fail "the pull request is opened"
[ "$(tags)" = "v2.3.9 v2.3.10 v2.4.0 v2.4.1 " ] || fail "no tag before the notes are merged: $(tags)"
: > "$GH_LOG"
release <<< "o" > "$tmp/out" || fail "asking again is not an error"
if grep -q "pr create" "$GH_LOG"; then fail "the same notes are gathered once"; fi
grep -q "$branch" "$tmp/out" || fail "the waiting branch is said"

# The button on GitHub: no tag, no question; it only says which version to build
prepare() { : > "$tmp/output"; (cd "$tmp/repo" && GITHUB_ACTIONS=true GITHUB_OUTPUT="$tmp/output" bash "$here/release.sh" --prepare "$@") > "$tmp/out"; }
: > "$GH_LOG"
prepare patch
if [ -s "$tmp/output" ]; then fail "nothing to build while notes wait"; fi
NOTE=
NOTES="$NOTES<section id=\"v2.4.2\"></section><section id=\"v2.5.0\"></section>"
# Merged: the section is there, with its summary, and no note waits
commit_with_summary() {
  local blob updates page tree
  blob=$(printf '%s' "$NOTES" | git -C "$REMOTE" hash-object -w --stdin)
  updates=$(printf '100644 blob %s\tv2.4.2.json\n100644 blob %s\tv2.5.0.json\n' "$summary_blob" "$summary_blob" | git -C "$REMOTE" mktree)
  page=$(printf '100644 blob %s\tnouveautes.html\n040000 tree %s\tupdates\n' "$blob" "$updates" | git -C "$REMOTE" mktree)
  tree=$(printf '040000 tree %s\tlanding\n' "$page" | git -C "$REMOTE" mktree)
  git -C "$REMOTE" update-ref refs/heads/main "$(git -C "$REMOTE" commit-tree "$tree" -p main -m "$1")"
}
summary_blob=$(printf '%s' "$SUMMARY" | git -C "$REMOTE" hash-object -w --stdin)
commit_with_summary merged
prepare minor
grep -qx "version=v2.5.0" "$tmp/output" || fail "the version to build: $(cat "$tmp/output" "$tmp/out")"
[ "$(tags)" = "v2.3.9 v2.3.10 v2.4.0 v2.4.1 " ] || fail "preparing makes no tag: $(tags)"
if grep -qE "release edit|pr create" "$GH_LOG"; then fail "preparing publishes and opens nothing"; fi
echo "release script: ok"
