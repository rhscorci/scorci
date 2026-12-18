#!/usr/bin/env bash
set -euo pipefail

if [ -f /tmp/scorci-session.env ]; then
  # shellcheck disable=SC1091
  . /tmp/scorci-session.env
fi

export DISPLAY="${DISPLAY:-:99}"
export HOME="${HOME:-/home/agent}"

if curl -fsS --max-time 1 http://127.0.0.1:9222/json/version >/dev/null 2>&1; then
  exit 0
fi

mkdir -p "$HOME/.config/chromium"
rm -f \
  "$HOME/.config/chromium/SingletonLock" \
  "$HOME/.config/chromium/SingletonCookie" \
  "$HOME/.config/chromium/SingletonSocket"

chrome_args=(
  --disable-dev-shm-usage
  --no-first-run
  --no-default-browser-check
  --disable-background-networking
  --disable-sync
  --password-store=basic
  --force-renderer-accessibility
  --remote-debugging-address=127.0.0.1
  --remote-debugging-port=9222
  --user-data-dir="$HOME/.config/chromium"
  --window-position=52,56
  --window-size=1336,760
)

if [ "${SCORCI_GUEST:-}" = "microsandbox" ]; then
  chrome_args+=(--no-sandbox --disable-gpu)
fi

nohup /usr/local/bin/scorci-chrome \
  "${chrome_args[@]}" \
  about:blank >/tmp/chromium.log 2>&1 </dev/null &

cdp_tries=50
if [ "${SCORCI_GUEST:-}" = "microsandbox" ]; then
  cdp_tries=100
fi

for _ in $(seq 1 "$cdp_tries"); do
  if curl -fsS --max-time 1 http://127.0.0.1:9222/json/version >/dev/null 2>&1; then
    exit 0
  fi
  sleep 0.2
done

echo "Chromium failed to expose CDP on 127.0.0.1:9222" >&2
tail -n 40 /tmp/chromium.log >&2 || true
exit 1
