#!/bin/sh
# Runs in the Playwright container from compose.yml; test.sh calls it.
#   app — seed the demo workspace, check permissions, run the browser tests,
#         and save an owner's API key for the next phase
#   sso — the sign-in tests in e2e/sso
set -eu

out=/workspace/.cache/sprint-gantt-image
# The container runs as root; give what it writes back to the checkout's owner.
owner="$(stat -c %u:%g /workspace)"
trap 'chown -R "$owner" "$out" /workspace/.cache/sprint-gantt-e2e plugins/sprint-gantt/e2e/node_modules 2>/dev/null || true' EXIT

# The Playwright image's Node has no corepack; use the pinned pnpm.
pnpm_version="$(sed -n 's/.*"packageManager": "pnpm@\([^"]*\)".*/\1/p' plugins/sprint-gantt/e2e/package.json)"
npm install -g --silent --no-audit --no-fund "pnpm@$pnpm_version"
pnpm --dir plugins/sprint-gantt/e2e install --frozen-lockfile --reporter=silent \
  --store-dir /pnpm-store

case "${1:-}" in
  app)
    node plugins/sprint-gantt/dev/seed_demo.mjs >/dev/null
    node plugins/sprint-gantt/dev/check-permissions.mjs
    pnpm --dir plugins/sprint-gantt/e2e test
    node plugins/sprint-gantt/deploy/test/api-key.mjs "$out/api-key"
    ;;
  sso)
    pnpm --dir plugins/sprint-gantt/e2e exec playwright test -c sso/playwright.config.ts
    ;;
  *)
    echo "usage: in-tester.sh app|sso" >&2
    exit 2
    ;;
esac
