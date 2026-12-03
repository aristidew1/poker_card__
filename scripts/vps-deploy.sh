#!/usr/bin/env bash
set -euo pipefail

repo_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
build_dir="$repo_dir/build/web"
demo_dir="${POKER_DEMO_DIR:-$repo_dir/demo}"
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

demo_files=(
  index.html assets/speakeasy-bg.webp
  fonts/dm-sans.woff2 fonts/instrument-serif.woff2 fonts/instrument-serif-italic.woff2
  models/dealer.glb models/camille.glb models/marco.glb models/player.glb
  models/anim-f-idle.glb models/anim-m-idle.glb
)

mapfile -t bundles < <(grep -oE '/demo/bundle/[[:alnum:]_.-]+' "$demo_dir/index.html" | sort -u)
if (( ${#bundles[@]} == 0 )); then
  printf 'Missing compiled demo bundles in %s/index.html\n' "$demo_dir" >&2
  exit 1
fi
for bundle in "${bundles[@]}"; do
  demo_files+=("${bundle#/demo/}")
done
for file in "${demo_files[@]}"; do
  if [[ ! -s "$demo_dir/$file" ]]; then
    printf 'Missing demo file: %s\n' "$file" >&2
    exit 1
  fi
done

dart_bin="${DART_BIN:-${TMPDIR:-/tmp}/flutter-${FLUTTER_VERSION:-3.44.8}/bin/cache/dart-sdk/bin/dart}"
server_dir="$deploy_dir/server"
server_unit=aris-poker-online.service
server_build="$(mktemp -d)"
trap 'rm -rf -- "$server_build"' EXIT
(
  cd -- "$repo_dir"
  "$dart_bin" compile exe bin/table_server.dart -o "$server_build/table-server"
)
install -d -m 0755 "$server_dir"
if ! cmp -s "$repo_dir/deploy/$server_unit" "/etc/systemd/system/$server_unit"; then
  install -m 0644 "$repo_dir/deploy/$server_unit" "/etc/systemd/system/$server_unit"
  systemctl daemon-reload
fi
if ! cmp -s "$server_build/table-server" "$server_dir/table-server"; then
  install -m 0755 "$server_build/table-server" "$server_dir/.table-server-$$"
  mv -Tf -- "$server_dir/.table-server-$$" "$server_dir/table-server"
  systemctl restart "$server_unit"
fi
systemctl enable --now "$server_unit"
curl --fail --silent --show-error --retry 5 --retry-connrefused \
  http://127.0.0.1:8766/healthz >/dev/null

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
