#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEMPLATE_DIR="$ROOT_DIR/infra/e2b/desktop-template"

if [ -f "$ROOT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/.env"
  set +a
fi

if [ -z "${E2B_API_KEY:-}" ]; then
  echo "error: E2B_API_KEY is required to build the E2B desktop template." >&2
  exit 1
fi

echo "Building E2B template from $TEMPLATE_DIR..."
cd "$TEMPLATE_DIR"
# E2B cloud builds single-stage Dockerfiles only: keep the shared `desktop`
# stage, drop the microsandbox stage, and end as the agent user like the `e2b` stage.
awk '/^FROM desktop AS microsandbox/{exit} {sub(/^FROM debian:trixie AS desktop$/, "FROM debian:trixie"); print}' e2b.Dockerfile > e2b.cloud.Dockerfile
printf '\nUSER agent\n' >> e2b.cloud.Dockerfile
exec pnpm dlx @e2b/cli@2 template create "${E2B_DESKTOP_TEMPLATE:-scorci-desktop}" \
  --dockerfile e2b.cloud.Dockerfile \
  --cmd /usr/local/bin/start-desktop.sh \
  --ready-cmd "curl -sf http://127.0.0.1:6080/vnc.html >/dev/null" \
  --cpu-count "${E2B_DESKTOP_CPU_COUNT:-2}" \
  --memory-mb "${E2B_DESKTOP_MEMORY_MB:-2048}"
