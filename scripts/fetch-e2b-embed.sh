#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
dest="$root/infra/e2b"
sha="$(
  curl -fsSL "https://api.github.com/repos/e2b-dev/runtime/commits/main" |
    python3 -c 'import json,sys; print(json.load(sys.stdin)["sha"])'
)"
base="https://raw.githubusercontent.com/e2b-dev/runtime/${sha}/embed/compose"

mkdir -p "$dest"
curl -fsSL "${base}/compose.yaml" -o "$dest/compose.yaml"
curl -fsSL "${base}/.env" -o "$dest/.env"
printf '%s\n' "$sha" > "$dest/UPSTREAM_SHA"
