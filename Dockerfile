# syntax=docker/dockerfile:1.7
#
# Images de production de Weboria, une cible par service (docs/exploitation.md) :
#   docker build --target api|worker|sites|dashboard|landing|migrate -t weboria-<cible> .
# Construites et publiées par GitHub Actions (.github/workflows/deploy.yml), taguées par SHA.
# Architecture : celle de la machine qui construit, ou --platform linux/arm64 (Hetzner CAX).

# Images de base figées par empreinte ; mises à jour par Dependabot.
FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS node-base
FROM caddy:2.10-alpine@sha256:4c6e91c6ed0e2fa03efd5b44747b625fec79bc9cd06ac5235a779726618e530d AS caddy-base

# --- Dépendances et build du monorepo ------------------------------------------------------
FROM node-base AS deps
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true NX_DAEMON=false
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm fetch --frozen-lockfile
COPY . .
# `postinstall` génère le client Prisma (prisma/schema.prisma).
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --offline

FROM deps AS build
RUN pnpm nx run-many -t build -p api worker sites dashboard --configuration=production \
      --skip-nx-cache --parallel=2

# Landing : pré-rendue pour une adresse précise (une image par environnement).
FROM deps AS build-landing
ARG LANDING_SITE_URL
ARG LANDING_APP_URL
ARG LANDING_SITES_URL
RUN LANDING_SITE_URL=${LANDING_SITE_URL} LANDING_APP_URL=${LANDING_APP_URL} LANDING_SITES_URL=${LANDING_SITES_URL} \
      pnpm nx run landing:build:production --skip-nx-cache

# --- Base Node de production ---------------------------------------------------------------
FROM node-base AS node-runtime
ENV NODE_ENV=production PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable && corepack prepare pnpm@11.18.0 --activate
WORKDIR /app

# --- API -----------------------------------------------------------------------------------
FROM node-runtime AS api
ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION} PORT=3000
COPY --from=build /repo/dist/apps/api/package.json /repo/dist/apps/api/pnpm-lock.yaml /repo/dist/apps/api/pnpm-workspace.yaml ./
# Versions figées par le lockfile élagué (generateLockfile) : jamais de version flottante.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --prod --frozen-lockfile
COPY --from=build /repo/dist/apps/api/ ./
USER node
EXPOSE 3000
# Sonde de vie seulement (jamais la base : voir /api/health/ready pour la supervision).
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "main.js"]

# --- Worker --------------------------------------------------------------------------------
FROM node-runtime AS worker
ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION} WORKER_HEALTH_PORT=3001
COPY --from=build /repo/dist/apps/worker/package.json /repo/dist/apps/worker/pnpm-lock.yaml /repo/dist/apps/worker/pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --prod --frozen-lockfile
COPY --from=build /repo/dist/apps/worker/ ./
USER node
HEALTHCHECK --interval=15s --timeout=3s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3001/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "main.js"]

# --- Rendu des sites clients (Angular SSR, dépendances embarquées dans le bundle serveur) ----
FROM node-base AS sites
ARG APP_VERSION=dev
ENV NODE_ENV=production APP_VERSION=${APP_VERSION} PORT=4000
WORKDIR /app
COPY --from=build --chown=node:node /repo/dist/apps/sites/ ./
USER node
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4000/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server/server.mjs"]

# --- Migrations Prisma (lancées une fois avant api et worker, connexion directe) ------------
FROM deps AS migrate
ENV NODE_ENV=production
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

# --- Tableau de bord (SPA statique servie par Caddy) ----------------------------------------
FROM caddy-base AS dashboard
ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION}
COPY infra/static/dashboard.Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/dist/apps/dashboard/browser/ /srv/
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --retries=3 CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1/healthz"]

# --- Landing (pages pré-rendues servies par Caddy) -------------------------------------------
FROM caddy-base AS landing
COPY infra/static/landing.Caddyfile /etc/caddy/Caddyfile
COPY --from=build-landing /repo/dist/apps/landing/browser/ /srv/
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --retries=3 CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1/healthz"]
