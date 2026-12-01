#!/usr/bin/env bash
set -euo pipefail

repo_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
build_dir="$repo_dir/build/web"
demo_dir="$repo_dir/demo"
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

for file in index.html poker.css poker.js scene3d.js table3d.js characters3d.js dealer-hands3d.js player-rig3d.js cards3d.js chips3d.js phones3d.js game-engine.js audio-engine.js vendor/three.module.js vendor/three.core.js assets/dealer.webp assets/dealer-hand-left.webp assets/dealer-hand-right.webp assets/guest-camille.webp assets/guest-marco.webp assets/player-back.webp assets/pov-hands-back.webp assets/pov-hands-thumbs.webp assets/speakeasy-bg.webp; do
  if [[ ! -s "$demo_dir/$file" ]]; then
    printf 'Missing demo file: %s\n' "$file" >&2
    exit 1
  fi
done

install -d -m 0755 "$deploy_dir" "$deploy_dir/releases" "$release_dir" "$release_dir/app" "$release_dir/demo"
cp -R -- "$build_dir/." "$release_dir/"
# Keep the Flutter build's root-relative URLs while giving the demo the home page.
mv -- "$release_dir/index.html" "$release_dir/app/index.html"
cp -R -- "$demo_dir/." "$release_dir/demo/"
mv -- "$release_dir/demo/index.html" "$release_dir/index.html"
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
