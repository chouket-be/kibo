#!/usr/bin/env bash
# Publishes the desktop application from what is on origin/main: npm run release [-- minor|major|vX.Y.Z]
# Run it again after an interruption: it takes up where it stopped.
set -euo pipefail

ask() {
  local answer
  read -r -p "$1 [o/N] " answer || answer=
  [[ $answer == [oOyY]* ]]
}

git fetch -q --tags origin main
last=$(git tag -l 'v*' --sort=-v:refname | head -1)
[[ $last =~ ^v([0-9]+)\.([0-9]+)\.([0-9]+)$ ]] || { echo "Dernière version illisible : « $last »." >&2; exit 1; }
major=${BASH_REMATCH[1]} minor=${BASH_REMATCH[2]} patch=${BASH_REMATCH[3]}

draft=$(gh release view "$last" --json isDraft -q .isDraft 2> /dev/null || echo none)
same=$([ "$(git rev-parse "$last^{commit}")" = "$(git rev-parse origin/main)" ] && echo true || echo false)
# A version built but not published comes first, even if main has moved on since
if [ "$draft" = true ] || $same; then
  version=$last
  if [ "$draft" = false ]; then
    echo "$version est déjà publiée et il n'y a rien de nouveau sur main."
    exit 0
  fi
  echo "Reprise de $version."
else
  case "${1:-patch}" in
    patch) version=v$major.$minor.$((patch + 1)) ;;
    minor) version=v$major.$((minor + 1)).0 ;;
    major) version=v$((major + 1)).0.0 ;;
    v*.*.*) version=$1 ;;
    *) echo "Usage : npm run release [-- minor|major|vX.Y.Z]" >&2; exit 2 ;;
  esac
  # Students read what changes before they update: no entry, no version
  if ! git show origin/main:landing/nouveautes.html 2> /dev/null | grep "id=\"$version\"" > /dev/null; then
    echo "Rien à lire pour $version : ajoute son entrée dans landing/nouveautes.html, fusionne, puis recommence." >&2
    exit 1
  fi
  summary="landing/updates/$version.json"
  if ! git show "origin/main:$summary" 2>/dev/null | node "$(dirname "$0")/../desktop/update-summary.cjs" 2>/dev/null; then
    echo "Ajoute dans $summary deux ou trois points par langue (fr et en, 120 caractères par point), puis fusionne." >&2
    exit 1
  fi
  echo "Depuis $last :"
  git log --format='  - %s' --no-merges "$last..origin/main"
  ask "Construire la version $version ?" || { echo "Rien n'a été envoyé."; exit 0; }
  git tag "$version" origin/main
  git push -q origin "refs/tags/$version"
fi

if [ "$draft" != true ]; then
  run=
  # GitHub takes a moment to start the build of a new tag
  for _ in $(seq 30); do
    run=$(gh run list --workflow release-desktop.yml --branch "$version" --limit 1 --json databaseId -q '.[0].databaseId')
    [ -n "$run" ] && break
    sleep "${RELEASE_WAIT:-5}"
  done
  [ -n "$run" ] || { echo "La construction de $version n'a pas démarré. Regarde : gh run list" >&2; exit 1; }
  if ! gh run watch "$run" --exit-status; then
    echo "La construction a échoué. Panne passagère : gh run rerun $run --failed, puis npm run release." >&2
    echo "Erreur dans le code : corrige, fusionne, puis npm run release proposera le numéro suivant." >&2
    exit 1
  fi
fi

if ask "Publier $version ? Les applications installées se mettront à jour."; then
  node desktop/scripts/check-channel.mjs draft "$version"
  gh release edit "$version" --repo github.com/chouket-be/tiwi --draft=false --latest
  echo "$version est publiée."
else
  echo "$version reste en brouillon. Pour la publier plus tard : npm run release"
fi
