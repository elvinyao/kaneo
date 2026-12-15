#!/usr/bin/env bash
# Builds Kaneo from this checkout, then the image with the Sprint Gantt plugin
# on top of it. Needs only Docker.
#
#   bash plugins/sprint-gantt/deploy/build.sh [image tag]
#
# The tag defaults to kaneo-sprint-gantt:local, the one compose.yml runs.
set -euo pipefail

root="$(cd "$(dirname "$0")/../../.." && pwd)"
tag="${1:-kaneo-sprint-gantt:local}"
base="kaneo-sprint-gantt-base:local"
revision="$(git -C "$root" rev-parse HEAD 2>/dev/null || echo unknown)"
version="$(sed -n 's/^[[:space:]]*"version": "\(.*\)",$/\1/p' "$root/plugins/sprint-gantt/package.json")"
labels=(
  --label "org.opencontainers.image.revision=$revision"
  --label "org.opencontainers.image.version=$version"
)
# CI sets IMAGE_SOURCE to the repository URL, which links a GHCR package to it.
if [ -n "${IMAGE_SOURCE:-}" ]; then
  labels+=(--label "org.opencontainers.image.source=$IMAGE_SOURCE")
fi

docker build -f "$root/Dockerfile.kaneo" -t "$base" "${labels[@]}" "$root"
docker build -f "$root/plugins/sprint-gantt/deploy/Dockerfile" -t "$tag" \
  --build-arg "KANEO_IMAGE=$base" "${labels[@]}" "$root"

echo "Built $tag $version from $revision"
