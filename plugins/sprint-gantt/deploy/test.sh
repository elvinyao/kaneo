#!/usr/bin/env bash
# Tests an image the way it is deployed: compose.yml with PostgreSQL, plus an
# OIDC provider (Dex) and a Playwright container from test/compose.yml.
#
#   1. Password sign-in on: seed the demo workspace, check every plugin route
#      against Kaneo's permissions, run the browser tests in ../e2e, and make
#      an owner's API key.
#   2. Restart with DISABLE_PASSWORD_REGISTRATION and DISABLE_LOGIN_FORM:
#      invite a person with the kaneo CLI in the image, then sign that person
#      in through Dex (e2e/sso): the account is created, sees the invitation
#      and joins the workspace.
#
# Usage, from anywhere:  plugins/sprint-gantt/deploy/test.sh [image]
# The image defaults to kaneo-sprint-gantt:local, which build.sh makes.
# Secrets are generated for the run and never printed; everything the run
# started is removed at the end, data included.
set -euo pipefail

image="${1:-kaneo-sprint-gantt:local}"
root="$(cd "$(dirname "$0")/../../.." && pwd)"
deploy="$root/plugins/sprint-gantt/deploy"
work="$root/.cache/sprint-gantt-image"
project="sprint-gantt-image-test"

rm -rf "$work"
mkdir -p "$work"
chmod 700 "$work"
secret() { openssl rand -hex 24; }

umask 077
cat >"$work/kaneo.env" <<EOF
KANEO_CLIENT_URL=http://kaneo:5173
POSTGRES_DB=kaneo
POSTGRES_USER=kaneo
POSTGRES_PASSWORD=$(secret)
AUTH_SECRET=$(secret)
DISABLE_GUEST_ACCESS=true
CUSTOM_OAUTH_NAME=SSO
CUSTOM_OAUTH_CLIENT_ID=kaneo
CUSTOM_OAUTH_CLIENT_SECRET=kaneo-test-secret
CUSTOM_OAUTH_DISCOVERY_URL=http://dex:5556/dex/.well-known/openid-configuration
CUSTOM_OAUTH_SCOPES=openid,profile,email
EOF
umask 022

export KANEO_IMAGE="$image"
export KANEO_ENV_FILE="$work/kaneo.env"
export SEED_PASSWORD="$(secret)"
export SSO_ONLY=false

compose() {
  docker compose -p "$project" -f "$deploy/compose.yml" -f "$deploy/test/compose.yml" "$@"
}
finish() {
  status=$?
  if [ "$status" -ne 0 ]; then
    echo "Kaneo log (last 80 lines):"
    compose logs --no-color --tail 80 kaneo || true
    echo "Dex log (last 20 lines):"
    compose logs --no-color --tail 20 dex || true
  fi
  compose --profile test down -v --remove-orphans >/dev/null 2>&1 || true
  rm -f "$work/kaneo.env" "$work/api-key"
  exit "$status"
}
trap finish EXIT

echo "::group::Start $image"
compose up -d --wait postgres kaneo
log="$(compose logs kaneo)"
grep -q "Loaded plugin kaneo-plugin-sprint-gantt" <<<"$log" || {
  echo "Kaneo started without the plugin."
  exit 1
}
echo "::endgroup::"

echo "::group::Permissions and browser tests"
compose run --rm tester app
echo "::endgroup::"

echo "::group::Sign-in only through the OIDC provider"
SSO_ONLY=true compose up -d --wait kaneo
{
  read -r KANEO_API_KEY
  read -r workspace
} <"$work/api-key"
export KANEO_API_KEY
compose exec -T -e KANEO_API_KEY -e KANEO_API_URL=http://kaneo:5173 kaneo \
  kaneo member invite ito@sso.example.com --role member -w "$workspace"
compose run --rm tester sso
echo "::endgroup::"
