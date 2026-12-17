# syntax=docker/dockerfile:1.7

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME="/pnpm" PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate
WORKDIR /repo

# Bring in the workspace manifests so pnpm can resolve workspace deps without copying source
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY apps/backend/package.json ./apps/backend/
COPY apps/scraper/package.json ./apps/scraper/
COPY apps/frontend/package.json ./apps/frontend/
COPY packages/shared/package.json ./packages/shared/
COPY packages/db/package.json ./packages/db/
COPY packages/scraper/package.json ./packages/scraper/

RUN pnpm install --frozen-lockfile

# ---- dev target ----
FROM base AS dev
COPY . .
EXPOSE 4000
CMD ["pnpm", "--filter", "@app/backend", "dev"]

# ---- build target ----
FROM base AS build
COPY . .
RUN pnpm --filter "@app/backend..." build \
 && pnpm --filter @app/backend deploy --prod /out

# ---- prod target ----
FROM node:22-bookworm-slim AS prod
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
RUN mkdir -p uploads/avatars && chown -R node:node uploads
USER node
EXPOSE 4000
CMD ["node", "dist/index.js"]
