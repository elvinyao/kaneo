#!/usr/bin/env bash
# Runs Kaneo's API from source with this plugin installed, seeds the demo
# workspace and checks every plugin route against the real permissions.
# CI runs it on each push; to run it locally, see README.md.
#
# DATABASE_URL must point at an empty database: the seed only works on a new
# instance. AUTH_SECRET and SEED_PASSWORD are generated when unset and never
# printed.
set -euo pipefail

root="$(cd "$(dirname "$0")/../../.." && pwd)"
dev="$root/plugins/sprint-gantt/dev"
cd "$root"

: "${DATABASE_URL:?Set DATABASE_URL to an empty PostgreSQL database}"
secret() { node -e 'console.log(require("node:crypto").randomBytes(24).toString("base64url"))'; }
export AUTH_SECRET="${AUTH_SECRET:-$(secret)}"
export SEED_PASSWORD="${SEED_PASSWORD:-$(secret)}"
export KANEO_API_URL=http://localhost:1337
export KANEO_CLIENT_URL=http://localhost:5174
export KANEO_CONFIG="$dev/instance/kaneo.config.mjs"
export KANEO_API="$KANEO_API_URL/api"
export KANEO_ORIGIN="$KANEO_CLIENT_URL"
log="${RUNNER_TEMP:-/tmp}/sprint-gantt-api.log"

echo "::group::Install the packed plugin"
(cd plugins/sprint-gantt && pnpm build && npm pack --pack-destination dev)
(cd "$dev/instance" && npm install --ignore-scripts --no-audit --no-fund)
echo "::endgroup::"

# Its own process group, so the watcher and its children stop with it.
setsid pnpm dev:api >"$log" 2>&1 &
api=$!
finish() {
  status=$?
  if [ "$status" -ne 0 ]; then
    echo "API log (last 80 lines):"
    tail -n 80 "$log"
  fi
  kill -- "-$api" 2>/dev/null || true
  exit "$status"
}
trap finish EXIT

echo "Waiting for the API…"
for _ in $(seq 1 150); do
  curl -sf "$KANEO_API/health" >/dev/null && break
  kill -0 "$api" 2>/dev/null || { echo "The API stopped."; exit 1; }
  sleep 2
done
curl -sf "$KANEO_API/health" >/dev/null || { echo "The API never answered."; exit 1; }
grep -q "Loaded plugin kaneo-plugin-sprint-gantt" "$log" || {
  echo "The API started without the plugin."
  exit 1
}

node "$dev/seed_demo.mjs"
node "$dev/check-permissions.mjs"
