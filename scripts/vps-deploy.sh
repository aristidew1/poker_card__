#!/usr/bin/env bash
set -euo pipefail

repo_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
build_dir="$repo_dir/build/web"
deploy_dir=/srv/aris-poker
revision="$(git -C "$repo_dir" rev-parse --short=12 HEAD)"
release_id="$(date -u +%Y%m%dT%H%M%S)-${revision}-$$"
release_dir="$deploy_dir/releases/$release_id"

if [[ $EUID -ne 0 ]]; then
  echo 'Run this script with sudo or as root.' >&2
  exit 1
fi

for file in index.html flutter_bootstrap.js main.dart.js manifest.json favicon.svg; do
  if [[ ! -s "$build_dir/$file" ]]; then
    echo 'Build the Web app first: bash scripts/vercel-build.sh' >&2
    exit 1
  fi
done

install -d -m 0755 "$deploy_dir" "$deploy_dir/releases" "$release_dir"
cp -R -- "$build_dir/." "$release_dir/"
find "$release_dir" -type d -exec chmod 0755 {} +
find "$release_dir" -type f -exec chmod 0644 {} +

if [[ -L "$deploy_dir/current" ]]; then
  previous_release="$(readlink "$deploy_dir/current")"
  ln -s -- "$previous_release" "$deploy_dir/.previous-$$"
  mv -Tf -- "$deploy_dir/.previous-$$" "$deploy_dir/previous"
fi

ln -s -- "releases/$release_id" "$deploy_dir/.current-$$"
mv -Tf -- "$deploy_dir/.current-$$" "$deploy_dir/current"
printf 'Published %s to %s/current\n' "$release_id" "$deploy_dir"
