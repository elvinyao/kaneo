# Kaneo with the Sprint Gantt plugin in /kaneo, where Kaneo looks for its
# plugins. Build it with build.sh, which first builds the Kaneo image this one
# starts from, from the same checkout. The build context is the repository root.
ARG KANEO_IMAGE=kaneo-sprint-gantt-base:local

FROM --platform=$BUILDPLATFORM node:24.22.2-alpine AS plugin

RUN apk add --no-cache python3 make g++ && \
  corepack enable && \
  corepack prepare pnpm@12.15.0 --activate

WORKDIR /app

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml vite.config.ts ./
COPY patches ./patches
COPY packages/typescript-config ./packages/typescript-config
COPY packages/plugin-sdk ./packages/plugin-sdk
COPY plugins/sprint-gantt/package.json ./plugins/sprint-gantt/

RUN pnpm install --frozen-lockfile --filter "kaneo-plugin-sprint-gantt..."

COPY plugins/sprint-gantt ./plugins/sprint-gantt

WORKDIR /app/plugins/sprint-gantt
RUN pnpm run build && npm pack --pack-destination /tmp

# The plugin is bundled, so /kaneo needs nothing but the package itself.
WORKDIR /kaneo
COPY plugins/sprint-gantt/deploy/instance/ ./
RUN mv /tmp/kaneo-plugin-sprint-gantt-*.tgz kaneo-plugin-sprint-gantt.tgz && \
  npm install --omit=dev --ignore-scripts --no-audit --no-fund

FROM ${KANEO_IMAGE}

COPY --from=plugin --chown=1001:0 /kaneo /kaneo
